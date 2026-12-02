import "dotenv/config";
import crypto from "node:crypto";
import { AppointmentStatus, Role, type AuthUser } from "@clinic/shared";
import bcrypt from "bcryptjs";
import { addDays, addHours, addMinutes, subDays } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { prisma } from "../src/db";
import { getClinicTz } from "../src/lib/clinicTime";
import { bulkCreateSlots } from "../src/services/bulkSlots";

const SEED_PASSWORD = process.env.SEED_PASSWORD ?? "Demo@1234";

const FIRST_NAMES = [
  "Aarav", "Aditi", "Akash", "Ananya", "Arjun", "Bhavna", "Chirag", "Deepika",
  "Dev", "Divya", "Esha", "Farhan", "Gaurav", "Harsh", "Isha", "Jay",
  "Kabir", "Kajal", "Karan", "Kavita", "Kiran", "Lakshmi", "Manish", "Meera",
  "Mohit", "Nandini", "Nikhil", "Nisha", "Om", "Pallavi", "Pooja", "Pranav",
  "Priyanka", "Rahul", "Rajesh", "Rashmi", "Rhea", "Rohan", "Rohit", "Sagar",
  "Sakshi", "Sameer", "Sanya", "Shreya", "Siddharth", "Simran", "Sneha", "Suresh",
  "Tanvi", "Tarun", "Uday", "Vaishali", "Varun", "Vidya", "Vikash", "Yash",
  "Zoya", "Amit", "Neha", "Vivek",
];

const LAST_NAMES = [
  "Agarwal", "Bansal", "Chauhan", "Desai", "Garg", "Gupta", "Iyer", "Jain",
  "Joshi", "Kapoor", "Kulkarni", "Malhotra", "Mehta", "Mishra", "Nair", "Patel",
  "Rao", "Reddy", "Sharma", "Verma",
];

const CANCEL_REASONS = [
  "Patient travelling out of town",
  "Work schedule conflict",
  "Rescheduled to next week",
  "Feeling better, cancelled follow-up",
];

const VISIT_NOTES = [
  "Initial assessment completed. Mild lumbar stiffness; prescribed core stabilization exercises.",
  "Follow-up session: shoulder abduction improved by 15 degrees. Continue resistance band work.",
  "Manual therapy and ultrasound applied to right knee. Patient tolerated session well.",
  "Gait training and balance drills completed. Home exercise program updated.",
  "Cervical traction and posture correction reviewed. Pain reduced from 6/10 to 3/10.",
];

