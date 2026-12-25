// src/profile/profileService.ts
// Saves and loads a learner's profile and free hours in Supabase.
import { supabase } from '../../others/config/lib/supabase';
import { toAvailabilityRows, toProfileRow, type ProfileDraft } from './profileForm.ts';

export type SaveResult = { ok: true } | { ok: false; message: string };

export async function saveProfile(draft: ProfileDraft): Promise<SaveResult> {
  const { data: auth } = await supabase.auth.getUser();
  const user = auth?.user;
  if (!user) return { ok: false, message: 'Please sign in first, then try again.' };

  const { error: profileError } = await supabase.from('profiles').upsert(toProfileRow(draft, user.id));
  if (profileError) return { ok: false, message: friendly(profileError.message) };

  // Replace the learner's free hours with the new set.
  const { error: deleteError } = await supabase.from('availability').delete().eq('user_id', user.id);
  if (deleteError) return { ok: false, message: friendly(deleteError.message) };

  const rows = toAvailabilityRows(draft, user.id);
  if (rows.length) {
    const { error: insertError } = await supabase.from('availability').insert(rows);
    if (insertError) return { ok: false, message: friendly(insertError.message) };
  }
  return { ok: true };
}

function friendly(message: string): string {
  if (message.includes('18 and over')) return 'Stender is for learners aged 18 and over.';
  return 'We could not save your profile. Please check your connection and try again.';
}
