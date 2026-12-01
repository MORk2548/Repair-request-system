import { beforeEach, expect, test, vi } from 'vitest';
import { handle, isPushServiceEndpoint, processEvent, type Contact, type Deps } from './process.ts';

const TICKET = '10000000-0000-4000-8000-000000000001';
const REPORTER = '00000000-0000-4000-8000-00000000000a';
const TECH = '00000000-0000-4000-8000-00000000000c';
const ADMIN = '00000000-0000-4000-8000-00000000000e';
const SECRET = 'webhook-secret';

const contacts: Record<string, Contact> = {
  [REPORTER]: { pushToken: 'tok-r', email: 'r@x.test', webPush: [] },
  [TECH]: { pushToken: 'tok-t', email: 't@x.test', webPush: [] },
  [ADMIN]: { pushToken: null, email: 'a@x.test', webPush: [] },
};

type Fn = 'loadTicket' | 'listStaffIds' | 'getContact' | 'sendPush' | 'sendEmail' | 'sendWebPush' | 'saveInbox';
let deps: { [K in Fn]: ReturnType<typeof vi.fn<Deps[K]>> } & Pick<Deps, 'webBaseUrl' | 'emailEnabled'>;

beforeEach(() => {
  deps = {
    loadTicket: vi.fn(async (id) => ({ id, ticketNo: 'RQ-2611-0001', title: '<b>จอดับ</b> & "x"' })),
    listStaffIds: vi.fn(async () => ({ adminIds: [ADMIN], technicianIds: [TECH] })),
    getContact: vi.fn(async (userId) => contacts[userId] ?? null),
    sendPush: vi.fn(async () => {}),
    sendEmail: vi.fn(async () => {}),
    sendWebPush: vi.fn(async () => {}),
    saveInbox: vi.fn(async () => {}),
    webBaseUrl: 'https://web.test/',
    emailEnabled: true,
  };
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const event = (over: Partial<Parameters<typeof processEvent>[0]> = {}) =>
  ({ id: '1', ticketId: TICKET, actorId: ADMIN, kind: 'assigned', reporterId: REPORTER, assigneeId: TECH, ...over }) as const;

type Triple = [number, number, number];
// nobody in contacts has a browser subscription, so by default every recipient counts as skipped for web
const counts = (push: Triple, email: Triple, inbox: Triple = [0, 0, 0], web: Triple = [0, 0, push[0] + push[1] + push[2]]) => ({
  push: { sent: push[0], failed: push[1], skipped: push[2] },
  email: { sent: email[0], failed: email[1], skipped: email[2] },
  web: { sent: web[0], failed: web[1], skipped: web[2] },
  inbox: { sent: inbox[0], failed: inbox[1], skipped: inbox[2] },
});

test('processEvent pushes to every recipient that has a token and skips those without', async () => {
  const r = await processEvent(event({ kind: 'done', actorId: TECH }), deps);
  expect(deps.sendPush.mock.calls.map((c) => c[0])).toEqual(['tok-r']);
  expect(r.push).toEqual({ sent: 1, failed: 0, skipped: 1 });
});

test('a push failure for one recipient does not stop the others', async () => {
  deps.sendPush.mockImplementation(async (token) => {
    if (token === 'tok-t') throw new Error('expo down');
  });
  expect((await processEvent(event(), deps)).push).toEqual({ sent: 1, failed: 1, skipped: 0 });
  expect(deps.sendPush).toHaveBeenCalledTimes(2);
  expect(console.error).toHaveBeenCalled();
});

test('a recipient whose profile is missing or inactive gets neither channel', async () => {
  expect(await processEvent(event({ reporterId: 'gone' }), deps)).toEqual(counts([1, 0, 1], [1, 0, 1], [2, 0, 0]));
  expect(deps.sendEmail.mock.calls.map((c) => c[0])).toEqual(['t@x.test']);
});

test('recipients come from the people on the event, not from whoever holds the ticket by the time it is processed', async () => {
  await processEvent(event({ actorId: TECH, assigneeId: TECH }), deps);
  expect(deps.sendPush.mock.calls.map((c) => c[0])).toEqual(['tok-r']);
  expect(deps.getContact).not.toHaveBeenCalledWith(ADMIN);
});

test('a missing ticket sends nothing', async () => {
  deps.loadTicket.mockResolvedValue(null);
  expect(await processEvent(event(), deps)).toEqual(counts([0, 0, 0], [0, 0, 0]));
  expect(deps.sendPush).not.toHaveBeenCalled();
  expect(deps.sendEmail).not.toHaveBeenCalled();
});

test('the actor gets no push and no email', async () => {
  await processEvent(event({ kind: 'in_progress', actorId: TECH }), deps);
  expect(deps.sendPush.mock.calls.map((c) => c[0])).toEqual(['tok-r']);
  expect(deps.sendEmail.mock.calls.map((c) => c[0])).toEqual(['r@x.test']);
});

test('the push carries the Thai message and the ticket id', async () => {
  await processEvent(event(), deps);
  expect(deps.sendPush).toHaveBeenCalledWith('tok-r', {
    title: 'มอบหมายงาน RQ-2611-0001',
    body: 'ใบแจ้งซ่อมได้รับการมอบหมายช่างแล้ว',
    ticketId: TICKET,
  });
});

test('sends one email per recipient that has an address, with key `${event.id}:${userId}`', async () => {
  await processEvent(event({ id: '42', kind: 'done', actorId: TECH }), deps);
  expect(deps.sendEmail.mock.calls.map((c) => [c[0], c[2]]).sort()).toEqual([
    ['a@x.test', `42:${ADMIN}`],
    ['r@x.test', `42:${REPORTER}`],
  ]);
});

test('recipient without email still gets push; recipient without token still gets email', async () => {
  contacts[TECH] = { pushToken: 'tok-t', email: null, webPush: [] };
  try {
    const r = await processEvent(event({ kind: 'done', actorId: REPORTER, reporterId: TECH }), deps);
    expect(deps.sendPush.mock.calls.map((c) => c[0])).toEqual(['tok-t']);
    expect(deps.sendEmail.mock.calls.map((c) => c[0])).toEqual(['a@x.test']);
    expect(r).toEqual(counts([1, 0, 1], [1, 0, 1], [2, 0, 0]));
  } finally {
    contacts[TECH] = { pushToken: 'tok-t', email: 't@x.test', webPush: [] };
  }
});

test('email failure does not block push and push failure does not block email', async () => {
  deps.sendEmail.mockImplementation(async (to) => {
    if (to === 'r@x.test') throw new Error('resend down');
  });
  deps.sendPush.mockImplementation(async (token) => {
    if (token === 'tok-t') throw new Error('expo down');
  });
  expect(await processEvent(event(), deps)).toEqual(counts([1, 1, 0], [1, 1, 0], [2, 0, 0]));
  expect(deps.sendPush.mock.calls.map((c) => c[0]).sort()).toEqual(['tok-r', 'tok-t']);
  expect(deps.sendEmail.mock.calls.map((c) => c[0]).sort()).toEqual(['r@x.test', 't@x.test']);
});

test('retrying the same event reuses the same idempotency keys', async () => {
  await processEvent(event({ id: '7' }), deps);
  await processEvent(event({ id: '7' }), deps);
  const keys = deps.sendEmail.mock.calls.map((c) => c[2]);
  expect(keys.slice(0, 2).sort()).toEqual(keys.slice(2).sort());
  expect(new Set(keys)).toEqual(new Set([`7:${REPORTER}`, `7:${TECH}`]));
});

test('with email disabled no email is sent and every email counts as skipped', async () => {
  deps.emailEnabled = false;
  expect(await processEvent(event(), deps)).toEqual(counts([2, 0, 0], [0, 0, 2], [2, 0, 0]));
  expect(deps.sendEmail).not.toHaveBeenCalled();
});

test('the email carries the escaped ticket title and the ticket link', async () => {
  await processEvent(event(), deps);
  const mail = deps.sendEmail.mock.calls.find((c) => c[0] === 'r@x.test')![1];
  expect(mail.subject).toBe('[แจ้งซ่อม] มอบหมายงาน RQ-2611-0001');
  expect(mail.html).toContain('&lt;b&gt;จอดับ&lt;/b&gt; &amp; &quot;x&quot;');
  expect(mail.html).not.toContain('<b>จอดับ');
  expect(mail.html).toContain(`https://web.test/tickets/${TICKET}`);
  expect(mail.text).toContain(`https://web.test/tickets/${TICKET}`);
});

const row = { id: 9, ticket_id: TICKET, actor_id: ADMIN, action: 'assigned', to_status: 'assigned', reporter_id: REPORTER, assignee_id: TECH };

test('a missing or wrong webhook secret gets 401 and processes nothing', async () => {
  expect((await handle({ secret: null, body: row }, SECRET, deps)).status).toBe(401);
  expect((await handle({ secret: 'webhook-secreT', body: row }, SECRET, deps)).status).toBe(401);
  expect((await handle({ secret: SECRET, body: row }, undefined, deps)).status).toBe(401);
  expect((await handle({ secret: '', body: row }, '', deps)).status).toBe(401);
  expect(deps.loadTicket).not.toHaveBeenCalled();
});

test('an invalid body gets 400', async () => {
  expect((await handle({ secret: SECRET, body: { ...row, ticket_id: 'x' } }, SECRET, deps)).status).toBe(400);
  expect((await handle({ secret: SECRET, body: null }, SECRET, deps)).status).toBe(400);
  expect(deps.loadTicket).not.toHaveBeenCalled();
});

test('a comment event is processed for the reporter and the assignee', async () => {
  const r = await handle({ secret: SECRET, body: { ...row, actor_id: REPORTER, action: 'comment', to_status: null } }, SECRET, deps);
  expect(r.status).toBe(200);
  expect(deps.saveInbox).toHaveBeenCalledWith('9', [TECH]);
});

test('an event that is neither a status change nor a comment is ignored with 200', async () => {
  expect(await handle({ secret: SECRET, body: { ...row, action: 'reassigned', to_status: null } }, SECRET, deps)).toEqual({
    status: 200,
    body: { ignored: true },
  });
  expect(deps.loadTicket).not.toHaveBeenCalled();
});

test('a valid event is processed and answers 200 with the counts per channel', async () => {
  expect(await handle({ secret: SECRET, body: row }, SECRET, deps)).toEqual({ status: 200, body: counts([2, 0, 0], [2, 0, 0], [2, 0, 0]) });
  expect(deps.loadTicket).toHaveBeenCalledWith(TICKET);
});

test('every recipient gets an inbox row in one call, even without a push token or an email', async () => {
  contacts[TECH] = { pushToken: null, email: null, webPush: [] };
  try {
    const r = await processEvent(event({ id: '7' }), deps);
    expect(deps.saveInbox).toHaveBeenCalledTimes(1);
    expect(deps.saveInbox).toHaveBeenCalledWith('7', expect.arrayContaining([REPORTER, TECH]));
    expect(vi.mocked(deps.saveInbox).mock.calls[0]![1]).toHaveLength(2);
    expect(r.inbox).toEqual({ sent: 2, failed: 0, skipped: 0 });
  } finally {
    contacts[TECH] = { pushToken: 'tok-t', email: 't@x.test', webPush: [] };
  }
});

test('an inbox failure is counted for every recipient and push and email still go out', async () => {
  deps.saveInbox.mockRejectedValue(new Error('db down'));
  const r = await processEvent(event(), deps);
  expect(r).toEqual(counts([2, 0, 0], [2, 0, 0], [0, 2, 0]));
  expect(deps.sendPush).toHaveBeenCalledTimes(2);
});

test('a push and email failure does not stop the inbox row', async () => {
  deps.sendPush.mockRejectedValue(new Error('expo down'));
  deps.sendEmail.mockRejectedValue(new Error('resend down'));
  const r = await processEvent(event(), deps);
  expect(r.inbox).toEqual({ sent: 2, failed: 0, skipped: 0 });
});

test('an event with no recipients writes no inbox rows', async () => {
  const r = await processEvent(event({ kind: 'in_progress', actorId: REPORTER, assigneeId: null }), deps);
  expect(deps.saveInbox).not.toHaveBeenCalled();
  expect(r.inbox).toEqual({ sent: 0, failed: 0, skipped: 0 });
});

const browser = (n: number) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, p256dh: `p${n}`, auth: `a${n}` });

