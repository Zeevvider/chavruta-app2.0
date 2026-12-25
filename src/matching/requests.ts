// src/matching/requests.ts
// Rules for chavruta requests, kept pure so they can be tested.

export type RequestStatus = 'pending' | 'accepted' | 'passed' | 'cancelled';
export type RequestRow = {
  id: string;
  from_user: string;
  to_user: string;
  topic: string | null;
  message: string | null;
  status: RequestStatus;
  created_at: string;
};

/** People not to suggest again: anyone with a pending or accepted request
 *  with me either way, and anyone who passed on me or whom I passed on.
 *  A cancelled request does not count, so the sender can try again later. */
export function excludedIds(myId: string, requests: RequestRow[]): string[] {
  const out = new Set<string>();
  for (const r of requests) {
    if (r.status === 'cancelled') continue;
    if (r.from_user === myId) out.add(r.to_user);
    else if (r.to_user === myId) out.add(r.from_user);
  }
  return [...out];
}

/** Requests waiting for my answer, oldest first. */
export function incomingPending(myId: string, requests: RequestRow[]): RequestRow[] {
  return requests
    .filter((r) => r.to_user === myId && r.status === 'pending')
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}
