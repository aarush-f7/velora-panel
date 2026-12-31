import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { User, USER_ROLES } from '../models/User.js';

const SALT_ROUNDS = 10;

const DEMO_USERS_CONFIG = [
  {
    name: 'Velora Admin',
    email: process.env.DEMO_ADMIN_EMAIL || 'admin@velora.local',
    passwordEnvKey: 'DEMO_ADMIN_PASSWORD',
    role: 'admin',
  },
  {
    name: 'Velora Manager',
    email: process.env.DEMO_MANAGER_EMAIL || 'manager@velora.local',
    passwordEnvKey: 'DEMO_MANAGER_PASSWORD',
    role: 'manager',
  },
  {
    name: 'Velora Staff',
    email: process.env.DEMO_STAFF_EMAIL || 'staff@velora.local',
    passwordEnvKey: 'DEMO_STAFF_PASSWORD',
    role: 'staff',
  },
];

async function seedUsers() {
  const missingEnvKeys = DEMO_USERS_CONFIG.filter(
    ({ passwordEnvKey }) => !process.env[passwordEnvKey]?.trim()
  ).map(({ passwordEnvKey }) => passwordEnvKey);

  if (missingEnvKeys.length > 0) {
    console.error(
      `Missing required environment variable(s): ${missingEnvKeys.join(', ')}`
    );
    process.exit(1);
  }

  const invalidRoles = DEMO_USERS_CONFIG.filter(
    ({ role }) => !USER_ROLES.includes(role)
  ).map(({ role }) => role);

  if (invalidRoles.length > 0) {
    console.error(`Invalid role(s) in seed config: ${invalidRoles.join(', ')}`);
    process.exit(1);
  }

  try {
    await connectDB();

    let createdCount = 0;
    let skippedCount = 0;

    for (const entry of DEMO_USERS_CONFIG) {
      const normalizedEmail = entry.email.trim().toLowerCase();
      const existing = await User.findOne({ email: normalizedEmail });

      if (existing) {
        skippedCount += 1;
        console.log(`Skipped (already exists): ${entry.role} <${normalizedEmail}>`);
        continue;
      }

      const passwordHash = await bcrypt.hash(
        process.env[entry.passwordEnvKey],
        SALT_ROUNDS
      );

      await User.create({
        name: entry.name,
        email: normalizedEmail,
        passwordHash,
        role: entry.role,
        isActive: true,
      });

      createdCount += 1;
      console.log(`Created: ${entry.role} <${normalizedEmail}>`);
    }

    console.log(`Seed complete. Created: ${createdCount}, Skipped: ${skippedCount}`);
  } catch (error) {
    console.error('Failed to seed users:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedUsers();
