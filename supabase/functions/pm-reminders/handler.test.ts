import { beforeEach, expect, test, vi } from 'vitest';
import { handle, type Deps } from './handler.ts';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const SECRET = 'webhook-secret';

let deps: { listDue: ReturnType<typeof vi.fn<Deps['listDue']>>; getEmail: ReturnType<typeof vi.fn<Deps['getEmail']>>; sendEmail: ReturnType<typeof vi.fn<Deps['sendEmail']>>; recordRun: ReturnType<typeof vi.fn<Deps['recordRun']>> } & Pick<Deps, 'webBaseUrl' | 'emailEnabled' | 'today'>;

beforeEach(() => {
  deps = {
    listDue: vi.fn(async () => [
      { assigneeId: A, dueDate: '2026-11-20', checkType: 'ตรวจคอม', equipmentLabel: 'AST-00001 PC', overdue: true },
      { assigneeId: A, dueDate: '2026-11-28', checkType: 'Backup', equipmentLabel: 'AST-00002 Server', overdue: false },
      { assigneeId: B, dueDate: '2026-11-28', checkType: 'ตรวจคอม', equipmentLabel: 'AST-00003 PC', overdue: false },
    ]),
    getEmail: vi.fn(async (id) => (id === A ? 'a@x.test' : 'b@x.test')),
    sendEmail: vi.fn(async () => {}),
    recordRun: vi.fn(async () => {}),
    webBaseUrl: 'https://web.test',
    emailEnabled: true,
    today: '2026-11-28',
  };
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

test('a missing or wrong secret gets 401 and reads nothing', async () => {
  expect((await handle(null, SECRET, deps)).status).toBe(401);
  expect((await handle('wrong', SECRET, deps)).status).toBe(401);
  expect((await handle(SECRET, undefined, deps)).status).toBe(401);
  expect(deps.listDue).not.toHaveBeenCalled();
});

test('one email per assignee with all their rounds and a daily idempotency key', async () => {
  expect(await handle(SECRET, SECRET, deps)).toEqual({ status: 200, body: { sent: 2, failed: 0, skipped: 0 } });
  const toA = deps.sendEmail.mock.calls.find((c) => c[0] === 'a@x.test')!;
  expect(toA[1].subject).toBe('[แจ้งซ่อม] งานตรวจเช็ค PM ที่ต้องทำ 2 รายการ');
  expect(toA[2]).toBe(`pm:2026-11-28:${A}`);
});

test('an assignee without an email is skipped and a failed send does not stop the others', async () => {
  deps.getEmail.mockImplementation(async (id) => (id === A ? null : 'b@x.test'));
  deps.sendEmail.mockRejectedValue(new Error('resend down'));
  expect((await handle(SECRET, SECRET, deps)).body).toEqual({ sent: 0, failed: 1, skipped: 1 });
});

test('with email off nothing is read or sent', async () => {
  deps.emailEnabled = false;
  expect((await handle(SECRET, SECRET, deps)).body).toEqual({ sent: 0, failed: 0, skipped: 0, emailDisabled: true });
  expect(deps.listDue).not.toHaveBeenCalled();
});

test('a run where every email went out, or email is off, records its success', async () => {
  await handle(SECRET, SECRET, deps);
  expect(deps.recordRun).toHaveBeenCalledWith();
  deps.recordRun.mockClear();
  await handle(SECRET, SECRET, { ...deps, emailEnabled: false });
  expect(deps.recordRun).toHaveBeenCalledWith();
});

test('failed emails or a failed run are recorded as errors', async () => {
  deps.sendEmail.mockRejectedValueOnce(new Error('resend down'));
  await handle(SECRET, SECRET, deps);
  expect(deps.recordRun).toHaveBeenLastCalledWith('1 email(s) failed');
  deps.listDue.mockRejectedValueOnce({ message: 'permission denied', code: '42501' });
  expect((await handle(SECRET, SECRET, deps)).status).toBe(500);
  expect(deps.recordRun).toHaveBeenLastCalledWith('permission denied');
});
