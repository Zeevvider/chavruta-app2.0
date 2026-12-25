// src/matching/matchService.ts
// Loads chavruta suggestions and handles requests, blocks and reports in Supabase.
import { supabase } from '../../others/config/lib/supabase';
import { suggestMatches, type MatchSuggestion } from './matching.ts';
import { toLearnerProfiles, type AvailabilityRow, type BlockRow, type ProfileRow } from './fromSupabase.ts';
import { excludedIds, incomingPending, type RequestRow } from './requests.ts';

const PROFILE_COLUMNS = 'id, name, gender, birth_date, match_preference, level, languages, topics, timezone';

export type ReportReason = 'inappropriate' | 'harassment' | 'underage' | 'fake_profile' | 'spam' | 'other';

export type ChavrutaHome = {
  myId: string;
  myTimezone: string;
  suggestions: MatchSuggestion[];
  incoming: { request: RequestRow; fromName: string }[];
};

async function myId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data?.user) throw new Error('Please sign in first.');
  return data.user.id;
}

/** Everything the suggestions screen needs, in one load. Row security already
 *  hides banned learners and anyone in a block with me. */
export async function loadChavrutaHome(): Promise<ChavrutaHome> {
  const me = await myId();
  const [profiles, availability, blocks, requests] = await Promise.all([
    supabase.from('profiles').select(PROFILE_COLUMNS),
    supabase.from('availability').select('user_id, day, start_time, end_time'),
    supabase.from('blocks').select('blocker, blocked'),
    supabase.from('chavruta_requests').select('id, from_user, to_user, topic, message, status, created_at'),
  ]);
  for (const res of [profiles, availability, blocks, requests]) if (res.error) throw new Error(res.error.message);

  const learners = toLearnerProfiles(
    profiles.data as ProfileRow[],
    availability.data as AvailabilityRow[],
    blocks.data as BlockRow[],
  );
  const mine = learners.find((l) => l.id === me);
  if (!mine) throw new Error('Please finish your profile first.');

  const reqs = requests.data as RequestRow[];
  const names = new Map(learners.map((l) => [l.id, l.name]));
  return {
    myId: me,
    myTimezone: mine.timezone,
    suggestions: suggestMatches(mine, learners, { excludeIds: excludedIds(me, reqs) }),
    incoming: incomingPending(me, reqs).map((request) => ({
      request,
      fromName: names.get(request.from_user) ?? 'A learner',
    })),
  };
}

export async function sendRequest(toUser: string, topic: string | null, message?: string) {
  const me = await myId();
  const { error } = await supabase
    .from('chavruta_requests')
    .insert({ from_user: me, to_user: toUser, topic, message: message?.trim() || null });
  if (error) throw new Error(error.message);
}

export async function respondToRequest(requestId: string, answer: 'accepted' | 'passed') {
  const { error } = await supabase
    .from('chavruta_requests')
    .update({ status: answer, responded_at: new Date().toISOString() })
    .eq('id', requestId);
  if (error) throw new Error(error.message);
}

export async function blockLearner(userId: string) {
  const me = await myId();
  const { error } = await supabase.from('blocks').insert({ blocker: me, blocked: userId });
  if (error) throw new Error(error.message);
}

export async function reportLearner(userId: string, reason: ReportReason, details?: string) {
  const me = await myId();
  const { error } = await supabase
    .from('reports')
    .insert({ reporter: me, reported: userId, reason, details: details?.trim() || null });
  if (error) throw new Error(error.message);
}
