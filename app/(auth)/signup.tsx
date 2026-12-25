// app/(auth)/signup.tsx
import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Image,
  Pressable,
  Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useProfileDraft } from '../../src/profile/draftStore.ts';
import { supabase } from 'others/config/lib/supabase';

const COLORS = {
  cream: '#F7EBDD',
  text: '#1E1E1E',
  muted: '#6B7280',
  line: '#E5E7EB',
  green: '#ADC2A5',
  white: '#FFFFFF',
};

export default function Signup() {
  const router = useRouter();
  const update = useProfileDraft((st) => st.update);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | null>(null);
  const [langs, setLangs] = useState<string[]>(['English']); // preselect English
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);

  // Someone who signed in with Google, or signed in without a profile yet,
  // skips the email and password fields.
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setSignedIn(!!data?.user));
  }, []);

  const canContinue = useMemo(
    () =>
      !!name.trim() && !!gender && langs.length > 0 && !busy &&
      (signedIn || (/^\S+@\S+\.\S+$/.test(email.trim()) && password.length >= 8)),
    [name, gender, langs, busy, signedIn, email, password]
  );

  const pickPhoto = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow photo access to add a picture.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.9,
    });
    if (!res.canceled) setPhotoUri(res.assets[0].uri);
  };

  const toggleLang = (code: string) => {
    setLangs((prev) =>
      prev.includes(code) ? prev.filter((l) => l !== code) : [...prev, code]
    );
  };

  // Keep the answers in the sign-up draft; everything is saved together on
  // the last sign-up screen, once date of birth and free hours are known.
  const onContinue = async () => {
    if (!signedIn) {
      setBusy(true);
      const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
      setBusy(false);
      if (error) {
        Alert.alert('Could not create your account', error.message);
        return;
      }
      if (!data.session) {
        // The Supabase project asks new users to confirm their email first.
        Alert.alert(
          'Check your email',
          'We sent you a link to confirm your account. Confirm it, then sign in to finish your profile.',
        );
        router.replace('/(auth)/login');
        return;
      }
      setSignedIn(true);
    }
    update({ name: name.trim(), gender, languages: langs });
    router.push('/(auth)/about'); // next step in the flow
  };

  return (
    <View style={s.container}>
      <Text style={s.title}>Set up your profile</Text>

      <Pressable style={s.avatar} onPress={pickPhoto}>
        {photoUri ? (
          <Image source={{ uri: photoUri }} style={s.avatarImg} />
        ) : (
          <Text style={s.avatarText}>Add Photo</Text>
        )}
      </Pressable>

      <TextInput
        style={s.input}
        placeholder="Your name"
        placeholderTextColor="#9BA3AF"
        value={name}
        onChangeText={setName}
      />

      {!signedIn && (
        <>
          <TextInput
            style={[s.input, { marginTop: 12 }]}
            placeholder="Email address"
            placeholderTextColor="#9BA3AF"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
          <TextInput
            style={[s.input, { marginTop: 12 }]}
            placeholder="Password (8 or more characters)"
            placeholderTextColor="#9BA3AF"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />
        </>
      )}

      <Text style={s.sectionLabel}>Select your gender</Text>
      <View style={s.row}>
        <Chip
          label="Male"
          active={gender === 'male'}
          onPress={() => setGender('male')}
        />
        <Chip
          label="Female"
          active={gender === 'female'}
          onPress={() => setGender('female')}
        />
      </View>

      <Text style={[s.sectionLabel, { marginTop: 16 }]}>Choose your language</Text>
      <View style={s.wrap}>
        {['English', 'עברית', 'Español', 'Français'].map((l) => (
          <Chip
            key={l}
            label={l}
            active={langs.includes(l)}
            onPress={() => toggleLang(l)}
            pill
          />
        ))}
      </View>

      <Pressable
        style={[s.primaryBtn, !canContinue && s.disabled]}
        onPress={onContinue}
        disabled={!canContinue}
      >
        <Text style={s.primaryText}>{busy ? 'Please wait…' : 'Continue'}</Text>
      </Pressable>
    </View>
  );
}

/** --- Small Chip component (inline to keep this file self-contained) --- */
function Chip({
  label,
  active,
  onPress,
  pill,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  pill?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        cs.base,
        pill ? cs.pill : cs.rounded,
        active ? cs.active : cs.inactive,
      ]}
    >
      <Text style={[cs.text, active ? cs.textActive : cs.textInactive]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** --- Styles --- */
const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.cream,
    padding: 24,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.text,
    textAlign: 'center',
    marginBottom: 16,
    marginTop: 4,
  },
  avatar: {
    alignSelf: 'center',
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#EFEFEF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    color: '#9BA3AF',
    fontWeight: '600',
  },
  input: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    fontSize: 16,
    color: '#111827',
    marginBottom: 16,
  },
  sectionLabel: {
    color: COLORS.text,
    fontWeight: '700',
    marginBottom: 8,
  },
  row: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  primaryBtn: {
    backgroundColor: COLORS.green,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 24,
  },
  primaryText: { color: 'white', fontWeight: '700', fontSize: 16 },
  disabled: { opacity: 0.6 },
});

const cs = StyleSheet.create({
  base: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rounded: { borderRadius: 14 },
  pill: { borderRadius: 999 },
  active: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  inactive: { backgroundColor: COLORS.white, borderColor: COLORS.green },
  text: { fontWeight: '700' },
  textActive: { color: 'white' },
  textInactive: { color: COLORS.text },
});
