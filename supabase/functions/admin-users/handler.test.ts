import { beforeEach, expect, test, vi } from 'vitest';
import { corsHeaders, handle, type Deps, type Profile } from './handler.ts';

const ADMIN = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const NEW = '00000000-0000-4000-8000-000000000003';

const profile = (over: Partial<Profile> = {}): Profile => ({
  id: OTHER,
  username: 'tech1',
  displayName: 'ช่างหนึ่ง',
  role: 'technician',
  departmentId: null,
  branchId: null,
  isActive: true,
  ...over,
});

let deps: { [K in keyof Deps]: Deps[K] extends (...a: infer A) => infer R ? ReturnType<typeof vi.fn<(...a: A) => R>> : Deps[K] };

beforeEach(() => {
  deps = {
    getCaller: vi.fn(async () => ({ id: ADMIN, role: 'admin' as const, isActive: true })),
    listUsers: vi.fn(async () => [
      { id: ADMIN, email: 'admin@test.local' },
      { id: OTHER, email: 'tech@test.local' },
    ]),
    listProfiles: vi.fn(async () => [profile({ id: ADMIN, role: 'admin', displayName: 'ผู้ดูแล' }), profile()]),
    inviteUser: vi.fn(async () => ({ id: NEW })),
    upsertProfile: vi.fn(async (p) => ({ ...p, username: null, isActive: true })),
    updateProfile: vi.fn(async (id, patch) => ({ ...profile({ id }), ...patch }) as Profile),
    setBan: vi.fn(async () => {}),
    deleteUser: vi.fn(async () => {}),
    openWork: vi.fn(async () => ({ ticketNos: [], planCount: 0 })),
    sendPasswordReset: vi.fn(async () => {}),
    audit: vi.fn(async () => {}),
    inviteRedirectTo: 'http://localhost:3000/auth/confirm',
  };
});

const call = (body: unknown, token: string | null = 'jwt') => handle({ token, body }, deps);
const create = { action: 'create', email: 'New@Test.local ', displayName: 'ผู้ใช้ใหม่', role: 'reporter', departmentId: 2, branchId: 3 };
const authDeps = ['listUsers', 'listProfiles', 'inviteUser', 'upsertProfile', 'updateProfile', 'setBan', 'deleteUser'] as const;

test('a request without a token gets 401', async () => {
  expect((await call({ action: 'list' }, null)).status).toBe(401);
  expect(deps.getCaller).not.toHaveBeenCalled();
});

test('non-admin caller gets 403 and no Auth API is called', async () => {
  deps.getCaller.mockResolvedValue({ id: OTHER, role: 'technician', isActive: true });
  expect((await call(create)).status).toBe(403);
  for (const d of authDeps) expect(deps[d]).not.toHaveBeenCalled();
});

test('inactive admin caller gets 403', async () => {
  deps.getCaller.mockResolvedValue({ id: ADMIN, role: 'admin', isActive: false });
  expect((await call({ action: 'list' })).status).toBe(403);
  for (const d of authDeps) expect(deps[d]).not.toHaveBeenCalled();
});

test('an invalid body gets 400 with the Thai validation message', async () => {
  expect(await call({ ...create, displayName: '  ' })).toEqual({ status: 400, body: { error: 'กรุณากรอกชื่อ' } });
  expect((await call({ action: 'drop' })).status).toBe(400);
  expect(deps.inviteUser).not.toHaveBeenCalled();
});

test('list returns profiles joined with their emails', async () => {
  const r = await call({ action: 'list' });
  expect(r).toEqual({
    status: 200,
    body: [
      { ...profile({ id: ADMIN, role: 'admin', displayName: 'ผู้ดูแล' }), email: 'admin@test.local' },
      { ...profile(), email: 'tech@test.local' },
    ],
  });
});

