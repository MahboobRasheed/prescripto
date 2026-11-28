// Seeds demo doctors so a fresh deployment is not empty:  npm run seed
// Safe to re-run: doctors whose email already exists are skipped.
import crypto from 'crypto';
import { readFileSync } from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';
import { pool, query } from '../config/db.js';
import { runMigrations } from './migrate.js';
import { saveImage } from '../utils/storage.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const doctors = JSON.parse(readFileSync(path.join(here, 'seed-data.json'), 'utf8'));
const imagesDir = path.resolve(here, '../seed-images');

const password = process.env.SEED_DOCTOR_PASSWORD || crypto.randomBytes(9).toString('base64url');

const run = async () => {
  await runMigrations();
  const passwordHash = await bcrypt.hash(password, 10);
  let created = 0;

  for (const doctor of doctors) {
    const exists = await query('SELECT 1 FROM doctors WHERE lower(email) = $1', [doctor.email]);
    if (exists.rows[0]) continue;

    const buffer = readFileSync(path.join(imagesDir, `${doctor.image}.png`));
    const imageUrl = await saveImage({ buffer, mimetype: 'image/png' });

    await query(
      `INSERT INTO doctors (name, email, password, image, speciality, degree, experience, about, fees, address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
      [
        doctor.name,
        doctor.email,
        passwordHash,
        imageUrl,
        doctor.speciality,
        doctor.degree,
        doctor.experience,
        doctor.about,
        doctor.fees,
        JSON.stringify(doctor.address),
      ]
    );
    created += 1;
    console.log(`+ ${doctor.name}`);
  }

  console.log(`\nSeeded ${created} doctor(s).`);
  if (created > 0) {
    console.log(`Demo doctor login -> email: any seeded address (e.g. ${doctors[0].email})  password: ${password}`);
    console.log('Write this password down now; it is not stored anywhere in plain text.');
  }
};

run()
  .catch((error) => {
    console.error('Seeding failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
