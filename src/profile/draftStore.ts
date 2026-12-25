// src/profile/draftStore.ts
// Holds the sign-up answers across the onboarding screens until they are
// saved together on the last screen (the database needs them all at once).
import { create } from 'zustand';
import * as Localization from 'expo-localization';
import { emptyDraft, type ProfileDraft } from './profileForm.ts';

const deviceTimezone = () => Localization.getCalendars()[0]?.timeZone ?? 'UTC';

type DraftState = {
  draft: ProfileDraft;
  update: (patch: Partial<ProfileDraft>) => void;
  reset: () => void;
};

export const useProfileDraft = create<DraftState>((set) => ({
  draft: emptyDraft(deviceTimezone()),
  update: (patch) => set((s) => ({ draft: { ...s.draft, ...patch } })),
  reset: () => set({ draft: emptyDraft(deviceTimezone()) }),
}));
