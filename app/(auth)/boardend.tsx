// app/onboarding/boardend.tsx
import React, { useState } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useProfileDraft } from '../../src/profile/draftStore.ts';
import { isValid, validateDraft } from '../../src/profile/profileForm.ts';
import { saveProfile } from '../../src/profile/profileService';

const COLORS = {
  cream: '#F7EBDD',
  text: '#1E1E1E',
  green: '#ADC2A5',
  white: '#FFFFFF',
  muted: '#6B7280',
};

export default function BoardEnd() {
  const router = useRouter();

  const draft = useProfileDraft((st) => st.draft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Save the whole profile, then enter the app.
  const goHome = async () => {
    const errors = validateDraft(draft);
    if (!isValid(errors)) {
      setError(Object.values(errors)[0] ?? 'Please go back and finish your profile.');
      return;
    }
    setSaving(true);
    setError(null);
    const result = await saveProfile(draft);
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    router.replace('/Home/HomeScreen');
  };

  return (
    <View style={s.container}>
      <Text style={s.title}>You're All Set!</Text>
      <Text style={s.subtitle}>
        Welcome to Chavruta. Start learning, connecting, and growing in Torah.
      </Text>

      {error ? <Text style={s.error}>{error}</Text> : null}
      <Pressable style={[s.primaryBtn, saving && { opacity: 0.6 }]} onPress={goHome} disabled={saving}>
        {saving ? <ActivityIndicator color={COLORS.white} /> : <Text style={s.primaryText}>Enter the App</Text>}
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  error: { color: '#B91C1C', fontSize: 14, textAlign: 'center', marginBottom: 12 },
  container: {
    flex: 1,
    backgroundColor: COLORS.cream,
    padding: 24,
    justifyContent: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: COLORS.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: COLORS.muted,
    textAlign: 'center',
    marginBottom: 24,
  },
  primaryBtn: {
    backgroundColor: COLORS.green,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 16,
  },
});
