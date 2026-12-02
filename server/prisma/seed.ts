import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../src/db";

const SEED_PASSWORD = process.env.SEED_PASSWORD ?? "Demo@1234";

async function main() {
  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 10);

  const frontDeskUsers = [
    { email: "priya@clinic.local", name: "Priya Sharma" },
    { email: "arjun@clinic.local", name: "Arjun Nair" },
  ];

  for (const fd of frontDeskUsers) {
    await prisma.user.upsert({
      where: { email: fd.email },
      update: { name: fd.name, passwordHash, role: "FRONT_DESK" },
      create: {
        email: fd.email,
        name: fd.name,
        passwordHash,
        role: "FRONT_DESK",
      },
    });
  }

  const providerUsers = [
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
  ];

  for (const p of providerUsers) {
    const user = await prisma.user.upsert({
      where: { email: p.email },
      update: { name: p.name, passwordHash, role: "PROVIDER" },
      create: {
        email: p.email,
        name: p.name,
        passwordHash,
        role: "PROVIDER",
      },
    });

    await prisma.provider.upsert({
      where: { userId: user.id },
      update: { displayName: p.name, specialty: p.specialty, active: true },
      create: {
        userId: user.id,
        displayName: p.name,
        specialty: p.specialty,
        active: true,
      },
    });
  }

  console.log("Seeded 2 front-desk users and 3 provider users.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