test('web push goes to every browser of a recipient, and a recipient without one is skipped', async () => {
  contacts[TECH] = { ...contacts[TECH]!, webPush: [browser(1), browser(2)] };
  try {
    const r = await processEvent(event(), deps);
    expect(deps.sendWebPush.mock.calls.map((c) => c[0].endpoint)).toEqual([
      'https://fcm.googleapis.com/fcm/send/1',
      'https://fcm.googleapis.com/fcm/send/2',
    ]);
    expect(deps.sendWebPush.mock.calls[0]![1]).toMatchObject({ title: expect.stringContaining('RQ-2611-0001'), body: expect.any(String), ticketId: TICKET });
    expect(r.web).toEqual({ sent: 1, failed: 0, skipped: 1 });
  } finally {
    contacts[TECH] = { ...contacts[TECH]!, webPush: [] };
  }
});

test('one failed browser marks the recipient failed and push, email and the other browsers still go out', async () => {
  contacts[TECH] = { ...contacts[TECH]!, webPush: [browser(1), browser(2)] };
  deps.sendWebPush.mockImplementation(async (s) => {
    if (s.endpoint.endsWith('1')) throw new Error('gone');
  });
  try {
    const r = await processEvent(event(), deps);
    expect(deps.sendWebPush).toHaveBeenCalledTimes(2);
    expect(r).toEqual(counts([2, 0, 0], [2, 0, 0], [2, 0, 0], [0, 1, 1]));
  } finally {
    contacts[TECH] = { ...contacts[TECH]!, webPush: [] };
  }
});

