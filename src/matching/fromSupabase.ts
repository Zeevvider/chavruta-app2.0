// src/matching/fromSupabase.ts
// Turns rows from the Supabase tables (supabase/migrations) into the
// LearnerProfile shape the matching engine expects.
import type { LearnerProfile, WeeklySlot } from './matching';

export type ProfileRow = {
  id: string;
  name: string;
  gender: 'male' | 'female';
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

export function toLearnerProfiles(profiles: ProfileRow[], availability: AvailabilityRow[]): LearnerProfile[] {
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
    level: p.level,
    languages: p.languages ?? [],
    topics: p.topics ?? [],
    timezone: p.timezone,
    availability: byUser.get(p.id) ?? [],
  }));
}
