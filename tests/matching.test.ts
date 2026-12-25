// Run with: npm run test:matching
// Uses Node's built-in test runner, so no extra packages are needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  type LearnerProfile,
  ageOn,
  mergeWindows,
  parseTime,
  scorePair,
  sharedWindows,
  suggestMatches,
  toUtcWindows,
  utcOffsetMinutes,
  windowToLocal,
  WEEK_MINUTES,
} from '../src/matching/matching.ts';

const WINTER = new Date('2026-01-15T12:00:00Z');
const SUMMER = new Date('2026-07-15T12:00:00Z');

function learner(over: Partial<LearnerProfile> & { id: string }): LearnerProfile {
  return {
    name: over.id,
    gender: 'male',
    birthDate: '1995-06-01',
    level: 'intermediate',
    languages: ['English'],
    topics: ['Gemara'],
    timezone: 'Asia/Jerusalem',
    availability: [{ day: 1, start: '20:00', end: '22:00' }],
    ...over,
  };
}

test('parseTime reads HH:MM and rejects bad input', () => {
  assert.equal(parseTime('00:00'), 0);
  assert.equal(parseTime('9:30'), 570);
  assert.equal(parseTime('24:00'), 1440);
  assert.throws(() => parseTime('25:00'));
  assert.throws(() => parseTime('12:60'));
  assert.throws(() => parseTime('noon'));
});

test('utcOffsetMinutes follows summer time', () => {
  assert.equal(utcOffsetMinutes('Asia/Jerusalem', WINTER), 120);
  assert.equal(utcOffsetMinutes('Asia/Jerusalem', SUMMER), 180);
  assert.equal(utcOffsetMinutes('America/New_York', WINTER), -300);
  assert.equal(utcOffsetMinutes('America/New_York', SUMMER), -240);
  assert.equal(utcOffsetMinutes('UTC', WINTER), 0);
});

test('mergeWindows joins touching and overlapping windows', () => {
  assert.deepEqual(
    mergeWindows([
      { start: 50, end: 60 },
      { start: 0, end: 10 },
      { start: 10, end: 20 },
      { start: 55, end: 70 },
    ]),
    [
      { start: 0, end: 20 },
      { start: 50, end: 70 },
    ],
  );
});

test('toUtcWindows converts local hours to UTC', () => {
  // Monday 20:00-22:00 in Jerusalem winter (UTC+2) = Monday 18:00-20:00 UTC
  const w = toUtcWindows(learner({ id: 'a' }), WINTER);
  assert.deepEqual(w, [{ start: 1440 + 18 * 60, end: 1440 + 20 * 60 }]);
});

test('a slot past midnight wraps into the next day', () => {
  const w = toUtcWindows(
    learner({ id: 'a', timezone: 'UTC', availability: [{ day: 2, start: '23:00', end: '01:00' }] }),
    WINTER,
  );
  assert.deepEqual(w, [{ start: 2 * 1440 + 23 * 60, end: 3 * 1440 + 60 }]);
});

test('Sunday early morning in Jerusalem wraps to the end of the UTC week', () => {
  // Sunday 01:00-03:00 Jerusalem winter = Saturday 23:00 - Sunday 01:00 UTC
  const w = toUtcWindows(
    learner({ id: 'a', availability: [{ day: 0, start: '01:00', end: '03:00' }] }),
    WINTER,
  );
  assert.deepEqual(w, [
    { start: 0, end: 60 },
    { start: WEEK_MINUTES - 60, end: WEEK_MINUTES },
  ]);
});

test('sharedWindows finds the overlap', () => {
  assert.deepEqual(
    sharedWindows(
      [
        { start: 0, end: 100 },
        { start: 200, end: 300 },
      ],
      [{ start: 50, end: 250 }],
    ),
    [
      { start: 50, end: 100 },
      { start: 200, end: 250 },
    ],
  );
});

test('Jerusalem evening meets New York lunchtime across time zones', () => {
  const yerushalayim = learner({ id: 'j', availability: [{ day: 1, start: '19:00', end: '21:00' }] });
  const newYork = learner({
    id: 'ny',
    timezone: 'America/New_York',
    availability: [{ day: 1, start: '12:00', end: '14:00' }],
  });
  // Winter: Jerusalem 19-21 = 17-19 UTC; New York 12-14 = 17-19 UTC. Full 2 hours.
  const s = scorePair(yerushalayim, newYork, { referenceDate: WINTER });
  assert.ok(s);
  assert.equal(s.sharedMinutesPerWeek, 120);
  // Booking options shown back in each learner's own time
  assert.deepEqual(windowToLocal(s.sharedWindows[0], 'America/New_York', WINTER), {
    day: 1,
    start: '12:00',
    end: '14:00',
  });
  assert.deepEqual(windowToLocal(s.sharedWindows[0], 'Asia/Jerusalem', WINTER), {
    day: 1,
    start: '19:00',
    end: '21:00',
  });
});

test('by default, women are matched only with women and men only with men', () => {
  const me = learner({ id: 'me', gender: 'female' });
  const results = suggestMatches(me, [
    learner({ id: 'man', gender: 'male', matchPreference: 'any' }),
    learner({ id: 'woman', gender: 'female' }),
  ], { referenceDate: WINTER });
  assert.deepEqual(results.map((r) => r.candidate.id), ['woman']);
});

