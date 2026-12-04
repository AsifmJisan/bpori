import bcrypt from 'bcryptjs';
import { count } from 'drizzle-orm';
import {
  db,
  sql,
  users,
  schoolSettings,
} from './index.js';

async function seed() {
  console.log('Checking existing database state...');
  const existingUsers = await db.select({ total: count() }).from(users);
  if ((existingUsers[0]?.total ?? 0) > 0) {
    console.log('Admin account already exists. Skipping seed.');
    await sql.end();
    return;
  }

  console.log('Seeding initial admin account and baseline institution settings...');

  const adminHash = await bcrypt.hash('admin123', 10);
  await db.insert(users).values({
    email: 'admin@futureintschool2015.com',
    name: 'System Administrator',
    role: 'admin',
    passwordHash: adminHash,
    avatarInitials: 'SA',
  });

  const existingSettings = await db.select({ total: count() }).from(schoolSettings);
  if ((existingSettings[0]?.total ?? 0) === 0) {
    await db.insert(schoolSettings).values({
      schoolName: 'Future International School & College',
      shortName: 'FISC',
      tagline: 'Academic Excellence & Character Formation',
      address: '',
      phone: '',
      email: 'admin@futureintschool2015.com',
      website: '',
      establishedYear: '2015',
      currentSession: String(new Date().getFullYear()),
      heroTitle: 'Future International School & College',
      heroSubtitle:
        'Unified Academic, Attendance, Examination, and Financial Management Portal.',
      principalName: '',
      principalMessage: '',
      admissionOpen: true,
    });
  }

  console.log('Clean initialization completed (admin credentials preserved, zero demo records).');
  await sql.end();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
