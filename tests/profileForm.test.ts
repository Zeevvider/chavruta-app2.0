import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBirthDate,
  emptyDraft,
  isValid,
  toAvailabilityRows,
  toProfileRow,
  validateDraft,
  type ProfileDraft,
} from '../src/profile/profileForm.ts';

const TODAY = new Date('2026-12-25T12:00:00Z');

const full = (over: Partial<ProfileDraft> = {}): ProfileDraft => ({
  ...emptyDraft('Asia/Jerusalem'),
  name: '  Dovid  ',
  gender: 'male',
  birthDate: '1998-04-10',
  topics: ['Gemara'],
  availability: [{ day: 1, start: '20:00', end: '21:30' }],
  ...over,
});

test('buildBirthDate accepts real dates and rejects impossible ones', () => {
  assert.equal(buildBirthDate('5', '3', '1999'), '1999-03-05');
  assert.equal(buildBirthDate('29', '2', '2000'), '2000-02-29');
  assert.equal(buildBirthDate('29', '2', '2001'), null);
  assert.equal(buildBirthDate('31', '4', '1999'), null);
  assert.equal(buildBirthDate('', '3', '1999'), null);
  assert.equal(buildBirthDate('1', '13', '1999'), null);
  assert.equal(buildBirthDate('1', '1', '1850'), null);
});

test('a complete adult profile is valid', () => {
  assert.deepEqual(validateDraft(full(), TODAY), {});
});

test('under 18 is refused with a plain message', () => {
  const e = validateDraft(full({ birthDate: '2008-12-26' }), TODAY);
  assert.equal(e.birthDate, 'Stender is for learners aged 18 and over.');
  assert.ok(isValid(validateDraft(full({ birthDate: '2008-12-25' }), TODAY)), '18th birthday today is fine');
});

test('missing answers each get their own message', () => {
  const e = validateDraft(emptyDraft(), TODAY);
  assert.deepEqual(Object.keys(e).sort(), ['availability', 'birthDate', 'gender', 'name', 'topics']);
});

test('future birth dates and zero-length free times are caught', () => {
  assert.equal(validateDraft(full({ birthDate: '2030-01-01' }), TODAY).birthDate, 'That date is in the future.');
  assert.ok(validateDraft(full({ availability: [{ day: 2, start: '10:00', end: '10:00' }] }), TODAY).availability);
});

test('each screen can check only its own fields', () => {
  const e = validateDraft(emptyDraft(), TODAY, ['name', 'gender']);
  assert.deepEqual(Object.keys(e).sort(), ['gender', 'name']);
});

test('rows for Supabase match the table columns', () => {
  const d = full({ matchPreference: 'any' });
  assert.deepEqual(toProfileRow(d, 'u1'), {
    id: 'u1',
    name: 'Dovid',
    gender: 'male',
    birth_date: '1998-04-10',
    match_preference: 'any',
    level: 'beginner',
    languages: ['English'],
    topics: ['Gemara'],
    timezone: 'Asia/Jerusalem',
  });
  assert.deepEqual(toAvailabilityRows(d, 'u1'), [{ user_id: 'u1', day: 1, start_time: '20:00', end_time: '21:30' }]);
});
