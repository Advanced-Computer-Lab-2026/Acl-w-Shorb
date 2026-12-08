/**
 * Shared pure bounded timetable CSP solver (MRV backtracking + optional partial fallback).
 * Reused by both advising student auto-scheduling and coordinator standard schedule templates.
 */
import * as E from '../constants/index.js';
import { meetingsOverlap } from '../utils/timetable.js';

const DAY_ORDER = E.WEEK_DAYS;
const idOf = (value) => (value == null ? '' : String(value?._id ?? value));

export const DEFAULT_SEARCH_LIMITS = Object.freeze({
  maxNodes: 15_000,
  maxCandidates: 60,
  maxPartialNodes: 10_000,
});

/** First overlapping meeting between two sections (or null). */
export function sectionsOverlap(a, b) {
  const ma = a?.meetings || [];
  const mb = b?.meetings || [];
  for (let i = 0; i < ma.length; i += 1) {
    for (let j = 0; j < mb.length; j += 1) {
      if (meetingsOverlap(ma[i], mb[j])) return ma[i];
    }
  }
  return null;
}

export function clashesAny(section, list) {
  for (let i = 0; i < list.length; i += 1) {
    if (sectionsOverlap(list[i], section)) return true;
  }
  return false;
}

/** Campus days and total idle gap minutes between consecutive classes on each teaching day. */
export function computeGapStats(meetings = []) {
  const byDay = new Map();
  meetings.forEach((m) => {
    if (!byDay.has(m.day)) byDay.set(m.day, []);
    byDay.get(m.day).push(m);
  });
  const activeDays = DAY_ORDER.filter((d) => byDay.has(d));
  let totalIdleMinutes = 0;
  byDay.forEach((dayMeetings) => {
    const ordered = [...dayMeetings].sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute);
    for (let i = 1; i < ordered.length; i += 1) {
      const gap = ordered[i].startMinute - ordered[i - 1].endMinute;
      if (gap > 0) totalIdleMinutes += gap;
    }
  });
  return { activeDays, campusDays: activeDays.length, totalIdleMinutes };
}

export function placementSignatures(placementMap) {
  const secParts = [];
  const timeParts = [];
  placementMap.forEach((section, key) => {
    if (!section) return;
    secParts.push(`${key}=${idOf(section)}`);
    (section.meetings || []).forEach((m) => timeParts.push(`${m.day}:${m.startMinute}-${m.endMinute}`));
  });
  return {
    sectionKey: secParts.sort().join('|'),
    timeKey: timeParts.sort().join('|'),
  };
}

/** Picks up to `maxAlternatives` ranked solutions preferring distinct weekly time shapes first. */
export function pickDiverseTop(candidates, maxAlternatives, compareFn) {
  if (!candidates.length) return [];
  const sorted = [...candidates].sort(compareFn);
  const chosen = [];
  const seenSec = new Set();
  const seenTime = new Set();

  for (let pass = 0; pass < 2 && chosen.length < maxAlternatives; pass += 1) {
    for (let i = 0; i < sorted.length && chosen.length < maxAlternatives; i += 1) {
      const c = sorted[i];
      if (seenSec.has(c.sectionKey)) continue;
      if (pass === 0 && seenTime.has(c.timeKey)) continue;
      chosen.push(c);
      seenSec.add(c.sectionKey);
      seenTime.add(c.timeKey);
    }
  }
  return chosen;
}

/**
 * Runs bounded MRV complete search, with optional branch-and-bound partial fallback.
 *   variables:         [{ key, domain: Section[], priority?: number, tieKey?: string }]
 *   fixedSections:     sections already placed (never checked against each other, only against variables)
 *   initialPlacement:  Map<key, Section> pre-populated with fixed/locked variables
 *   evaluatePlacement: (placementMap) => candidate object (merged with sectionKey & timeKey)
 *   compareCandidate:  (a, b) => number (smaller = better)
 */
