import { test } from 'node:test';
import assert from 'node:assert/strict';
import { excludedIds, incomingPending, type RequestRow } from '../src/matching/requests.ts';

const r = (id: string, from: string, to: string, status: RequestRow['status'], at = '2026-12-25T10:00:00Z'): RequestRow =>
  ({ id, from_user: from, to_user: to, topic: null, message: null, status, created_at: at });

test('excludedIds leaves out pending, accepted and passed pairs both ways, but not cancelled', () => {
  const ids = excludedIds('me', [
    r('1', 'me', 'a', 'pending'),
    r('2', 'b', 'me', 'accepted'),
    r('3', 'c', 'me', 'passed'),
    r('4', 'me', 'd', 'cancelled'),
    r('5', 'x', 'y', 'pending'),
  ]);
  assert.deepEqual(ids.sort(), ['a', 'b', 'c']);
});

test('incomingPending lists only requests waiting for me, oldest first', () => {
  const list = incomingPending('me', [
    r('new', 'a', 'me', 'pending', '2026-12-25T12:00:00Z'),
    r('old', 'b', 'me', 'pending', '2026-12-24T12:00:00Z'),
    r('mine', 'me', 'c', 'pending'),
    r('done', 'd', 'me', 'accepted'),
  ]);
  assert.deepEqual(list.map((x) => x.id), ['old', 'new']);
});
