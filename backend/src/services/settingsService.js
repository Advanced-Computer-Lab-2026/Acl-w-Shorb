// Reads a policy number from the `settings` collection, falling back to DEFAULT_SETTINGS.
import { Setting, DEFAULT_SETTINGS } from '../models/index.js';

export async function getSetting(key) {
  const doc = await Setting.findOne({ key }).lean();
  if (doc) return doc.value;
  const fallback = DEFAULT_SETTINGS.find((s) => s.key === key);
  if (!fallback) throw new Error(`Unknown setting "${key}"`);
  return fallback.value;
}
