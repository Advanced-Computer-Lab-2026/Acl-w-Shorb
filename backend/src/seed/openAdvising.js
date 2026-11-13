/**
 * DEV ONLY: opens the current term's advising deadline so advising draft actions (Req 62-82, e.g. slot
 * assignment Req 75-78) can be tested and demoed after the real deadline has passed.
 *
 *   npm run seed:open-advising            deadline = end of the day 14 days from now
 *   npm run seed:open-advising -- 30      deadline = end of the day 30 days from now
 *
 * Why a separate script: a valid Winter term's advising deadline must fall in the first 2 teaching weeks
 * (Req 16, utils/termRules.js), so `npm run seed` cannot open advising in November. This writes the date
 * straight to the collection (skipping term validation) and changes nothing else. Run it after `npm run seed`;
 * re-seeding restores the real deadline. Like the seed, it only runs against a usms_* database.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { AcademicTerm } from '../models/index.js';

const DAY = 24 * 60 * 60 * 1000;

async function main() {
  const days = Number(process.argv[2] ?? 14);
  if (!Number.isInteger(days) || days < 1 || days > 120) throw new Error('Days must be a whole number from 1 to 120.');
  if (process.env.NODE_ENV === 'production') throw new Error('This dev script cannot run with NODE_ENV=production.');
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set. Run from backend/ with backend/.env configured.');

  await mongoose.connect(process.env.MONGO_URI);
  try {
    const dbName = mongoose.connection.name;
    if (!dbName.startsWith('usms_')) throw new Error(`Refusing to change "${dbName}": only your own usms_* database.`);

    const term = await AcademicTerm.findOne({ isCurrent: true }).select('name advisingDeadline').lean();
    if (!term) throw new Error('No current term. Run `npm run seed` first.');

    const deadline = new Date(Date.now() + days * DAY);
    deadline.setHours(23, 59, 59, 0);
    // Skips termDateProblems() on purpose (see the comment at the top).
    await AcademicTerm.collection.updateOne({ _id: term._id }, { $set: { advisingDeadline: deadline } });
    console.log(`${term.name}: advising deadline moved from ${term.advisingDeadline.toISOString()} to ${deadline.toISOString()} (${dbName}).`);
    console.log('Run `npm run seed` to restore the real deadline.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