export function runTimetableSearch({
  variables = [],
  fixedSections = [],
  initialPlacement = new Map(),
  allowPartial = false,
  skipComplete = false,
  evaluatePlacement,
  compareCandidate,
  maxAlternatives = 3,
  limits = DEFAULT_SEARCH_LIMITS,
}) {
  const cap = { ...DEFAULT_SEARCH_LIMITS, ...limits };
  const makeCandidate = (map) => ({
    placement: new Map(map),
    ...placementSignatures(map),
    ...evaluatePlacement(map),
  });

  // Phase 1: Complete MRV backtracking with forward checking.
  const complete = [];
  const seenComplete = new Set();
  let nodes = 0;
  let searchIncomplete = false;
  let deepestConflictVar = null;
  let deepestDepth = -1;

  if (!skipComplete) {
    const placement = new Map(initialPlacement);
    const placed = [...fixedSections];
    const assigned = new Array(variables.length).fill(false);

    const search = (depth) => {
      if (complete.length >= cap.maxCandidates) return;
      if (nodes >= cap.maxNodes) { searchIncomplete = true; return; }
      nodes += 1;

      if (depth === variables.length) {
        const cand = makeCandidate(placement);
        if (!seenComplete.has(cand.sectionKey)) {
          seenComplete.add(cand.sectionKey);
          complete.push(cand);
        }
        return;
      }

      let pickIdx = -1;
      let pickFeasible = null;
      for (let i = 0; i < variables.length; i += 1) {
        if (assigned[i]) continue;
        const v = variables[i];
        const feasible = v.domain.filter((s) => !clashesAny(s, placed));
        if (!feasible.length) {
          if (depth > deepestDepth) { deepestDepth = depth; deepestConflictVar = v; }
          return;
        }
        const better = pickIdx === -1
          || feasible.length < pickFeasible.length
          || (feasible.length === pickFeasible.length && (
            ((v.priority || 0) !== (variables[pickIdx].priority || 0) && (v.priority || 0) > (variables[pickIdx].priority || 0))
            || ((v.priority || 0) === (variables[pickIdx].priority || 0) && String(v.tieKey || '').localeCompare(String(variables[pickIdx].tieKey || '')) < 0)
          ));
        if (better) { pickIdx = i; pickFeasible = feasible; }
      }

      const v = variables[pickIdx];
      assigned[pickIdx] = true;
      for (let i = 0; i < pickFeasible.length; i += 1) {
        if (complete.length >= cap.maxCandidates || searchIncomplete) break;
        const sec = pickFeasible[i];
        placement.set(v.key, sec);
        placed.push(sec);
        search(depth + 1);
        placed.pop();
        placement.delete(v.key);
      }
      assigned[pickIdx] = false;
    };

    search(0);
  }

  if (complete.length > 0) {
    return {
      completeFound: true,
      searchIncomplete,
      deepestConflictVar: null,
      candidates: pickDiverseTop(complete, maxAlternatives, compareCandidate),
    };
  }

  if (!allowPartial) {
    return { completeFound: false, searchIncomplete, deepestConflictVar, candidates: [] };
  }

  // Phase 2: Best-effort partial branch-and-bound (maximize placed count, then priority count).
  const ordered = [...variables].sort((a, b) => (
    ((b.priority || 0) - (a.priority || 0))
    || (a.domain.length - b.domain.length)
    || String(a.tieKey || '').localeCompare(String(b.tieKey || ''))
  ));
  const prioSuffix = new Array(ordered.length + 1).fill(0);
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    prioSuffix[i] = prioSuffix[i + 1] + (ordered[i].priority > 0 ? 1 : 0);
  }

  const placement = new Map(initialPlacement);
  const placed = [...fixedSections];
  const baseCount = initialPlacement.size;
  let partialNodes = 0;
  let partialIncomplete = false;
  let bestCount = baseCount;
  let bestPrio = 0;
  let partials = [];
  const seenPartial = new Set();

  const record = (count, prio) => {
    if (count < bestCount || (count === bestCount && prio < bestPrio)) return;
    const cand = makeCandidate(placement);
    if (count > bestCount || (count === bestCount && prio > bestPrio)) {
      bestCount = count;
      bestPrio = prio;
      partials = [cand];
      seenPartial.clear();
      seenPartial.add(cand.sectionKey);
      return;
    }
    if (!seenPartial.has(cand.sectionKey) && partials.length < cap.maxCandidates) {
      seenPartial.add(cand.sectionKey);
      partials.push(cand);
    }
  };

  const searchPartial = (idx, count, prio) => {
    if (partialNodes >= cap.maxPartialNodes) { partialIncomplete = true; return; }
    partialNodes += 1;

    const rem = ordered.length - idx;
    if (count + rem < bestCount) return;
    if (count + rem === bestCount && prio + prioSuffix[idx] < bestPrio) return;
    if (idx === ordered.length) { record(count, prio); return; }

    const v = ordered[idx];
    let tried = false;
    for (let i = 0; i < v.domain.length && !partialIncomplete; i += 1) {
      const sec = v.domain[i];
      if (clashesAny(sec, placed)) continue;
      tried = true;
      placement.set(v.key, sec);
      placed.push(sec);
      searchPartial(idx + 1, count + 1, prio + (v.priority > 0 ? 1 : 0));
      placed.pop();
      placement.delete(v.key);
    }
    if (!partialIncomplete && (!tried || count + (rem - 1) >= bestCount)) {
      searchPartial(idx + 1, count, prio);
    }
  };

  searchPartial(0, baseCount, 0);
  if (!partials.length) partials.push(makeCandidate(placement));

  return {
    completeFound: false,
    searchIncomplete: searchIncomplete || partialIncomplete,
    deepestConflictVar,
    candidates: pickDiverseTop(partials, maxAlternatives, compareCandidate),
  };
}
