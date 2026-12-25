// app/(auth)/hours.tsx
// Sign-up step 4: the times each week the learner is free, in their own time zone.
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useProfileDraft } from '../../src/profile/draftStore.ts';
import { validateDraft } from '../../src/profile/profileForm.ts';
import { Chip, ErrorText, PrimaryButton, k } from '../../src/components/onboarding/OnboardingKit';
import type { WeeklySlot } from '../../src/matching/matching.ts';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const TIMES = [
  { label: 'Early morning', start: '06:00', end: '08:00' },
  { label: 'Morning', start: '08:00', end: '12:00' },
  { label: 'Afternoon', start: '12:00', end: '17:00' },
  { label: 'Evening', start: '19:00', end: '22:00' },
  { label: 'Late night', start: '22:00', end: '24:00' },
];

const key = (day: number, start: string) => `${day}-${start}`;

export default function Hours() {
  const router = useRouter();
  const { draft, update } = useProfileDraft();
  const [error, setError] = useState<string | undefined>();
  const chosen = new Set(draft.availability.map((s) => key(s.day, s.start)));

  const toggle = (day: number, t: (typeof TIMES)[number]) => {
    const k2 = key(day, t.start);
    const next: WeeklySlot[] = chosen.has(k2)
      ? draft.availability.filter((s) => key(s.day, s.start) !== k2)
      : [...draft.availability, { day: day as WeeklySlot['day'], start: t.start, end: t.end }];
    update({ availability: next });
  };

  const onContinue = () => {
    const errors = validateDraft(draft, new Date(), ['availability']);
    if (errors.availability) return setError(errors.availability);
    router.push('/(auth)/boardend');
  };

  return (
    <View style={k.container}>
      <ScrollView contentContainerStyle={k.content}>
        <Text style={k.title}>When are you free to learn?</Text>
        <Text style={k.hint}>Pick every time that usually works. Times are in your time zone ({draft.timezone}).</Text>
        {DAYS.map((d, day) => (
          <View key={d} style={{ marginTop: 12 }}>
            <Text style={k.label}>{d}</Text>
            <View style={k.row}>
              {TIMES.map((t) => (
                <Chip key={t.start} label={t.label} active={chosen.has(key(day, t.start))} onPress={() => toggle(day, t)} />
              ))}
            </View>
          </View>
        ))}
        <ErrorText message={error} />
      </ScrollView>
      <PrimaryButton title="Continue" onPress={onContinue} disabled={draft.availability.length === 0} />
    </View>
  );
}