test('only browser push services are accepted as web push endpoints', () => {
  for (const ok of [
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
  ]) expect(isPushServiceEndpoint(ok), ok).toBe(true);
  for (const bad of [
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com:8443/fcm/send/abc',
    'https://user:pw@fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com.evil.test/abc',
    'https://evilnotify.windows.com/abc',
    'http://kong:8000/functions/v1/admin-users',
    'http://169.254.169.254/latest/meta-data',
    'not a url',
  ]) expect(isPushServiceEndpoint(bad), bad).toBe(false);
});

test('a browser whose endpoint is not a push service is never fetched, and the others still go out', async () => {
  contacts[TECH] = { ...contacts[TECH]!, webPush: [{ endpoint: 'http://kong:8000/x', p256dh: 'p', auth: 'a' }, browser(2)] };
  try {
    const r = await processEvent(event(), deps);
    expect(deps.sendWebPush.mock.calls.map((c) => c[0].endpoint)).toEqual(['https://fcm.googleapis.com/fcm/send/2']);
    expect(r.web).toEqual({ sent: 1, failed: 0, skipped: 1 });
  } finally {
    contacts[TECH] = { ...contacts[TECH]!, webPush: [] };
  }
});

test('a recipient whose only endpoint is not a push service is skipped', async () => {
  contacts[TECH] = { ...contacts[TECH]!, webPush: [{ endpoint: 'http://kong:8000/x', p256dh: 'p', auth: 'a' }] };
  try {
    const r = await processEvent(event(), deps);
    expect(deps.sendWebPush).not.toHaveBeenCalled();
    expect(r.web).toEqual({ sent: 0, failed: 0, skipped: 2 });
  } finally {
    contacts[TECH] = { ...contacts[TECH]!, webPush: [] };
  }
});

