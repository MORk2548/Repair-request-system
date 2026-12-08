import { z } from 'zod';

// ids and cursors from a URL reach Postgres, which rejects a malformed one with an error instead of finding nothing

const INT_MAX = 2147483647;
// guid, not uuid: the seed users' 5eed0000-… ids have no RFC version digit
const guid = z.guid();
// the form Postgres gives created_at in; Date.parse would also take '1', which Postgres refuses
const timestamp = z.iso.datetime({ offset: true });

export function parseRowId(raw: string | undefined): number | null {
  if (!raw || !/^[1-9]\d{0,9}$/.test(raw)) return null;
  const id = Number(raw);
  return id <= INT_MAX ? id : null;
}

export type TicketCursor = { createdAt: string; id: string };

export const encodeTicketCursor = (c: TicketCursor) => btoa(JSON.stringify(c)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function decodeTicketCursor(raw: string): TicketCursor | null {
  let c: unknown;
  try {
    c = JSON.parse(atob(raw.replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return null;
  }
  if (typeof c !== 'object' || c === null || !('createdAt' in c) || !('id' in c)) return null;
  const createdAt = timestamp.safeParse(c.createdAt);
  const id = guid.safeParse(c.id);
  return createdAt.success && id.success ? { createdAt: createdAt.data, id: id.data } : null;
}
