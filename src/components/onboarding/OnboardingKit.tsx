// src/components/onboarding/OnboardingKit.tsx
// Small shared pieces for the sign-up screens, in the app's cream and green style.
import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

export const COLORS = {
  cream: '#F7EBDD',
  text: '#1E1E1E',
  muted: '#6B7280',
  line: '#E5E7EB',
  green: '#ADC2A5',
  white: '#FFFFFF',
  danger: '#B91C1C',
};

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={[k.chip, active ? k.chipActive : k.chipInactive]}
    >
      <Text style={[k.chipText, active && { color: COLORS.white }]}>{label}</Text>
    </Pressable>
  );
}

export function PrimaryButton({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={[k.primary, disabled && { opacity: 0.5 }]}
    >
      <Text style={k.primaryText}>{title}</Text>
    </Pressable>
  );
}

export const ErrorText = ({ message }: { message?: string }) =>
  message ? <Text style={k.error}>{message}</Text> : null;

export const k = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.cream },
  content: { padding: 24, paddingTop: 64, gap: 8 },
  title: { fontSize: 24, fontWeight: '700', color: COLORS.text, marginBottom: 8 },
  label: { fontSize: 15, fontWeight: '600', color: COLORS.text, marginTop: 16, marginBottom: 6 },
  hint: { fontSize: 13, color: COLORS.muted, marginBottom: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.line,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: COLORS.text,
  },
  chip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: 1 },
  chipActive: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipInactive: { backgroundColor: COLORS.white, borderColor: COLORS.line },
  chipText: { fontSize: 14, color: COLORS.text, fontWeight: '600' },
  primary: { backgroundColor: COLORS.green, borderRadius: 14, paddingVertical: 16, alignItems: 'center', margin: 24 },
  primaryText: { color: COLORS.white, fontWeight: '700', fontSize: 16 },
  error: { color: COLORS.danger, fontSize: 13, marginTop: 4 },
});
