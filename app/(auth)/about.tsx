// app/(auth)/about.tsx
// Sign-up step 2: date of birth (18+), level, and who the learner is open to learning with.
import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useProfileDraft } from '../../src/profile/draftStore.ts';
import { buildBirthDate, validateDraft } from '../../src/profile/profileForm.ts';
import { Chip, ErrorText, PrimaryButton, k } from '../../src/components/onboarding/OnboardingKit';
import type { Level, MatchPreference } from '../../src/matching/matching.ts';

const LEVELS: { value: Level; label: string }[] = [
  { value: 'beginner', label: 'Just starting' },
  { value: 'intermediate', label: 'Some learning' },
  { value: 'advanced', label: 'Learn regularly' },
];

export default function About() {
  const router = useRouter();
  const { draft, update } = useProfileDraft();
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [error, setError] = useState<string | undefined>();

  const onContinue = () => {
    const birthDate = buildBirthDate(day, month, year);
    if (!birthDate) {
      setError('Please enter a real date of birth.');
      return;
    }
    const errors = validateDraft({ ...draft, birthDate }, new Date(), ['birthDate']);
    if (errors.birthDate) {
      setError(errors.birthDate);
      return;
    }
    update({ birthDate });
    router.push('/(auth)/interests');
  };

  const pref = (value: MatchPreference) => update({ matchPreference: value });

  return (
    <View style={k.container}>
      <ScrollView contentContainerStyle={k.content}>
        <Text style={k.title}>A little about you</Text>

        <Text style={k.label}>Date of birth</Text>
        <Text style={k.hint}>Stender is for learners aged 18 and over.</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput style={[k.input, { flex: 1 }]} placeholder="Day" keyboardType="number-pad" maxLength={2} value={day} onChangeText={setDay} />
          <TextInput style={[k.input, { flex: 1 }]} placeholder="Month" keyboardType="number-pad" maxLength={2} value={month} onChangeText={setMonth} />
          <TextInput style={[k.input, { flex: 1.4 }]} placeholder="Year" keyboardType="number-pad" maxLength={4} value={year} onChangeText={setYear} />
        </View>
        <ErrorText message={error} />

        <Text style={k.label}>How much have you learned?</Text>
        <View style={k.row}>
          {LEVELS.map((l) => (
            <Chip key={l.value} label={l.label} active={draft.level === l.value} onPress={() => update({ level: l.value })} />
          ))}
        </View>

        <Text style={k.label}>Who would you like to learn with?</Text>
        <Text style={k.hint}>
          You will only be matched with someone of the other gender if you both choose "Anyone". You can change this later.
        </Text>
        <View style={k.row}>
          <Chip label={draft.gender === 'female' ? 'Women only' : 'Men only'} active={draft.matchPreference === 'same'} onPress={() => pref('same')} />
          <Chip label="Anyone" active={draft.matchPreference === 'any'} onPress={() => pref('any')} />
        </View>
      </ScrollView>
      <PrimaryButton title="Continue" onPress={onContinue} disabled={!day || !month || !year} />
    </View>
  );
}
