// Req 55: the transcript can be shown for one attended academic year (its Winter, Spring and Summer
// terms and their first / second makeups) or as the entire transcript.

export const ENTIRE_TRANSCRIPT = 'all';

const startYear = (academicYear) => Number(String(academicYear || '').slice(0, 4)) || 0;

/** The academic years the student has transcript results in, newest first, e.g. ['2025/2026', '2024/2025']. */
export function attendedYears(completed = []) {
  return [...new Set(completed.map((course) => course.academicYear).filter(Boolean))]
    .sort((a, b) => startYear(b) - startYear(a));
}

/** The transcript rows of one academic year, or all of them for ENTIRE_TRANSCRIPT. */
export function transcriptFor(completed = [], year = ENTIRE_TRANSCRIPT) {
  if (!year || year === ENTIRE_TRANSCRIPT) return completed;
  return completed.filter((course) => course.academicYear === year);
}
