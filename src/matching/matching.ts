// src/matching/matching.ts
//
// Chavruta matching engine.
// Pure TypeScript with no imports, so it runs the same in the app, on a
// server, and in Node's built-in test runner (see tests/matching.test.ts).
//
// Hard rules (a candidate who fails one is never suggested):
//   1. Both learners are 18 or over.
//   2. Not yourself, not someone you excluded (already matched, passed),
//      and neither of you has blocked the other.
//   3. Gender: each learner chooses 'same' (same gender only, the default) or
//      'any'. A man and a woman are matched only when BOTH chose 'any'.
//   4. At least one shared language.
//   5. Enough free time in common each week (default 30 minutes).
//
// Everyone who passes gets a score from 0 to 100:
//   topics 40 + shared free time 30 + level 30.
// A close level weighs as much as plenty of free time: a chavruta far above
// or below you rarely lasts.

export type Gender = 'male' | 'female';
export type Level = 'beginner' | 'intermediate' | 'advanced';
/** 'same' = same gender only (default). 'any' = open to men and women. */
export type MatchPreference = 'same' | 'any';

/** A block of free time in the learner's own time zone. day: 0 = Sunday ... 6 = Shabbat. */
export type WeeklySlot = {
  day: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  start: string; // "HH:MM", 24-hour
  end: string; // "HH:MM", 24-hour; "24:00" allowed; an end before start runs past midnight
};

export type LearnerProfile = {
  id: string;
  name: string;
  gender: Gender;
  birthDate: string; // "YYYY-MM-DD"
  matchPreference?: MatchPreference; // default 'same'
  blockedIds?: string[]; // learners this person has blocked
  level: Level;
  languages: string[];
  topics: string[];
  timezone: string; // IANA name, e.g. "Asia/Jerusalem", "America/New_York"
  availability: WeeklySlot[];
};

/** A shared window in minutes from the start of the week (Sunday 00:00 UTC). */
export type UtcWindow = { start: number; end: number };

export type MatchSuggestion = {
  candidate: LearnerProfile;
  score: number;
  sharedTopics: string[];
  sharedLanguages: string[];
  sharedMinutesPerWeek: number;
  sharedWindows: UtcWindow[];
  reasons: string[];
};

export type MatchOptions = {
  limit?: number; // default 5
  minSharedMinutes?: number; // default 30
  excludeIds?: string[];
  referenceDate?: Date; // which date's time-zone offsets to use (summer time); default now
};

export const MIN_AGE = 18;
export const WEEK_MINUTES = 7 * 24 * 60;
const DAY_MINUTES = 24 * 60;
const LEVEL_RANK: Record<Level, number> = { beginner: 0, intermediate: 1, advanced: 2 };
const TOPIC_POINTS = 40;
const TIME_POINTS = 30;
const LEVEL_POINTS = 30;
const FULL_TIME_MINUTES = 180; // 3 shared hours a week earns full time points

// ---------- helpers ----------

const norm = (s: string) => s.trim().toLowerCase();

function intersect(a: string[], b: string[]): string[] {
  const bSet = new Set(b.map(norm));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of a) {
    const k = norm(item);
    if (bSet.has(k) && !seen.has(k)) {
      seen.add(k);
      out.push(item.trim());
    }
  }
  return out;
}

export function parseTime(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) throw new Error(`Bad time "${hhmm}", expected HH:MM`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || (h === 24 && min !== 0)) throw new Error(`Bad time "${hhmm}"`);
  return h * 60 + min;
}

/** Minutes to add to UTC to get local time in `timeZone` at `date` (e.g. +120 for Jerusalem in winter). */
export function utcOffsetMinutes(timeZone: string, date: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  const wholeSeconds = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtc - wholeSeconds) / 60000);
}

/** Sort and join touching or overlapping windows. */
export function mergeWindows(windows: UtcWindow[]): UtcWindow[] {
  const sorted = windows.filter((w) => w.end > w.start).sort((a, b) => a.start - b.start);
  const out: UtcWindow[] = [];
  for (const w of sorted) {
    const last = out[out.length - 1];
    if (last && w.start <= last.end) last.end = Math.max(last.end, w.end);
    else out.push({ ...w });
  }
  return out;
}

/** Place [start, end) on the weekly circle, splitting it where it wraps past the week's end. */
function wrap(start: number, end: number): UtcWindow[] {
  const s = ((start % WEEK_MINUTES) + WEEK_MINUTES) % WEEK_MINUTES;
  const e = s + (end - start);
  if (e <= WEEK_MINUTES) return [{ start: s, end: e }];
  return [
    { start: s, end: WEEK_MINUTES },
    { start: 0, end: e - WEEK_MINUTES },
  ];
}

/** A learner's free time as UTC windows of the week. */
export function toUtcWindows(profile: LearnerProfile, referenceDate: Date = new Date()): UtcWindow[] {
  const offset = utcOffsetMinutes(profile.timezone, referenceDate);
  const windows: UtcWindow[] = [];
  for (const slot of profile.availability) {
    const startLocal = slot.day * DAY_MINUTES + parseTime(slot.start);
    let endLocal = slot.day * DAY_MINUTES + parseTime(slot.end);
    if (endLocal <= startLocal) endLocal += DAY_MINUTES; // runs past midnight
    windows.push(...wrap(startLocal - offset, endLocal - offset));
  }
  return mergeWindows(windows);
}

