// app/chavruta/suggestions.tsx
// Suggested chavrutas from the matching engine, requests waiting for an answer,
// and the safeguarding actions (block, report) on every suggestion.
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import {
  blockLearner,
  loadChavrutaHome,
  reportLearner,
  respondToRequest,
  sendRequest,
  type ChavrutaHome,
  type ReportReason,
} from '../../src/matching/matchService';
import { windowToLocal, type MatchSuggestion } from '../../src/matching/matching.ts';
import { Chip, COLORS, ErrorText, k } from '../../src/components/onboarding/OnboardingKit';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Shabbat'];
const LEVEL_LABEL = { beginner: 'Just starting', intermediate: 'Some learning', advanced: 'Learns regularly' };
const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'inappropriate', label: 'Inappropriate' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'underage', label: 'Under 18' },
  { value: 'fake_profile', label: 'Fake profile' },
  { value: 'spam', label: 'Spam' },
  { value: 'other', label: 'Something else' },
];

export default function Suggestions() {
  const [home, setHome] = useState<ChavrutaHome | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [refreshing, setRefreshing] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(undefined);
      setHome(await loadChavrutaHome());
    } catch (e: any) {
      setError(e.message ?? 'Could not load your suggestions.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (fn: () => Promise<void>, done: string) => {
    try {
      await fn();
      Alert.alert(done);
      await load();
    } catch (e: any) {
      Alert.alert('Something went wrong', e.message);
    }
  };

  const confirmBlock = (s: MatchSuggestion) =>
    Alert.alert(`Block ${s.candidate.name}?`, 'You will not see each other or get requests from each other.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: () => act(() => blockLearner(s.candidate.id), 'Blocked') },
    ]);

  if (!home && !error) {
    return (
      <View style={[k.container, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <ScrollView
      style={k.container}
      contentContainerStyle={k.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />
      }
    >
      <ErrorText message={error} />

      {!!home?.incoming.length && (
        <>
          <Text style={k.title}>Waiting for your answer</Text>
          {home.incoming.map(({ request, fromName }) => (
            <View key={request.id} style={card}>
              <Text style={name}>{fromName}</Text>
              {request.topic ? <Text style={k.hint}>Wants to learn {request.topic}</Text> : null}
              {request.message ? <Text style={{ color: COLORS.text }}>"{request.message}"</Text> : null}
              <View style={[k.row, { marginTop: 8 }]}>
                <Chip label="Accept" active onPress={() => act(() => respondToRequest(request.id, 'accepted'), `You and ${fromName} are chavrutas`)} />
                <Chip label="Pass" onPress={() => act(() => respondToRequest(request.id, 'passed'), 'Passed')} />
              </View>
            </View>
          ))}
        </>
      )}

      <Text style={k.title}>Suggested chavrutas</Text>
      {home && home.suggestions.length === 0 && (
        <Text style={k.hint}>No matches yet. Adding more free times or topics to your profile helps.</Text>
      )}
      {home?.suggestions.map((s) => {
        const first = s.sharedWindows[0] && windowToLocal(s.sharedWindows[0], home.myTimezone);
        return (
          <View key={s.candidate.id} style={card}>
            <Text style={name}>{s.candidate.name}</Text>
            <Text style={k.hint}>{LEVEL_LABEL[s.candidate.level]}</Text>
            {s.reasons.map((r) => (
              <Text key={r} style={{ color: COLORS.text, fontSize: 14 }}>• {r}</Text>
            ))}
            {first ? <Text style={k.hint}>First free time together: {DAYS[first.day]} {first.start} to {first.end}</Text> : null}
            <View style={[k.row, { marginTop: 8 }]}>
              <Chip
                label="Send request"
                active
                onPress={() => act(() => sendRequest(s.candidate.id, s.sharedTopics[0] ?? null), `Request sent to ${s.candidate.name}`)}
              />
              <Chip label="Report" onPress={() => setReporting(reporting === s.candidate.id ? null : s.candidate.id)} />
              <Chip label="Block" onPress={() => confirmBlock(s)} />
            </View>
            {reporting === s.candidate.id && (
              <View style={{ marginTop: 8 }}>
                <Text style={k.hint}>Why are you reporting {s.candidate.name}? Our team reviews every report.</Text>
                <View style={k.row}>
                  {REASONS.map((r) => (
                    <Chip
                      key={r.value}
                      label={r.label}
                      onPress={() => {
                        setReporting(null);
                        act(() => reportLearner(s.candidate.id, r.value), 'Thank you, we will look into it');
                      }}
                    />
                  ))}
                </View>
              </View>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

const card = {
  backgroundColor: COLORS.white,
  borderRadius: 16,
  padding: 16,
  marginBottom: 12,
  borderWidth: 1,
  borderColor: COLORS.line,
  gap: 4,
} as const;
const name = { fontSize: 18, fontWeight: '700', color: COLORS.text } as const;