test('create invites the trimmed lower-case email, then writes the profile', async () => {
  const r = await call(create);
  expect(deps.inviteUser).toHaveBeenCalledWith('new@test.local', 'http://localhost:3000/auth/confirm');
  expect(deps.upsertProfile).toHaveBeenCalledWith({ id: NEW, displayName: 'ผู้ใช้ใหม่', role: 'reporter', departmentId: 2, branchId: 3 });
  expect(deps.inviteUser.mock.invocationCallOrder[0]).toBeLessThan(deps.upsertProfile.mock.invocationCallOrder[0]!);
  expect(r).toEqual({
    status: 200,
    body: { id: NEW, email: 'new@test.local', username: null, displayName: 'ผู้ใช้ใหม่', role: 'reporter', departmentId: 2, branchId: 3, isActive: true },
  });
});

test('duplicate email returns Thai error "อีเมลนี้มีผู้ใช้แล้ว"', async () => {
  deps.inviteUser.mockResolvedValue('email_taken');
  expect(await call(create)).toEqual({ status: 409, body: { error: 'อีเมลนี้มีผู้ใช้แล้ว' } });
  expect(deps.upsertProfile).not.toHaveBeenCalled();
});

test('an email already in Auth gets 409 without a new invite, whatever its case', async () => {
  expect(await call({ ...create, email: 'TECH@test.local' })).toEqual({ status: 409, body: { error: 'อีเมลนี้มีผู้ใช้แล้ว' } });
  expect(deps.inviteUser).not.toHaveBeenCalled();
  expect(deps.upsertProfile).not.toHaveBeenCalled();
});