async function main() {
  const now = new Date();
  const tz = getClinicTz();
  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 10);

  // Wipe cleanly with TRUNCATE ... CASCADE because appointment_events has a
  // BEFORE DELETE trigger that blocks row-by-row DELETEs.
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "alert_dismissals",
      "appointment_events",
      "visit_notes",
      "appointment_supporting_providers",
      "appointments",
      "patients",
      "providers",
      "users"
    RESTART IDENTITY CASCADE;
  `);

  const frontDeskSpecs = [
    { email: "priya@clinic.local", name: "Priya Sharma" },
    { email: "arjun@clinic.local", name: "Arjun Nair" },
  ];

  const frontDeskUsers = [];
  for (const fd of frontDeskSpecs) {
    const user = await prisma.user.create({
      data: {
        email: fd.email,
        name: fd.name,
        passwordHash,
        role: Role.FRONT_DESK,
      },
    });
    frontDeskUsers.push(user);
  }

  const primaryFd = frontDeskUsers[0];
  const fdActor: AuthUser = {
    id: primaryFd.id,
    name: primaryFd.name,
    role: Role.FRONT_DESK,
    providerId: null,
  };

  const providerSpecs = [
    {
      email: "dr.rao@clinic.local",
      name: "Dr. Ananya Rao",
      specialty: "Orthopedic Physiotherapy",
    },
    {
      email: "dr.mehta@clinic.local",
      name: "Dr. Vikram Mehta",
      specialty: "Sports Rehabilitation",
    },
    {
      email: "dr.kapoor@clinic.local",
      name: "Dr. Neha Kapoor",
      specialty: "Neurological Physiotherapy",
    },
    {
      email: "dr.iyer@clinic.local",
      name: "Dr. Karthik Iyer",
      specialty: "Spine & Manual Therapy",
    },
  ];

  const providers: { userId: string; providerId: string; name: string }[] = [];
  for (const spec of providerSpecs) {
    const user = await prisma.user.create({
      data: {
        email: spec.email,
        name: spec.name,
        passwordHash,
        role: Role.PROVIDER,
      },
    });
    const prov = await prisma.provider.create({
      data: {
        userId: user.id,
        displayName: spec.name,
        specialty: spec.specialty,
        active: true,
      },
    });
    providers.push({ userId: user.id, providerId: prov.id, name: spec.name });
  }

  // ~60 patients
  const patientRows = FIRST_NAMES.map((first, idx) => {
    const last = LAST_NAMES[idx % LAST_NAMES.length];
    const fullName = `${first} ${last}`;
    const phone = `98${String(10000000 + idx * 13791).slice(0, 8)}`;
    const email = `${first.toLowerCase()}.${last.toLowerCase()}${idx}@example.com`;
    return {
      id: crypto.randomUUID(),
      fullName,
      phone,
      email,
    };
  });
  await prisma.patient.createMany({ data: patientRows });

  const appointmentData: Parameters<typeof prisma.appointment.createMany>[0]["data"] = [];
  const eventData: Parameters<typeof prisma.appointmentEvent.createMany>[0]["data"] = [];
  const noteData: Parameters<typeof prisma.visitNote.createMany>[0]["data"] = [];
  const supportData: Parameters<typeof prisma.appointmentSupportingProvider.createMany>[0]["data"] = [];

  let patientIdx = 0;
  const nextPatient = () => {
    const p = patientRows[patientIdx % patientRows.length];
    patientIdx++;
    return p;
  };

  // Vary no-show rate per week across the last 10 weeks so the chart has shape.
  const weeklyNoShowTargets = [0.1, 0.2, 0.08, 0.28, 0.15, 0.05, 0.22, 0.12, 0.18, 0.1];

  for (let weekOffset = 9; weekOffset >= 1; weekOffset--) {
    const noShowRate = weeklyNoShowTargets[9 - weekOffset];
    // Seed 12 appointments per historical week across 3 weekdays (Mon/Wed/Fri)
    const baseDay = subDays(now, weekOffset * 7);
    let idxInWeek = 0;

    for (let dayStep = 0; dayStep < 3; dayStep++) {
      const dateStr = formatInTimeZone(addDays(baseDay, dayStep * 2), tz, "yyyy-MM-dd");
      for (let pIdx = 0; pIdx < providers.length; pIdx++) {
        const prov = providers[pIdx];
        const patient = nextPatient();
        const hour = 9 + (dayStep % 3) * 2;
        const startsAt = fromZonedTime(`${dateStr}T${String(hour).padStart(2, "0")}:00:00`, tz);
        const endsAt = addMinutes(startsAt, 30);

        // Determine outcome
        let status: AppointmentStatus;
        if (idxInWeek === 11) {
          status = AppointmentStatus.CANCELLED;
        } else if (idxInWeek < Math.round(11 * noShowRate)) {
          status = AppointmentStatus.NO_SHOW;
        } else {
          status = AppointmentStatus.COMPLETED;
        }

        const apptId = crypto.randomUUID();
        const cancelReason =
          status === AppointmentStatus.CANCELLED
            ? CANCEL_REASONS[weekOffset % CANCEL_REASONS.length]
            : null;

        appointmentData.push({
          id: apptId,
          providerId: prov.providerId,
          patientId: patient.id,
          startsAt,
          endsAt,
          durationMinutes: 30,
          status,
          cancelReason,
          createdBy: primaryFd.id,
        });

        const t0 = subDays(startsAt, 3);
        eventData.push(
          {
            appointmentId: apptId,
            actorUserId: primaryFd.id,
            type: "CREATED",
            toStatus: AppointmentStatus.OPEN,
            createdAt: t0,
          },
          {
            appointmentId: apptId,
            actorUserId: primaryFd.id,
            type: "STATUS_CHANGED",
            fromStatus: AppointmentStatus.OPEN,
            toStatus: AppointmentStatus.REQUESTED,
            payload: { patientId: patient.id },
            createdAt: addMinutes(t0, 5),
          },
          {
            appointmentId: apptId,
            actorUserId: primaryFd.id,
            type: "STATUS_CHANGED",
            fromStatus: AppointmentStatus.REQUESTED,
            toStatus: AppointmentStatus.CONFIRMED,
            createdAt: addHours(t0, 2),
          }
        );

        if (status === AppointmentStatus.CANCELLED) {
          eventData.push({
            appointmentId: apptId,
            actorUserId: primaryFd.id,
            type: "CANCELLED",
            fromStatus: AppointmentStatus.CONFIRMED,
            toStatus: AppointmentStatus.CANCELLED,
            payload: { reason: cancelReason },
            createdAt: subDays(startsAt, 1),
          });
        } else if (status === AppointmentStatus.NO_SHOW) {
          eventData.push({
            appointmentId: apptId,
            actorUserId: prov.userId,
            type: "STATUS_CHANGED",
            fromStatus: AppointmentStatus.CONFIRMED,
            toStatus: AppointmentStatus.NO_SHOW,
            createdAt: addMinutes(startsAt, 20),
          });
        } else {
          eventData.push(
            {
              appointmentId: apptId,
              actorUserId: prov.userId,
              type: "STATUS_CHANGED",
              fromStatus: AppointmentStatus.CONFIRMED,
              toStatus: AppointmentStatus.CHECKED_IN,
              createdAt: addMinutes(startsAt, -2),
            },
            {
              appointmentId: apptId,
              actorUserId: prov.userId,
              type: "STATUS_CHANGED",
              fromStatus: AppointmentStatus.CHECKED_IN,
              toStatus: AppointmentStatus.COMPLETED,
              createdAt: endsAt,
            }
          );

          // Add supporting provider on some completed appointments
          if (idxInWeek % 5 === 0) {
            const sup = providers[(pIdx + 1) % providers.length];
            supportData.push({
              appointmentId: apptId,
              providerId: sup.providerId,
              addedBy: primaryFd.id,
            });
            eventData.push({
              appointmentId: apptId,
              actorUserId: primaryFd.id,
              type: "SUPPORT_ADDED",
              payload: { providerId: sup.providerId, providerName: sup.name },
              createdAt: addHours(t0, 3),
            });
          }

          const noteId = crypto.randomUUID();
          const noteText = VISIT_NOTES[(weekOffset + idxInWeek) % VISIT_NOTES.length];
          noteData.push({
            id: noteId,
            appointmentId: apptId,
            authorUserId: prov.userId,
            body: noteText,
            createdAt: addMinutes(endsAt, 5),
            updatedAt: addMinutes(endsAt, 5),
          });
          eventData.push({
            appointmentId: apptId,
            actorUserId: prov.userId,
            type: "NOTE_ADDED",
            payload: {
              noteId,
              authorName: prov.name,
              writtenAt: addMinutes(endsAt, 5).toISOString(),
              text: noteText,
            },
            createdAt: addMinutes(endsAt, 5),
          });
        }

        idxInWeek++;
      }
    }
  }

  // Today / current window: COMPLETED earlier, 2 CHECKED_IN now, CONFIRMED upcoming, and 5 REQUESTED alerts within 24h
  const liveAppointments: {
    providerIdx: number;
    offsetMinutes: number;
    status: AppointmentStatus;
    withSupport?: boolean;
    withNote?: boolean;
  }[] = [
    { providerIdx: 0, offsetMinutes: -180, status: AppointmentStatus.COMPLETED, withNote: true, withSupport: true },
    { providerIdx: 1, offsetMinutes: -120, status: AppointmentStatus.COMPLETED, withNote: true },
    { providerIdx: 0, offsetMinutes: -15, status: AppointmentStatus.CHECKED_IN, withSupport: true },
    { providerIdx: 2, offsetMinutes: -10, status: AppointmentStatus.CHECKED_IN },
    { providerIdx: 1, offsetMinutes: 90, status: AppointmentStatus.CONFIRMED },
    { providerIdx: 3, offsetMinutes: 150, status: AppointmentStatus.CONFIRMED, withSupport: true },
    // Next 24h REQUESTED appointments so alerts show (including one inside the final hour!)
    { providerIdx: 0, offsetMinutes: 35, status: AppointmentStatus.REQUESTED },
    { providerIdx: 1, offsetMinutes: 180, status: AppointmentStatus.REQUESTED },
    { providerIdx: 2, offsetMinutes: 360, status: AppointmentStatus.REQUESTED },
    { providerIdx: 3, offsetMinutes: 600, status: AppointmentStatus.REQUESTED },
    { providerIdx: 0, offsetMinutes: 900, status: AppointmentStatus.REQUESTED },
  ];

  for (const item of liveAppointments) {
    const prov = providers[item.providerIdx];
    const patient = nextPatient();
    const startsAt = addMinutes(now, item.offsetMinutes);
    const endsAt = addMinutes(startsAt, 30);
    const apptId = crypto.randomUUID();

    appointmentData.push({
      id: apptId,
      providerId: prov.providerId,
      patientId: patient.id,
      startsAt,
      endsAt,
      durationMinutes: 30,
      status: item.status,
      createdBy: primaryFd.id,
    });

    const createdAt = addHours(now, -24);
    eventData.push(
      {
        appointmentId: apptId,
        actorUserId: primaryFd.id,
        type: "CREATED",
        toStatus: AppointmentStatus.OPEN,
        createdAt,
      },
      {
        appointmentId: apptId,
        actorUserId: primaryFd.id,
        type: "STATUS_CHANGED",
        fromStatus: AppointmentStatus.OPEN,
        toStatus: AppointmentStatus.REQUESTED,
        payload: { patientId: patient.id },
        createdAt: addMinutes(createdAt, 10),
      }
    );

    if (item.status !== AppointmentStatus.REQUESTED) {
      eventData.push({
        appointmentId: apptId,
        actorUserId: primaryFd.id,
        type: "STATUS_CHANGED",
        fromStatus: AppointmentStatus.REQUESTED,
        toStatus: AppointmentStatus.CONFIRMED,
        createdAt: addHours(createdAt, 2),
      });
    }

    if (
      item.status === AppointmentStatus.CHECKED_IN ||
      item.status === AppointmentStatus.COMPLETED
    ) {
      eventData.push({
        appointmentId: apptId,
        actorUserId: prov.userId,
        type: "STATUS_CHANGED",
        fromStatus: AppointmentStatus.CONFIRMED,
        toStatus: AppointmentStatus.CHECKED_IN,
        createdAt: addMinutes(startsAt, -5),
      });
    }

    if (item.status === AppointmentStatus.COMPLETED) {
      eventData.push({
        appointmentId: apptId,
        actorUserId: prov.userId,
        type: "STATUS_CHANGED",
        fromStatus: AppointmentStatus.CHECKED_IN,
        toStatus: AppointmentStatus.COMPLETED,
        createdAt: endsAt,
      });
    }

    if (item.withSupport) {
      const sup = providers[(item.providerIdx + 1) % providers.length];
      supportData.push({
        appointmentId: apptId,
        providerId: sup.providerId,
        addedBy: primaryFd.id,
      });
      eventData.push({
        appointmentId: apptId,
        actorUserId: primaryFd.id,
        type: "SUPPORT_ADDED",
        payload: { providerId: sup.providerId, providerName: sup.name },
        createdAt: addHours(createdAt, 3),
      });
    }

    if (item.withNote) {
      const noteId = crypto.randomUUID();
      const noteText = VISIT_NOTES[0];
      noteData.push({
        id: noteId,
        appointmentId: apptId,
        authorUserId: prov.userId,
        body: noteText,
        createdAt: endsAt,
        updatedAt: endsAt,
      });
      eventData.push({
        appointmentId: apptId,
        actorUserId: prov.userId,
        type: "NOTE_ADDED",
        payload: {
          noteId,
          authorName: prov.name,
          writtenAt: endsAt.toISOString(),
          text: noteText,
        },
        createdAt: endsAt,
      });
    }
  }

  await prisma.appointment.createMany({ data: appointmentData });
  await prisma.appointmentSupportingProvider.createMany({ data: supportData });
  await prisma.visitNote.createMany({ data: noteData });
  await prisma.appointmentEvent.createMany({ data: eventData });

  // Next 2 weeks: generate OPEN slots using the same bulkCreateSlots() / expandPattern() service
  const fromDate = formatInTimeZone(now, tz, "yyyy-MM-dd");
  const toDate = formatInTimeZone(addDays(now, 14), tz, "yyyy-MM-dd");

  let bulkCreatedTotal = 0;
  let bulkSkippedTotal = 0;
  for (const prov of providers) {
    const bulkRes = await bulkCreateSlots(fdActor, {
      providerId: prov.providerId,
      fromDate,
      toDate,
      pattern: [
        { weekday: "MON", start: "09:00", end: "12:00" },
        { weekday: "TUE", start: "09:00", end: "12:00" },
        { weekday: "WED", start: "09:00", end: "12:00" },
        { weekday: "THU", start: "14:00", end: "17:00" },
        { weekday: "FRI", start: "09:00", end: "12:00" },
      ],
      slotDurationMinutes: 30,
    });
    bulkCreatedTotal += bulkRes.created.length;
    bulkSkippedTotal += bulkRes.skipped.length;
  }

  console.log(
    `Seeded ${frontDeskUsers.length} front-desk users, ${providers.length} providers, ${patientRows.length} patients, ${appointmentData.length} historical/live appointments, and ${bulkCreatedTotal} open slots (${bulkSkippedTotal} skipped).`
  );
  console.log("\nDemo credentials (password: " + SEED_PASSWORD + "):");
  for (const fd of frontDeskSpecs) {
    console.log(`  FRONT_DESK : ${fd.email} (${fd.name})`);
  }
  for (const p of providerSpecs) {
    console.log(`  PROVIDER   : ${p.email} (${p.name})`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