test('a new ticket with a branch reaches only staff of that branch or without one', async () => {
  deps.listStaffIds.mockResolvedValue({ adminIds: [ADMIN], technicianIds: [TECH], branchOf: { [ADMIN]: null, [TECH]: 2 } });
  await handle({ secret: SECRET, body: { ...row, actor_id: REPORTER, action: 'created', to_status: 'new', assignee_id: null, branch_id: 1 } }, SECRET, deps);
  expect(deps.saveInbox).toHaveBeenCalledWith('9', [ADMIN]);
});

test('a ticket an admin opened for a reporter tells the reporter so', async () => {
  await processEvent(event({ kind: 'new', actorId: ADMIN, assigneeId: null }), deps);
  const toReporter = deps.sendPush.mock.calls.find((c) => c[0] === 'tok-r')![1];
  expect(toReporter.title).toBe('เปิดงานแจ้งซ่อมให้คุณแล้ว RQ-2611-0001');
  const toTech = deps.sendPush.mock.calls.find((c) => c[0] === 'tok-t')![1];
  expect(toTech.title).toBe('ใบแจ้งซ่อมใหม่ RQ-2611-0001');
  expect(deps.sendEmail.mock.calls.find((c) => c[0] === 'r@x.test')![1].subject).toBe('[แจ้งซ่อม] เปิดงานแจ้งซ่อมให้คุณแล้ว RQ-2611-0001');
});