test('a failed profile write deletes the invited user', async () => {
  deps.upsertProfile.mockRejectedValue(new Error('insert failed'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  expect((await call(create)).status).toBe(500);
  expect(deps.deleteUser).toHaveBeenCalledWith(NEW);
});

test('admin cannot deactivate their own account (400)', async () => {
  expect(await call({ action: 'update', userId: ADMIN, isActive: false })).toEqual({
    status: 400,
    body: { error: 'ไม่สามารถปิดบัญชีหรือเปลี่ยนบทบาทของตัวเองได้' },
  });
  expect(deps.updateProfile).not.toHaveBeenCalled();
  expect(deps.setBan).not.toHaveBeenCalled();
});

test('admin cannot demote themself but may rename themself', async () => {
  expect((await call({ action: 'update', userId: ADMIN, role: 'technician' })).status).toBe(400);
  expect(deps.updateProfile).not.toHaveBeenCalled();
  expect((await call({ action: 'update', userId: ADMIN, displayName: 'ชื่อใหม่', role: 'admin' })).status).toBe(200);
});

test('deactivating a user also bans them in Auth', async () => {
  const r = await call({ action: 'update', userId: OTHER, isActive: false });
  expect(deps.updateProfile).toHaveBeenCalledWith(OTHER, { isActive: false });
  expect(deps.setBan).toHaveBeenCalledWith(OTHER, true);
  expect(r).toEqual({ status: 200, body: profile({ isActive: false }) });
});

test('reactivating a user lifts the ban', async () => {
  await call({ action: 'update', userId: OTHER, isActive: true });
  expect(deps.setBan).toHaveBeenCalledWith(OTHER, false);
});

test('an update without isActive leaves the ban alone', async () => {
  await call({ action: 'update', userId: OTHER, role: 'admin', departmentId: null });
  expect(deps.updateProfile).toHaveBeenCalledWith(OTHER, { role: 'admin', departmentId: null });
  expect(deps.setBan).not.toHaveBeenCalled();
});

test('a user who still has open tickets or active PM plans cannot be deactivated', async () => {
  deps.openWork.mockResolvedValue({ ticketNos: ['RQ-2611-0001', 'RQ-2611-0004'], planCount: 0 });
  expect(await call({ action: 'update', userId: OTHER, isActive: false })).toEqual({
    status: 409,
    body: { error: 'ผู้ใช้นี้ยังรับผิดชอบงาน RQ-2611-0001, RQ-2611-0004 กรุณาส่งต่อก่อนปิดบัญชี' },
  });
  deps.openWork.mockResolvedValue({ ticketNos: ['RQ-2611-0001'], planCount: 2 });
  expect((await call({ action: 'update', userId: OTHER, isActive: false })).body).toEqual({
    error: 'ผู้ใช้นี้ยังรับผิดชอบงาน RQ-2611-0001 และแผน PM 2 แผน กรุณาส่งต่อก่อนปิดบัญชี',
  });
  deps.openWork.mockResolvedValue({ ticketNos: [], planCount: 1 });
  expect((await call({ action: 'update', userId: OTHER, isActive: false })).body).toEqual({
    error: 'ผู้ใช้นี้ยังรับผิดชอบแผน PM 1 แผน กรุณาส่งต่อก่อนปิดบัญชี',
  });
  expect(deps.updateProfile).not.toHaveBeenCalled();
  expect(deps.setBan).not.toHaveBeenCalled();
});

test('the Auth ban changes before the profile, so a half-done change never lets an inactive user in', async () => {
  await call({ action: 'update', userId: OTHER, isActive: false });
  expect(deps.setBan.mock.invocationCallOrder[0]).toBeLessThan(deps.updateProfile.mock.invocationCallOrder[0]!);
});

test('a failed ban leaves the profile alone', async () => {
  deps.setBan.mockRejectedValue(new Error('auth down'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  expect((await call({ action: 'update', userId: OTHER, isActive: true })).status).toBe(500);
  expect(deps.updateProfile).not.toHaveBeenCalled();
  expect(deps.audit).not.toHaveBeenCalled();
});

test('a failed profile write undoes the ban', async () => {
  deps.updateProfile.mockRejectedValue(new Error('db down'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  expect((await call({ action: 'update', userId: OTHER, isActive: false })).status).toBe(500);
  expect(deps.setBan.mock.calls).toEqual([
    [OTHER, true],
    [OTHER, false],
  ]);
});

test('an admin changes a username, kept as typed', async () => {
  const r = await call({ action: 'update', userId: OTHER, username: ' Tech.One ' });
  expect(deps.updateProfile).toHaveBeenCalledWith(OTHER, { username: 'Tech.One' });
  expect(r.status).toBe(200);
});

test('a username someone else has is 409, the ban is undone and nothing is recorded', async () => {
  deps.updateProfile.mockResolvedValue('username_taken');
  const r = await call({ action: 'update', userId: OTHER, username: 'admin', isActive: false });
  expect(r).toEqual({ status: 409, body: { error: 'ชื่อผู้ใช้นี้มีคนใช้แล้ว' } });
  expect(deps.setBan.mock.calls).toEqual([
    [OTHER, true],
    [OTHER, false],
  ]);
  expect(deps.audit).not.toHaveBeenCalled();
});

test('an unknown user is 404 and the ban is undone', async () => {
  deps.updateProfile.mockResolvedValue(null);
  expect((await call({ action: 'update', userId: NEW, isActive: false })).status).toBe(404);
  expect(deps.setBan.mock.calls).toEqual([
    [NEW, true],
    [NEW, false],
  ]);
});

test('work assigned while the account was being closed undoes the change (409)', async () => {
  deps.openWork.mockResolvedValueOnce({ ticketNos: [], planCount: 0 }).mockResolvedValueOnce({ ticketNos: ['RQ-2611-0009'], planCount: 0 });
  expect(await call({ action: 'update', userId: OTHER, isActive: false })).toEqual({
    status: 409,
    body: { error: 'ผู้ใช้นี้ยังรับผิดชอบงาน RQ-2611-0009 กรุณาส่งต่อก่อนปิดบัญชี' },
  });
  expect(deps.updateProfile.mock.calls).toEqual([
    [OTHER, { isActive: false }],
    [OTHER, { isActive: true }],
  ]);
  expect(deps.setBan.mock.calls).toEqual([
    [OTHER, true],
    [OTHER, false],
  ]);
  expect(deps.audit).not.toHaveBeenCalled();
});

test('work assigned while demoting to reporter restores the previous role (409)', async () => {
  deps.openWork.mockResolvedValueOnce({ ticketNos: [], planCount: 0 }).mockResolvedValueOnce({ ticketNos: [], planCount: 1 });
  expect((await call({ action: 'update', userId: OTHER, role: 'reporter' })).status).toBe(409);
  expect(deps.updateProfile.mock.calls).toEqual([
    [OTHER, { role: 'reporter' }],
    [OTHER, { role: 'technician' }],
  ]);
});

test('a user who still has open work cannot be made a reporter', async () => {
  deps.openWork.mockResolvedValue({ ticketNos: ['RQ-2611-0001'], planCount: 1 });
  expect(await call({ action: 'update', userId: OTHER, role: 'reporter' })).toEqual({
    status: 409,
    body: { error: 'ผู้ใช้นี้ยังรับผิดชอบงาน RQ-2611-0001 และแผน PM 1 แผน กรุณาส่งต่อก่อนเปลี่ยนเป็นผู้แจ้ง' },
  });
  expect(deps.updateProfile).not.toHaveBeenCalled();
});

test('only deactivation and demotion to reporter check open work', async () => {
  await call({ action: 'update', userId: OTHER, displayName: 'ชื่อใหม่' });
  await call({ action: 'update', userId: OTHER, isActive: true });
  await call({ action: 'update', userId: OTHER, role: 'technician' });
  expect(deps.openWork).not.toHaveBeenCalled();
});

test('sendPasswordReset emails the user a link to /auth/confirm', async () => {
  expect(await call({ action: 'sendPasswordReset', userId: OTHER })).toEqual({ status: 200, body: { email: 'tech@test.local' } });
  expect(deps.sendPasswordReset).toHaveBeenCalledWith('tech@test.local', 'http://localhost:3000/auth/confirm');
});

test('sendPasswordReset for an unknown user is 404', async () => {
  expect((await call({ action: 'sendPasswordReset', userId: NEW })).status).toBe(404);
  expect(deps.sendPasswordReset).not.toHaveBeenCalled();
});

test('each change an admin makes is recorded with who did it and to whom', async () => {
  await call(create);
  await call({ action: 'update', userId: OTHER, role: 'admin', isActive: false });
  await call({ action: 'sendPasswordReset', userId: OTHER });
  expect(deps.audit.mock.calls.map((c) => c[0])).toEqual([
    { actorId: ADMIN, action: 'user.create', targetId: NEW, detail: { email: 'new@test.local', role: 'reporter', departmentId: 2, branchId: 3 } },
    { actorId: ADMIN, action: 'user.update', targetId: OTHER, detail: { role: 'admin', isActive: false } },
    { actorId: ADMIN, action: 'user.password_reset', targetId: OTHER, detail: {} },
  ]);
});

test('listing and refused requests record nothing', async () => {
  await call({ action: 'list' });
  await call({ action: 'update', userId: ADMIN, isActive: false });
  deps.getCaller.mockResolvedValue({ id: OTHER, role: 'technician', isActive: true });
  await call(create);
  expect(deps.audit).not.toHaveBeenCalled();
});

test('a failed audit write does not fail a change that already happened', async () => {
  deps.audit.mockRejectedValue(new Error('down'));
  const r = await call({ action: 'update', userId: OTHER, displayName: 'ช่างสอง' });
  expect(r.status).toBe(200);
  expect(deps.updateProfile).toHaveBeenCalled();
});

test('CORS allows only the web app origin', () => {
  const prod = 'https://repair.example.org';
  expect(corsHeaders('https://repair.example.org', prod)['Access-Control-Allow-Origin']).toBe('https://repair.example.org');
  expect(corsHeaders('https://evil.example', prod)['Access-Control-Allow-Origin']).toBeUndefined();
  expect(corsHeaders(null, prod)['Access-Control-Allow-Origin']).toBeUndefined();
  expect(corsHeaders('http://localhost:3200', prod)['Access-Control-Allow-Origin']).toBeUndefined();
  expect(corsHeaders('https://evil.example', prod).Vary).toBe('Origin');
});

test('CORS allows any local port while the web app itself is local', () => {
  for (const origin of ['http://localhost:3000', 'http://localhost:3200', 'http://127.0.0.1:3100']) {
    expect(corsHeaders(origin, 'http://localhost:3000')['Access-Control-Allow-Origin']).toBe(origin);
  }
  expect(corsHeaders('http://localhost.evil.example', 'http://localhost:3000')['Access-Control-Allow-Origin']).toBeUndefined();
  expect(corsHeaders('https://evil.example', 'http://localhost:3000')['Access-Control-Allow-Origin']).toBeUndefined();
});
