// src/matching/fromSupabase.ts
// Turns rows from the Supabase tables (supabase/migrations) into the
// LearnerProfile shape the matching engine expects.
import type { LearnerProfile, WeeklySlot } from './matching.ts';

export type ProfileRow = {
  id: string;
  name: string;
  gender: 'male' | 'female';
  birth_date: string; // "YYYY-MM-DD"
  match_preference: 'same' | 'any';
  level: 'beginner' | 'intermediate' | 'advanced';
  languages: string[] | null;
  topics: string[] | null;
  timezone: string;
};

export type AvailabilityRow = {
  user_id: string;
  day: number;
  start_time: string; // "HH:MM:SS" from Postgres
  end_time: string;
};

const hhmm = (t: string) => t.slice(0, 5);

export type BlockRow = { blocker: string; blocked: string };

/** `blocks` may hold only the current learner's own rows (row security); the
 *  profiles query already hides people who blocked them. */
export function toLearnerProfiles(
  profiles: ProfileRow[],
  availability: AvailabilityRow[],
  blocks: BlockRow[] = [],
): LearnerProfile[] {
  const byUser = new Map<string, WeeklySlot[]>();
  for (const a of availability) {
    const list = byUser.get(a.user_id) ?? [];
    list.push({ day: a.day as WeeklySlot['day'], start: hhmm(a.start_time), end: hhmm(a.end_time) });
    byUser.set(a.user_id, list);
  }
  return profiles.map((p) => ({
    id: p.id,
    name: p.name,
    gender: p.gender,
    birthDate: p.birth_date,
    matchPreference: p.match_preference,
    blockedIds: blocks.filter((b) => b.blocker === p.id).map((b) => b.blocked),
    level: p.level,
    languages: p.languages ?? [],
    topics: p.topics ?? [],
    timezone: p.timezone,
    availability: byUser.get(p.id) ?? [],
  }));
}
