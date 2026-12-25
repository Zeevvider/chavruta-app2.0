// src/profile/profileForm.ts
// Checks a learner's sign-up answers and turns them into Supabase rows.
// Pure TypeScript, tested in tests/profileForm.test.ts.
import { ageOn, MIN_AGE, parseTime } from '../matching/matching.ts';
import type { Gender, Level, MatchPreference, WeeklySlot } from '../matching/matching.ts';

export type ProfileDraft = {
  name: string;
  gender: Gender | null;
  birthDate: string; // "YYYY-MM-DD", or "" before it is filled in
  languages: string[];
  topics: string[];
  level: Level;
  matchPreference: MatchPreference;
  timezone: string;
  availability: WeeklySlot[];
};

export type DraftField = 'name' | 'gender' | 'birthDate' | 'languages' | 'topics' | 'availability';
export type DraftErrors = Partial<Record<DraftField, string>>;

export const emptyDraft = (timezone = 'UTC'): ProfileDraft => ({
  name: '',
  gender: null,
  birthDate: '',
  languages: ['English'],
  topics: [],
  level: 'beginner',
  matchPreference: 'same',
  timezone,
  availability: [],
});

/** Day, month and year as typed -> "YYYY-MM-DD", or null when it is not a real date. */
export function buildBirthDate(day: string, month: string, year: string): string | null {
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  if (!Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y)) return null;
  if (y < 1900 || m < 1 || m > 12 || d < 1) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Only the fields listed in `fields` are checked, so each sign-up screen can check its own part. */
export function validateDraft(
  draft: ProfileDraft,
  today: Date = new Date(),
  fields: DraftField[] = ['name', 'gender', 'birthDate', 'languages', 'topics', 'availability'],
): DraftErrors {
  const errors: DraftErrors = {};
  const want = (f: DraftField) => fields.includes(f);
  const name = draft.name.trim();

  if (want('name')) {
    if (!name) errors.name = 'Please enter your name.';
    else if (name.length > 60) errors.name = 'Please keep your name under 60 letters.';
  }
  if (want('gender') && !draft.gender) errors.gender = 'Please choose male or female.';
  if (want('birthDate')) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.birthDate)) errors.birthDate = 'Please enter your date of birth.';
    else if (draft.birthDate > today.toISOString().slice(0, 10)) errors.birthDate = 'That date is in the future.';
    else if (ageOn(draft.birthDate, today) < MIN_AGE) errors.birthDate = `Stender is for learners aged ${MIN_AGE} and over.`;
  }
  if (want('languages') && draft.languages.length === 0) errors.languages = 'Choose at least one language.';
  if (want('topics') && draft.topics.length === 0) errors.topics = 'Choose at least one topic.';
  if (want('availability')) {
    if (draft.availability.length === 0) errors.availability = 'Add at least one time you are free.';
    else if (draft.availability.some((s) => parseTime(s.start) === parseTime(s.end))) {
      errors.availability = 'A free time needs a start and an end that differ.';
    }
  }
  return errors;
}

export const isValid = (errors: DraftErrors) => Object.keys(errors).length === 0;

export function toProfileRow(draft: ProfileDraft, userId: string) {
  return {
    id: userId,
    name: draft.name.trim(),
    gender: draft.gender,
    birth_date: draft.birthDate,
    match_preference: draft.matchPreference,
    level: draft.level,
    languages: draft.languages,
    topics: draft.topics,
    timezone: draft.timezone,
  };
}

export function toAvailabilityRows(draft: ProfileDraft, userId: string) {
  return draft.availability.map((s) => ({
    user_id: userId,
    day: s.day,
    start_time: s.start,
    end_time: s.end,
  }));
}