test('a man and a woman are matched only when both are open to it', () => {
  const me = learner({ id: 'me', gender: 'female', matchPreference: 'any' });
  const results = suggestMatches(me, [
    learner({ id: 'open-man', gender: 'male', matchPreference: 'any' }),
    learner({ id: 'same-only-man', gender: 'male', matchPreference: 'same' }),
    learner({ id: 'default-man', gender: 'male' }),
    learner({ id: 'woman', gender: 'female' }),
  ], { referenceDate: WINTER });
  assert.deepEqual(results.map((r) => r.candidate.id).sort(), ['open-man', 'woman']);
});

test('ageOn counts whole years and the birthday itself', () => {
  assert.equal(ageOn('2008-01-15', WINTER), 18); // 18th birthday is the reference day
  assert.equal(ageOn('2008-01-16', WINTER), 17);
  assert.throws(() => ageOn('15/01/2008', WINTER));
});

test('anyone under 18 is never suggested, and an under-18 searcher gets nothing', () => {
  const adult = learner({ id: 'adult' });
  const minor = learner({ id: 'minor', birthDate: '2009-03-01' });
  assert.deepEqual(suggestMatches(adult, [minor], { referenceDate: WINTER }), []);
  assert.deepEqual(suggestMatches(minor, [adult], { referenceDate: WINTER }), []);
});

test('a block works both ways', () => {
  const me = learner({ id: 'me', blockedIds: ['i-blocked'] });
  const results = suggestMatches(me, [
    learner({ id: 'i-blocked' }),
    learner({ id: 'blocked-me', blockedIds: ['me'] }),
    learner({ id: 'ok' }),
  ], { referenceDate: WINTER });
  assert.deepEqual(results.map((r) => r.candidate.id), ['ok']);
});

test('hard rules: no shared language, too little time, self and excluded are left out', () => {
  const me = learner({ id: 'me' });
  const results = suggestMatches(
    me,
    [
      me,
      learner({ id: 'hebrew-only', languages: ['Hebrew'] }),
      learner({ id: 'only-20-min', availability: [{ day: 1, start: '21:40', end: '23:00' }] }),
      learner({ id: 'passed' }),
      learner({ id: 'ok' }),
    ],
    { referenceDate: WINTER, excludeIds: ['passed'] },
  );
  assert.deepEqual(results.map((r) => r.candidate.id), ['ok']);
});

test('language and topic matching ignore case and spaces', () => {
  const s = scorePair(
    learner({ id: 'a', languages: ['English '], topics: ['Choshen Mishpat'] }),
    learner({ id: 'b', languages: ['english'], topics: ['choshen mishpat'] }),
    { referenceDate: WINTER },
  );
  assert.ok(s);
  assert.deepEqual(s.sharedTopics, ['Choshen Mishpat']);
});

test('ranking prefers shared topics, more shared time and a close level', () => {
  const me = learner({
    id: 'me',
    level: 'advanced',
    topics: ['Gemara', 'Halacha'],
    availability: [{ day: 1, start: '18:00', end: '22:00' }],
  });
  const best = learner({
    id: 'best',
    level: 'advanced',
    topics: ['Gemara', 'Halacha'],
    availability: [{ day: 1, start: '18:00', end: '22:00' }],
  });
  const lessTime = learner({
    id: 'less-time',
    level: 'advanced',
    topics: ['Gemara', 'Halacha'],
    availability: [{ day: 1, start: '21:00', end: '22:00' }],
  });
  const beginner = learner({
    id: 'beginner',
    level: 'beginner',
    topics: ['Gemara', 'Halacha'],
    availability: [{ day: 1, start: '18:00', end: '22:00' }],
  });
  const noTopics = learner({
    id: 'no-topics',
    level: 'advanced',
    topics: ['Tanach'],
    availability: [{ day: 1, start: '18:00', end: '22:00' }],
  });
  const results = suggestMatches(me, [noTopics, beginner, lessTime, best], { referenceDate: WINTER });
  assert.deepEqual(results.map((r) => r.candidate.id), ['best', 'less-time', 'beginner', 'no-topics']);
  assert.equal(results[0].score, 100);
  assert.equal(results[3].score, 60); // time 30 + level 30, no topics
});

test('limit caps the number of suggestions', () => {
  const me = learner({ id: 'me' });
  const many = Array.from({ length: 12 }, (_, i) => learner({ id: `u${String(i).padStart(2, '0')}` }));
  assert.equal(suggestMatches(me, many, { referenceDate: WINTER }).length, 5);
  assert.equal(suggestMatches(me, many, { referenceDate: WINTER, limit: 3 }).length, 3);
});

test('reasons explain the match in plain words', () => {
  const s = scorePair(learner({ id: 'a' }), learner({ id: 'b' }), { referenceDate: WINTER });
  assert.ok(s);
  assert.deepEqual(s.reasons, [
    'Both want to learn Gemara',
    '2 free hours in common each week',
    'Same level',
    'Can learn in English',
  ]);
});