/** The windows both learners are free. */
export function sharedWindows(a: UtcWindow[], b: UtcWindow[]): UtcWindow[] {
  const out: UtcWindow[] = [];
  let i = 0;
  let j = 0;
  const A = mergeWindows(a);
  const B = mergeWindows(b);
  while (i < A.length && j < B.length) {
    const start = Math.max(A[i].start, B[j].start);
    const end = Math.min(A[i].end, B[j].end);
    if (end > start) out.push({ start, end });
    if (A[i].end < B[j].end) i++;
    else j++;
  }
  return out;
}

const totalMinutes = (ws: UtcWindow[]) => ws.reduce((sum, w) => sum + (w.end - w.start), 0);

/** Age in whole years on `on`. */
export function ageOn(birthDate: string, on: Date = new Date()): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  if (!m) throw new Error(`Bad birth date "${birthDate}", expected YYYY-MM-DD`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  let age = on.getUTCFullYear() - y;
  const beforeBirthday = on.getUTCMonth() + 1 < mo || (on.getUTCMonth() + 1 === mo && on.getUTCDate() < d);
  if (beforeBirthday) age--;
  return age;
}

export const isAdult = (birthDate: string, on: Date = new Date()) => ageOn(birthDate, on) >= MIN_AGE;

/** True when the two learners' gender choices allow them to be matched. */
export function genderAllowed(a: LearnerProfile, b: LearnerProfile): boolean {
  if (a.gender === b.gender) return true;
  return (a.matchPreference ?? 'same') === 'any' && (b.matchPreference ?? 'same') === 'any';
}

const blocked = (a: LearnerProfile, b: LearnerProfile) =>
  !!a.blockedIds?.includes(b.id) || !!b.blockedIds?.includes(a.id);

// ---------- scoring ----------

/** Score one pair, or return null if a hard rule rules the pair out. */
export function scorePair(
  me: LearnerProfile,
  candidate: LearnerProfile,
  options: MatchOptions = {},
): MatchSuggestion | null {
  const minShared = options.minSharedMinutes ?? 30;
  const ref = options.referenceDate ?? new Date();

  if (candidate.id === me.id) return null;
  if (!isAdult(me.birthDate, ref) || !isAdult(candidate.birthDate, ref)) return null;
  if (options.excludeIds?.includes(candidate.id)) return null;
  if (blocked(me, candidate)) return null;
  if (!genderAllowed(me, candidate)) return null;

  const sharedLanguages = intersect(me.languages, candidate.languages);
  if (sharedLanguages.length === 0) return null;

  const windows = sharedWindows(toUtcWindows(me, ref), toUtcWindows(candidate, ref));
  const sharedMinutes = totalMinutes(windows);
  if (sharedMinutes < minShared) return null;

  const sharedTopics = intersect(me.topics, candidate.topics);
  const topicBase = Math.max(1, Math.min(me.topics.length, candidate.topics.length));
  const topicScore = TOPIC_POINTS * Math.min(1, sharedTopics.length / topicBase);
  const timeScore = TIME_POINTS * Math.min(1, sharedMinutes / FULL_TIME_MINUTES);
  const levelGap = Math.abs(LEVEL_RANK[me.level] - LEVEL_RANK[candidate.level]);
  const levelScore = LEVEL_POINTS * (1 - levelGap / 2);

  const reasons: string[] = [];
  if (sharedTopics.length) reasons.push(`Both want to learn ${sharedTopics.join(', ')}`);
  reasons.push(`${Math.round((sharedMinutes / 60) * 10) / 10} free hours in common each week`);
  if (levelGap === 0) reasons.push('Same level');
  reasons.push(`Can learn in ${sharedLanguages.join(', ')}`);

  return {
    candidate,
    score: Math.round(topicScore + timeScore + levelScore),
    sharedTopics,
    sharedLanguages,
    sharedMinutesPerWeek: sharedMinutes,
    sharedWindows: windows,
    reasons,
  };
}

/** The best chavruta suggestions for `me`, highest score first. */
export function suggestMatches(
  me: LearnerProfile,
  candidates: LearnerProfile[],
  options: MatchOptions = {},
): MatchSuggestion[] {
  const limit = options.limit ?? 5;
  return candidates
    .map((c) => scorePair(me, c, options))
    .filter((s): s is MatchSuggestion => s !== null)
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.sharedMinutesPerWeek - a.sharedMinutesPerWeek ||
        a.candidate.id.localeCompare(b.candidate.id),
    )
    .slice(0, limit);
}

/** Turn a UTC window back into the learner's local day and time, for showing booking options. */
export function windowToLocal(
  window: UtcWindow,
  timeZone: string,
  referenceDate: Date = new Date(),
): { day: number; start: string; end: string } {
  const offset = utcOffsetMinutes(timeZone, referenceDate);
  const startLocal = (((window.start + offset) % WEEK_MINUTES) + WEEK_MINUTES) % WEEK_MINUTES;
  const endLocal = startLocal + (window.end - window.start);
  const fmt = (m: number) => {
    const inDay = m % DAY_MINUTES;
    return `${String(Math.floor(inDay / 60)).padStart(2, '0')}:${String(inDay % 60).padStart(2, '0')}`;
  };
  return { day: Math.floor(startLocal / DAY_MINUTES), start: fmt(startLocal), end: fmt(endLocal) };
}
