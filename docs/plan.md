# ระบบแจ้งซ่อม (เว็บ + แอป) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ระบบให้ผู้ใช้แจ้งซ่อมพร้อมรูปถ่ายผ่านเว็บและแอปมือถือ ให้แอดมินมอบหมายช่าง และให้ช่างอัปเดตสถานะจนปิดงาน โดยทุกฝ่ายได้รับแจ้งเตือนเมื่อสถานะเปลี่ยน

**Architecture:** monorepo เดียว แยก `packages/core` (type, กฎสถานะ, validation) และ `packages/api` (ฟังก์ชันเรียก Supabase) ให้เว็บกับแอปใช้ร่วมกัน กฎสิทธิ์และการเปลี่ยนสถานะอยู่ในฐานข้อมูล (RLS + RPC) ที่เดียว ฝั่ง TypeScript อ่านกฎเดียวกันเพื่อแสดงปุ่ม ไม่ตัดสินสิทธิ์เอง

**Tech Stack:** TypeScript, pnpm workspaces, Supabase (Postgres, Auth, Storage, Edge Functions), Next.js 15 (App Router) + `@supabase/ssr`, Expo (Expo Router, expo-notifications, expo-image-picker), Resend (อีเมล), zod, Vitest, jest-expo + React Native Testing Library, pgTAP (`supabase test db`), Playwright

**Spec:** หัวข้อ "Assumptions" ด้านล่าง + ER `แจ้งซ่อมER.pdf` (9 ตาราง: แผนก, ผู้ใช้งาน, อุปกรณ์, หมวดหมู่, ใบแจ้งปัญหา, ประวัติการแจ้ง, ความคิดเห็น, ไฟล์แนบ) ตารางเทียบ ER ↔ Supabase อยู่ใน Task 3

**ข้อมูลอ้างอิง:** โปรเจกต์ PHP เดิม `Repair System/` (PHP 8.3 + MySQL) ใช้เป็นแหล่งข้อมูล seed เท่านั้น (`database/seed.sql`: แผนก 7, ผู้ใช้ 10 คน) ไม่ย้ายโค้ด

## Assumptions (ใช้เป็น spec)

- **บทบาท:** `reporter` (ผู้แจ้ง), `technician` (ช่าง), `admin` (ผู้ดูแล) หนึ่งบัญชีมีหนึ่งบทบาท (จาก PHP เดิม: `employee` → `reporter`, `it_staff` → `technician`, `admin` → `admin`)
- **ผู้ใช้อยู่ในองค์กรเดียว** (ไม่ทำ multi-tenant) ล็อกอินด้วยอีเมล + รหัสผ่าน; ผู้ใช้สังกัดหนึ่งแผนก
- **บัญชีผู้ใช้:** admin สร้างให้ด้วยการเชิญทางอีเมล (ผู้ใช้ตั้งรหัสผ่านเองจากลิงก์) ไม่มีหน้าสมัครเอง; admin ปิดใช้งานบัญชีได้ (`is_active`) แทนการลบ
- **ใบแจ้งซ่อม:** `title`, `description`, `category_id`, `priority`, `location` (ข้อความอิสระ เช่น "ตึก A ชั้น 3 ห้องประชุม 2"), `equipment_id` (ไม่บังคับ), รูปถ่ายได้ไม่เกิน 5 รูป; ตอนช่างกด "เสร็จงาน" ต้องกรอก `resolution` (วิธีแก้ไข) และระบบบันทึก `resolved_at`
- **หมวด:** ตาราง `categories` ที่ admin เพิ่ม/แก้/ปิดใช้งานได้ ค่าเริ่มต้น: ไฟฟ้า, ประปา, เครื่องปรับอากาศ, เฟอร์นิเจอร์, เครือข่าย, อื่น ๆ
- **แผนกและอุปกรณ์:** admin จัดการได้บนเว็บ; อุปกรณ์มีรหัสทรัพย์สิน ชื่อ หมายเลขเครื่อง แผนกที่ดูแล สถานที่ติดตั้ง สถานะ (`active`, `under_repair`, `retired`)
- **ความเร่งด่วน (`priority`):** `low`, `normal` (ค่าเริ่มต้น), `urgent`
- **สถานะ:** `new`, `assigned`, `in_progress`, `done`, `closed`, `cancelled`
- **แจ้งเตือนทางอีเมล:** ส่งให้ผู้รับกลุ่มเดียวกับ push (ตามกติกาใน Task 8) ไปยังอีเมลที่ใช้ล็อกอิน ผ่าน Resend; เป็นอีเมลแจ้งสถานะเท่านั้น ผู้รับตอบกลับไม่ได้
- **รับงานและส่งต่อ:** ช่างเห็นคิวใบ `new` ทั้งหมดและกด "รับงาน" ให้ตัวเองได้ ส่วน admin มอบหมายให้ช่างคนใดก็ได้; ช่างที่แก้ไม่ได้กด "ส่งต่อช่างคนอื่น" พร้อมเหตุผล (บังคับ) ใบกลับเป็น `assigned` ของช่างคนใหม่
- **รายงาน:** admin มีหน้าสรุปตัวเลขหน้าเดียว (จำนวนใบตามสถานะ/หมวด/ช่าง และเวลาเฉลี่ยจากแจ้งถึงแก้เสร็จ เลือกช่วงวันที่ได้)
- **ไม่ทำในแผนนี้ (YAGNI):** ทำงานออฟไลน์เต็มรูปแบบ, SLA, อะไหล่, LINE/SMS, การตั้งค่าเลือกรับ/ไม่รับอีเมลรายบุคคล, หลายภาษา (UI เป็นภาษาไทยอย่างเดียว) (ค่าใช้จ่ายการซ่อมและการส่งออกรายงานเป็น CSV ย้ายเข้าแผนใน Task 20 และ 29)

## Flow การทำงาน (เทียบกับ flow chart)

| กล่องใน flow chart | ในระบบ | Task |
|---|---|---|
| กรอกชื่อผู้ใช้และรหัสผ่าน → ไม่ถูกต้อง → แสดงข้อความแจ้งเตือน | `/login` ด้วยอีเมล + รหัสผ่าน (Supabase Auth); ผิดแสดง "อีเมลหรือรหัสผ่านไม่ถูกต้อง" และอยู่หน้าเดิม; Supabase จำกัดความถี่การลองให้เอง | 6, 10 |
| ตรวจสอบบทบาทผู้ใช้งาน | ผู้ใช้ทั่วไป = `reporter`, เจ้าหน้าที่ IT = `technician`, ผู้ดูแลระบบ = `admin`; หลังล็อกอินไป `/tickets` ซึ่งแสดงตามบทบาท | 6, 7 |
| สร้างใบแจ้ง → กรอกหัวข้อ/รายละเอียด → เลือกหมวดและความสำคัญ → บันทึก | `/tickets/new` (`TicketForm`) + เลือกอุปกรณ์และแนบรูปได้ | 6, 10 |
| ระบบสร้างเลขที่ใบแจ้ง | `generate_ticket_no` → `RQ-YYMM-NNNN` | 3 |
| รอเจ้าหน้าที่รับเรื่อง | สถานะ `new`; ช่างและ admin ได้แจ้งเตือน | 8 |
| เจ้าหน้าที่ตรวจสอบรายการแจ้งปัญหา | `/tickets` ของช่าง: แท็บ "คิวใบใหม่" (`new` ทั้งหมด) และ "งานของฉัน" | 7 |
| รับเรื่องและมอบหมายงาน | ช่างกด "รับงาน" (`new → assigned` ให้ตัวเอง) หรือ admin มอบหมาย | 4, 7 |
| ตรวจสอบและวิเคราะห์ปัญหา | ช่างกด "เริ่มงาน" (`assigned → in_progress`) | 4, 7 |
| แก้ไม่ได้ → บันทึกปัญหาและส่งต่อผู้เชี่ยวชาญ | "ส่งต่อช่างคนอื่น" (`reassign_ticket` + เหตุผล) → ช่างคนใหม่ได้ใบเป็น `assigned` | 4, 7 |
| ดำเนินการแก้ไข → บันทึกวิธีแก้ไข → เปลี่ยนสถานะเป็นแก้ไขเสร็จ | "เสร็จงาน" (`in_progress → done`) ต้องกรอก `resolution` | 4, 7 |
| แจ้งผลให้ผู้ใช้งานทราบ | push + อีเมลถึงผู้แจ้งเมื่อ `done` | 8, 9 |
| ผู้ใช้งานตรวจสอบผล → ได้รับการแก้ไขแล้วหรือไม่ | ผู้แจ้งกด "ปิดงาน" (`done → closed`) หรือ "ขอแก้ไขใหม่" (`done → in_progress`) | 4, 7 |
| ผู้ดูแลระบบ: จัดการบัญชีผู้ใช้ / หมวดหมู่และอุปกรณ์ | `/admin/users`, `/admin/lists`, `/admin/equipment` | 7.5 |
| ผู้ดูแลระบบ: ดูรายงานและสถิติ | `/admin/reports` | 7.6 |

ที่ระบบมีแต่ flow chart ไม่ได้วาด: ยกเลิกใบ (`cancelled`), ความคิดเห็นบนใบ, ชนเวอร์ชันเมื่อสองคนแก้พร้อมกัน, แอปมือถือ

## Global Constraints

- ข้อความบน UI ทุกจุดเป็นภาษาไทย; โค้ด ชื่อตัวแปร และ commit message เป็นภาษาอังกฤษ
- เวลาเก็บเป็น UTC (`timestamptz`) แสดงผลเป็นเวลา `Asia/Bangkok` ปี พ.ศ. รูปแบบ `dd/MM/yyyy HH:mm`
- เลขใบแจ้งซ่อมรูปแบบ `RQ-YYMM-NNNN` (YYMM ตามเดือนเวลา `Asia/Bangkok`, NNNN รันใหม่ทุกเดือน เริ่มที่ 0001)
- รูปถ่าย: ไม่เกิน 5 รูปต่อใบ, ไม่เกิน 5 MB ต่อรูป, MIME เฉพาะ `image/jpeg`, `image/png`, `image/webp`
- `title` 3–100 ตัวอักษร, `description` 1–2000 ตัวอักษร, `location` 1–100 ตัวอักษร (นับเป็น code point หลัง trim)
- Node ≥ 20, pnpm ≥ 9; Expo SDK ล่าสุดที่เสถียร ณ วันเริ่มงาน; Next.js 15
- ทุกตารางเปิด RLS; ห้ามใช้ service-role key ในโค้ดฝั่งเว็บ/แอป
- อีเมลส่งผ่าน Resend จาก Edge Function เท่านั้น; `RESEND_API_KEY`, `EMAIL_FROM`, `WEB_BASE_URL` เป็น secret ของ Supabase ห้าม commit
- หัวเรื่องอีเมลขึ้นต้น `[แจ้งซ่อม] `; เนื้อหามีเฉพาะเลขใบ หัวข้อ สถานะ และลิงก์ `{WEB_BASE_URL}/tickets/{id}` — ไม่ใส่คำอธิบาย รูป หรือความคิดเห็น
- ข้อความจากผู้ใช้ที่ใส่ในส่วน HTML ของอีเมลต้อง escape `& < > " '`

## Review Focus

1. **กดส่งซ้ำ / เน็ตหลุดแล้วส่งใหม่** — ต้องได้ใบเดียว ไม่ซ้ำ (Task 5)
2. **สองคนเปลี่ยนสถานะใบเดียวกันพร้อมกัน** — คนที่สองต้องถูกปฏิเสธและเห็นข้อความ "มีผู้อื่นอัปเดตใบนี้แล้ว กรุณาโหลดใหม่" ไม่ใช่เขียนทับเงียบ ๆ (Task 4, 7)
3. **ผู้แจ้งเรียก API ตรงเพื่อดูใบของคนอื่น** — ต้องได้ 0 แถว ไม่ใช่ error ที่เผยว่ามีใบอยู่ (Task 3)
4. **สร้างใบสำเร็จแต่อัปโหลดรูปล้มกลางทาง** — ใบต้องยังอยู่ แสดงปุ่ม "ลองอัปโหลดรูปอีกครั้ง" และการลองใหม่ต้องไม่สร้างใบซ้ำ (Task 6, 10)
5. **ข้อความที่ผู้ใช้พิมพ์จริง** — ภาษาไทยที่มีสระ/วรรณยุกต์ซ้อน, อีโมจิ, เว้นวรรคล้วน, ยาวเกินกำหนด ต้องนับและตัดสินถูกต้อง (Task 2) และเมื่อหัวข้อมี `<`, `&`, `"` ถูกใส่ลงอีเมล HTML ต้องแสดงเป็นตัวอักษรธรรมดา ไม่ถูกตีความเป็นแท็ก (Task 9)

---

## File Structure

```
package.json, pnpm-workspace.yaml, tsconfig.base.json
packages/core/src/{status.ts, actions.ts, display.ts, ticket.ts, notify.ts, email.ts, index.ts}   # กฎล้วน ไม่แตะเครือข่าย
packages/core/test/{status.test.ts, ticket.test.ts, notify.test.ts, email.test.ts, parity.test.ts}
packages/api/src/{client.ts, rows.ts, postgrest.ts, tickets.ts, photos.ts, comments.ts, lookups.ts, admin.ts, errors.ts, database.types.ts}
packages/api/test/*.test.ts                                      # รันกับ Supabase local
supabase/migrations/{0001_schema.sql, 0002_rls.sql, 0003_transition.sql, 0004_photo_owner_delete.sql, 0005_admin.sql, 0006_reports.sql}
supabase/tests/{ticket_no.sql, rls.sql, transition.sql, photo_delete.sql, reports.sql}
supabase/seed.sql                                                # ข้อมูล dev จากโปรเจกต์ PHP เดิม
supabase/functions/notify-ticket-event/{index.ts, process.ts, process.test.ts, email.ts}
supabase/functions/admin-users/{index.ts, handler.ts, handler.test.ts}
apps/web/app/login/page.tsx, apps/web/app/(app)/{layout.tsx, tickets, tickets/new, tickets/[id]}  # (app) = route group ของหน้าที่ต้องล็อกอิน
apps/web/app/(app)/admin/{users, lists, equipment, reports}/page.tsx
apps/web/components/{TicketForm.tsx, TicketTable.tsx, StatusActions.tsx, CommentList.tsx}
apps/mobile/app/{_layout.tsx, index.tsx, (auth)/login.tsx, (tabs)/_layout.tsx, (tabs)/tickets.tsx, tickets/new.tsx, tickets/[id].tsx}
apps/mobile/lib/{supabase.ts, encryptedStorage.ts, env.ts, crypto.ts, photos.ts, useTicketSubmit.ts, push.ts}
apps/mobile/test/*.test.tsx                                      # ไม่อยู่ใน app/ เพราะทุกไฟล์ใน app/ เป็น route
e2e/smoke.spec.ts
```

---

### Task 1: โครง monorepo และกฎสถานะ (`packages/core/src/status.ts`)

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `packages/core/package.json`, `packages/core/src/status.ts`, `packages/core/src/index.ts`
- Test: `packages/core/test/status.test.ts`

**Interfaces:**
- Consumes: —
- Produces:
  - `type Role = 'reporter' | 'technician' | 'admin'`
  - `type TicketStatus = 'new' | 'assigned' | 'in_progress' | 'done' | 'closed' | 'cancelled'`
  - `const TRANSITIONS: ReadonlyArray<{ from: TicketStatus; to: TicketStatus; role: Role }>`
  - `canTransition(from: TicketStatus, to: TicketStatus, role: Role): boolean`
  - `nextStatuses(from: TicketStatus, role: Role): TicketStatus[]`
  - `canReassign(status: TicketStatus, role: Role): boolean` — `true` เมื่อ `status` เป็น `assigned` หรือ `in_progress` และ `role` เป็น `technician` หรือ `admin` (ส่งต่องานไม่ใช่การเปลี่ยนสถานะ จึงไม่อยู่ใน `TRANSITIONS`)

ตาราง `TRANSITIONS` (ค่าจริงที่ต้องใช้ — Task 4 seed ตารางเดียวกันลงฐานข้อมูล):

| from | to | role |
|---|---|---|
| new | assigned | admin, technician (รับงานให้ตัวเองเท่านั้น) |
| new | cancelled | reporter, admin |
| assigned | in_progress | technician, admin |
| assigned | cancelled | admin |
| in_progress | done | technician, admin |
| done | closed | reporter, admin |
| done | in_progress | reporter, admin (เปิดงานซ้ำ) |

ความเป็นเจ้าของ (reporter ต้องเป็นเจ้าของใบ, technician ต้องเป็นผู้ถูกมอบหมาย, technician รับงาน `new` ได้แค่ให้ตัวเอง) ตรวจที่ฐานข้อมูลใน Task 4 ไม่ตรวจที่นี่

- [x] **Step 1: เขียนเทสต์ที่ล้มเหลว** ใน `status.test.ts`:

```ts
test('admin assigns a new ticket', () => expect(canTransition('new', 'assigned', 'admin')).toBe(true));
test('reporter cannot assign', () => expect(canTransition('new', 'assigned', 'reporter')).toBe(false));
test('technician cannot close', () => expect(canTransition('done', 'closed', 'technician')).toBe(false));
test('closed and cancelled are terminal', () => {
  expect(nextStatuses('closed', 'admin')).toEqual([]);
  expect(nextStatuses('cancelled', 'admin')).toEqual([]);
});
test('reporter can reopen a done ticket', () => expect(nextStatuses('done', 'reporter')).toEqual(['closed', 'in_progress']));
test('technician can take a new ticket', () => expect(nextStatuses('new', 'technician')).toEqual(['assigned']));
test('only staff can reassign, and only while assigned or in progress', () => {
  expect(canReassign('in_progress', 'technician')).toBe(true);
  expect(canReassign('in_progress', 'reporter')).toBe(false);
  expect(canReassign('done', 'admin')).toBe(false);
});
```

- [x] **Step 2: ตั้งค่า workspace (pnpm, TypeScript strict, Vitest) แล้วรัน** `pnpm --filter @repair/core test` — คาดว่า FAIL เพราะ `canTransition` ยังไม่มี
- [x] **Step 3: เขียน `TRANSITIONS`, `canTransition`, `nextStatuses`** ใน `status.ts` ตามตารางข้างบน (`nextStatuses` คืนตามลำดับในตาราง)
- [x] **Step 4: รัน** `pnpm --filter @repair/core test` — คาดว่า PASS
- [x] **Step 5: Commit**

```bash
git add . && git commit -m "feat(core): monorepo scaffold and ticket status machine"
```

---

### Task 2: Validation ใบแจ้งซ่อม (`packages/core/src/ticket.ts`)

**Files:**
- Create: `packages/core/src/ticket.ts`
- Modify: `packages/core/src/index.ts` (export เพิ่ม)
- Test: `packages/core/test/ticket.test.ts`

**Interfaces:**
- Consumes: `TicketStatus` จาก Task 1
- Produces:
  - `const PRIORITIES = ['low','normal','urgent'] as const; type Priority`
  - `createTicketSchema` (zod) → `type CreateTicketInput = { title: string; description: string; categoryId: number; priority: Priority; location: string; equipmentId: number | null; clientRequestId: string }` (`categoryId` จำนวนเต็มบวก, `equipmentId` ไม่ส่ง = `null`)
  - `type Ticket = { id: string; ticketNo: string; title: string; description: string; categoryId: number; equipmentId: number | null; priority: Priority; location: string; status: TicketStatus; reporterId: string; assigneeId: string | null; resolution: string | null; resolvedAt: string | null; version: number; createdAt: string; updatedAt: string }`
  - `resolutionSchema` — 1–1000 code point หลัง trim, ข้อความผิดพลาด "กรุณากรอกวิธีแก้ไข"
  - หมวดไม่ใช่ค่าคงที่ใน core อีกต่อไป (อ่านจากตาราง `categories`)

- [x] **Step 1: เขียนเทสต์ที่ล้มเหลว** (ครอบ Review Focus ข้อ 5):

```ts
const base = { title: 'แอร์ไม่เย็น', description: 'ห้องประชุม 2 แอร์ไม่เย็นตั้งแต่เช้า', categoryId: 3, location: 'ตึก A ชั้น 3', clientRequestId: crypto.randomUUID() };
test('priority defaults to normal', () => expect(createTicketSchema.parse(base).priority).toBe('normal'));
test('whitespace-only title is rejected', () => expect(createTicketSchema.safeParse({ ...base, title: '   ' }).success).toBe(false));
test('title is trimmed', () => expect(createTicketSchema.parse({ ...base, title: '  แอร์เสีย  ' }).title).toBe('แอร์เสีย'));
test('description counts code points: 2000 ok, 2001 rejected', () => {
  expect(createTicketSchema.safeParse({ ...base, description: '😀'.repeat(2000) }).success).toBe(true);
  expect(createTicketSchema.safeParse({ ...base, description: '😀'.repeat(2001) }).success).toBe(false);
});
test('Thai text with stacked vowels/tone marks is accepted', () => expect(createTicketSchema.safeParse({ ...base, title: 'น้ำรั่วที่ฝ้าเพดาน' }).success).toBe(true));
test('clientRequestId must be a uuid', () => expect(createTicketSchema.safeParse({ ...base, clientRequestId: 'abc' }).success).toBe(false));
test('equipmentId defaults to null; categoryId must be a positive integer', () => {
  expect(createTicketSchema.parse(base).equipmentId).toBeNull();
  expect(createTicketSchema.safeParse({ ...base, categoryId: 0 }).success).toBe(false);
});
test('whitespace-only resolution is rejected', () => expect(resolutionSchema.safeParse('   ').success).toBe(false));
```

- [x] **Step 2: รัน** `pnpm --filter @repair/core test ticket` — คาดว่า FAIL
- [x] **Step 3: เขียน `createTicketSchema` และ type ข้างบน** ใน `ticket.ts` — trim ก่อนนับ, นับความยาวด้วย `[...s].length`, ข้อความผิดพลาดเป็นภาษาไทย (เช่น "กรุณากรอกหัวข้อ")
- [x] **Step 4: รันเทสต์ซ้ำ** — คาดว่า PASS
- [x] **Step 5: Commit** `git commit -m "feat(core): ticket schema and types"`

---

### Task 3: ฐานข้อมูล, เลขใบ, RLS (`supabase/migrations/0001_schema.sql`, `0002_rls.sql`)

**Files:**
- Create: `supabase/migrations/0001_schema.sql`, `supabase/migrations/0002_rls.sql`
- Test: `supabase/tests/ticket_no.sql`, `supabase/tests/rls.sql`

**Interfaces:**
- Consumes: ชื่อสถานะ/ความเร่งด่วนจาก Task 1–2 (สร้างเป็น enum ชื่อเดียวกัน)
- Produces (เทียบ ER):

| ER | ตาราง Supabase |
|---|---|
| แผนก | `departments(id int identity, name, is_active default true)` |
| ผู้ใช้งาน | `auth.users` (อีเมล, รหัสผ่าน) + `profiles(id uuid → auth.users, department_id, display_name, role, is_active default true, expo_push_token, created_at)` |
| หมวดหมู่ | `categories(id int identity, name, sort_order, is_active default true)` |
| อุปกรณ์ | `equipment(id int identity, asset_tag unique, name, serial_no, department_id, install_location, status equipment_status default 'active')` |
| ใบแจ้งปัญหา | `tickets(id uuid, ticket_no unique, client_request_id unique, title, description, category_id, equipment_id null, priority, location, status default 'new', reporter_id, assignee_id, resolution, resolved_at, version int default 1, created_at, updated_at)` |
| ประวัติการแจ้ง | `ticket_events(id, ticket_id, actor_id, action, from_status, to_status, detail, created_at)` — `action`: `created`, `status`, `assigned`, `reassigned`, `comment` |
| ความคิดเห็น | `ticket_comments(id, ticket_id, author_id, body, created_at)` |
| ไฟล์แนบ | `ticket_attachments(id, ticket_id, uploader_id, file_name, storage_path, created_at)` |

  - PK ของ ER เป็น int; `tickets` และ `profiles` ใช้ uuid (ลิงก์ `/tickets/{id}`, path รูป และ `auth.users.id`) ส่วนตาราง lookup ใช้ int ตาม ER
  - `current_app_role()` (security definer) คืนบทบาทของ `auth.uid()` เฉพาะเมื่อ `is_active` ไม่งั้นคืน `null` — ทุก policy ใช้ฟังก์ชันนี้ บัญชีที่ปิดใช้งานจึงเห็น 0 แถว
  - `generate_ticket_no(at timestamptz) returns text` (trigger `before insert` บน `tickets` เรียกด้วย `now()`)
  - bucket `ticket-photos` (private), path `{ticket_id}/{uuid}.{ext}`
  - นโยบาย RLS: reporter เห็น/สร้างเฉพาะใบของตน; technician เห็นใบที่ `assignee_id = auth.uid()` และใบ `status = 'new'` ทุกใบ (คิวรอรับงาน); admin เห็นทั้งหมด; view `technician_options(id, display_name)` ให้ technician/admin อ่านรายชื่อช่างที่ active (ใช้ตอนมอบหมาย/ส่งต่อ); ความคิดเห็นและรูปเห็นได้ตามสิทธิ์ของใบแม่
  - `departments`, `categories`, `equipment`: ผู้ล็อกอินอ่านได้ (ผู้ที่ไม่ใช่ admin เห็นเฉพาะ `is_active` / ไม่ `retired`), เขียนได้เฉพาะ admin
  - `profiles`: อ่านแถวตัวเองได้, admin อ่านทั้งหมด; ชื่อของคนอื่นบนใบอ่านผ่าน view `ticket_people(id, display_name)` ตามสิทธิ์ของใบ; ผู้ใช้แก้ได้แค่ `expo_push_token` ของตัวเอง
  - trigger `enforce_photo_limit` (เกิน 5 รูปต่อใบ → exception `photo_limit`)

- [x] **Step 1: เขียนเทสต์ pgTAP ที่ล้มเหลว**
  - `ticket_no.sql`: `generate_ticket_no('2026-11-30T17:30:00Z')` = `'RQ-2612-0001'` (เวลาไทยข้ามเป็น 1 ธ.ค. แล้ว); เรียกซ้ำเดือนเดียวกัน = `'RQ-2612-0002'`; `'2026-11-30T16:59:00Z'` = `'RQ-2611-0001'`
  - `rls.sql` (ครอบ Review Focus ข้อ 3): ผู้ใช้ A เลือกใบของ B → `is_empty`; technician เห็นเฉพาะใบที่ถูกมอบหมาย; admin เห็นครบ; insert `client_request_id` ซ้ำ → `throws_ok '23505'`; insert รูปที่ 6 → `throws_ok 'photo_limit'`; reporter `update tickets set status = 'closed'` ตรง ๆ → `throws_ok '42501'` (ไม่มีสิทธิ์ update เลย) และ admin ยังเห็นสถานะเป็น `new`; technician เห็นใบ `new` ของทุกคน แต่ไม่เห็นใบที่มอบหมายให้ช่างคนอื่นแล้ว; reporter select `technician_options` → `is_empty`; reporter insert `categories` → ถูกปฏิเสธ; บัญชีที่ `is_active = false` select `tickets` → `is_empty`; ใบที่อ้าง `equipment_id` ที่ไม่มีจริง → `throws_ok '23503'`
- [x] **Step 2: รัน** `supabase test db` — คาดว่า FAIL
- [x] **Step 3: เขียน migration สองไฟล์** ตาม Interfaces; `generate_ticket_no` ใช้ตาราง `ticket_counters(ym text primary key, last int)` กับ `insert … on conflict do update … returning` เพื่อกันเลขซ้ำเมื่อสร้างพร้อมกัน; ไม่ให้ role `authenticated` มีสิทธิ์ `update` ตรงบน `tickets.status/assignee_id/version` (ต้องผ่าน RPC ใน Task 4)
- [x] **Step 4: รัน** `supabase test db` — คาดว่า PASS
- [x] **Step 5: Commit** `git commit -m "feat(db): schema, ticket numbering and RLS"`

---

### Task 4: RPC เปลี่ยนสถานะ (`supabase/migrations/0003_transition.sql`)

**Files:**
- Create: `supabase/migrations/0003_transition.sql`
- Test: `supabase/tests/transition.sql`, `packages/core/test/parity.db.test.ts`

**Interfaces:**
- Consumes: ตารางจาก Task 3, `TRANSITIONS` จาก Task 1
- Produces:
  - ตาราง `status_transitions(from_status, to_status, role)` seed ค่าเดียวกับ `TRANSITIONS` ทุกแถว
  - `transition_ticket(p_ticket_id uuid, p_to ticket_status, p_expected_version int, p_assignee uuid default null, p_resolution text default null) returns tickets`
  - exception code: `version_conflict`, `forbidden_transition`, `assignee_required` (เมื่อ `new → assigned` ไม่ส่ง `p_assignee` หรือผู้ใช้นั้นไม่ใช่ `technician` ที่ active), `resolution_required` (เมื่อ `in_progress → done` ไม่ส่ง `p_resolution` หรือเป็นช่องว่างล้วน)
  - `→ done`: ตั้ง `resolution` และ `resolved_at = now()`; `done → in_progress` (เปิดซ้ำ): ล้าง `resolved_at` และเก็บ `resolution` เดิมไว้ใน `ticket_events.detail`
  - ถ้าใบมี `equipment_id`: `→ in_progress` ตั้ง `equipment.status = 'under_repair'`, `→ done` ตั้งกลับเป็น `'active'` ใน transaction เดียวกัน
  - technician เรียก `new → assigned` ได้เฉพาะเมื่อ `p_assignee = auth.uid()` ไม่งั้น `forbidden_transition`
  - ทุกครั้งที่สำเร็จ: `version = version + 1`, แทรกแถวใน `ticket_events` (`action = 'status'` หรือ `'assigned'`)
  - `reassign_ticket(p_ticket_id uuid, p_expected_version int, p_assignee uuid, p_reason text) returns tickets` (security definer): ผู้เรียกต้องเป็นช่างผู้ถูกมอบหมายของใบหรือ admin, ใบต้องอยู่ `assigned`/`in_progress`, ผู้รับต้องเป็น technician ที่ active และไม่ใช่คนเดิม; ตั้ง `assignee_id`, `status = 'assigned'`, `version + 1`, แทรก `ticket_events(action = 'reassigned', to_status = 'assigned', detail = p_reason)`; exception: `version_conflict`, `forbidden_transition`, `assignee_required`, `reason_required` (เหตุผลว่าง)

- [x] **Step 1: เขียนเทสต์ที่ล้มเหลว**
  - `transition.sql`: admin `new → assigned` พร้อม technician สำเร็จ และ `version` เป็น 2; เรียกซ้ำด้วย `p_expected_version = 1` → `throws_ok 'version_conflict'` (Review Focus ข้อ 2); reporter เรียก `new → assigned` → `'forbidden_transition'`; reporter เรียก `done → closed` บนใบของคนอื่น → `'forbidden_transition'`; technician ที่ไม่ใช่ผู้ถูกมอบหมายเรียก `assigned → in_progress` → `'forbidden_transition'`; `new → assigned` ไม่ส่ง assignee → `'assignee_required'`; `in_progress → done` ไม่ส่ง resolution → `'resolution_required'`; หลัง `done` ค่า `resolved_at` ไม่เป็น null และเปิดซ้ำแล้วเป็น null; อุปกรณ์ของใบเป็น `under_repair` ระหว่าง `in_progress`; technician รับใบ `new` ให้ตัวเองสำเร็จ แต่รับให้ช่างคนอื่น → `'forbidden_transition'`; `reassign_ticket` โดยช่างผู้ถูกมอบหมายสำเร็จและ `assignee_id` เป็นคนใหม่, ไม่มีเหตุผล → `'reason_required'`, ช่างที่ไม่ใช่ผู้ถูกมอบหมาย → `'forbidden_transition'`, บนใบ `done` → `'forbidden_transition'`
  - `parity.db.test.ts`: อ่านตาราง `status_transitions` จาก Supabase local แล้วยืนยันว่าทุก `(from, to, role)` ตรงกับ `TRANSITIONS` เป๊ะ (ไม่ขาดไม่เกิน)
- [x] **Step 2: รัน** `corepack pnpm test:db` (= `supabase test db` แล้ว `corepack pnpm --filter @repair/core test:db`) — คาดว่า FAIL
- [x] **Step 3: เขียน `transition_ticket`** เป็น `security definer`, ล็อกใบด้วย `select … for update` แล้วเทียบ `version` กับ `p_expected_version` (ไม่ตรง → `version_conflict`), ตรวจสิทธิ์จาก `status_transitions` + ความเป็นเจ้าของ
- [x] **Step 4: รัน** `corepack pnpm test:db` **ซ้ำ** — คาดว่า PASS
- [x] **Step 5: Commit** `git commit -m "feat(db): transition_ticket rpc with optimistic locking"`

---

### Task 5: แพ็กเกจ API (`packages/api`)

**Files:**
- Create: `packages/api/src/{client.ts, rows.ts, postgrest.ts, tickets.ts, photos.ts, comments.ts, lookups.ts, errors.ts, index.ts}`, `packages/api/src/database.types.ts` (gen ด้วย `corepack pnpm gen:types`), `supabase/migrations/0004_photo_owner_delete.sql` (ให้ผู้อัปโหลดลบไฟล์ของตัวเองที่ยังไม่ผูกกับ `ticket_attachments` ได้ เพื่อเก็บกวาดเมื่อ insert ล้มเหลว)
- Modify: `packages/core/src/ticket.ts` (เพิ่ม `commentSchema`)
- Test: `packages/api/test/{tickets,photos,comments,lookups}.test.ts`, `packages/api/test/helpers.ts`, `supabase/tests/photo_delete.sql`, `packages/core/test/ticket.test.ts`

**Interfaces:**
- Consumes: `CreateTicketInput`, `Ticket`, `TicketStatus` (core); RPC/ตารางจาก Task 3–4
- Produces:
  - `type Db = SupabaseClient<Database>`
  - `createTicket(db: Db, input: CreateTicketInput): Promise<Ticket>` — idempotent ตาม `clientRequestId`
  - `listTickets(db: Db, f: { status?: TicketStatus; limit?: number; cursor?: string }): Promise<{ items: Ticket[]; nextCursor: string | null }>` (เรียงใหม่สุดก่อน, `limit` ค่าเริ่มต้น 20)
  - `getTicket(db: Db, id: string): Promise<TicketDetail | null>` โดย `TicketDetail = Ticket & { photos: { id: number; url: string }[]; comments: Comment[]; events: TicketEvent[] }` (url เป็น signed URL อายุ 1 ชั่วโมง; คืน `null` เมื่อไม่มีใบนั้นหรือมองไม่เห็น เพราะ RLS ทำให้สองกรณีเหมือนกัน; comments/events เรียงเก่าสุดก่อน)
  - `transitionTicket(db: Db, a: { ticketId: string; to: TicketStatus; expectedVersion: number; assigneeId?: string; resolution?: string }): Promise<Ticket>`
  - `addComment(db: Db, ticketId: string, body: string): Promise<Comment>` (ตรวจด้วย `commentSchema` ของ core: 1–1000 ตัวอักษรหลัง trim)
  - `attachPhoto(db: Db, ticketId: string, file: { data: Blob | ArrayBuffer; mime: string; size: number; name: string }): Promise<{ id: number }>` (เขียน `ticket_attachments` พร้อม `uploader_id` และ `file_name`; ถ้า insert ล้มเหลวหลังอัปโหลด จะลบไฟล์ที่อัปโหลดทิ้งก่อนโยน error)
  - `reassignTicket(db: Db, a: { ticketId: string; expectedVersion: number; assigneeId: string; reason: string }): Promise<Ticket>`
  - `lookups.ts`: `listCategories(db)`, `listDepartments(db)`, `listEquipment(db, { q?: string })` (ค้น `asset_tag`/`name` แบบไม่สนตัวพิมพ์ด้วย `imatch` ที่ escape regex แล้ว เพราะ PostgREST แปลง `*` ใน `ilike` เป็น `%` เสมอ จึงค้น `*` ตามตัวอักษรไม่ได้; ไม่เกิน 20 แถว), `listTechnicians(db)` (จาก `technician_options`)
  - error class: `VersionConflictError`, `ForbiddenTransitionError`, `AssigneeRequiredError`, `ResolutionRequiredError`, `ReasonRequiredError`, `PhotoLimitError`, `PhotoInvalidError` (`reason: 'mime' | 'size'`) แปลงจากข้อความ exception ผ่านตารางเดียวใน `errors.ts`; ข้อมูลผิดรูปแบบ (`createTicketSchema`, `resolutionSchema`, `commentSchema`) โยน `ZodError` ที่มีข้อความไทย

- [x] **Step 1: เขียนเทสต์ที่ล้มเหลว** (รันกับ Supabase local ด้วยผู้ใช้ทดสอบสามบทบาท):

```ts
test('createTicket twice with same clientRequestId returns the same ticket', async () => {
  const a = await createTicket(reporterDb, input);
  const b = await createTicket(reporterDb, input);
  expect(b.id).toBe(a.id);
  expect((await listTickets(reporterDb, {})).items).toHaveLength(1);
});
test('stale expectedVersion throws VersionConflictError', async () => {
  await transitionTicket(adminDb, { ticketId, to: 'assigned', expectedVersion: 1, assigneeId: techId });
  await expect(transitionTicket(adminDb, { ticketId, to: 'cancelled', expectedVersion: 1 })).rejects.toBeInstanceOf(VersionConflictError);
});
test('6th photo throws PhotoLimitError', /* attach 5 then 6th */);
test('6 MB or image/gif photo throws PhotoInvalidError before any upload', /* … */);
test('whitespace-only comment is rejected', /* … */);
test('listCategories for a reporter hides inactive categories', /* … */);
```

เพิ่มเติม: error ของ transition แต่ละแบบได้ class ที่ถูก, reporter เปิดใบของ reporter อื่นได้ `null`, signed URL โหลดได้จริง (200), แบ่งหน้าครบทุกแถวไม่ซ้ำ, ค้นอุปกรณ์ด้วย `,` `%` `_` `*` แล้วตรงตามตัวอักษร, reporter แนบรูปในใบของคนอื่นไม่ได้, อัปโหลดที่ insert ล้มเหลว (สองคำขอพร้อมกันตอนมี 4 รูป) ไม่เหลือไฟล์ค้าง, และ pgTAP `photo_delete.sql` สำหรับ policy ลบไฟล์

- [x] **Step 2: รัน** `corepack pnpm --filter @repair/api test:db` — คาดว่า FAIL (แพ็กเกจนี้ไม่มีสคริปต์ `test` เพราะทุกเทสต์ต้องใช้ DB; `corepack pnpm test:db` ที่ root รันให้ด้วย)
- [x] **Step 3: เขียนฟังก์ชันตาม Interfaces** — `createTicket` ใช้ `upsert(..., { onConflict: 'client_request_id', ignoreDuplicates: true })` แล้ว select กลับด้วย `client_request_id`; `attachPhoto` ตรวจ mime/ขนาดฝั่ง client ก่อนเรียกเครือข่าย นับรูปเดิมก่อนอัปโหลด และทุกฟังก์ชันแปลง exception ผ่าน `throwDbError`
- [x] **Step 4: รันเทสต์ซ้ำ** — คาดว่า PASS (`corepack pnpm test:db`, `corepack pnpm test`, `corepack pnpm typecheck`, `corepack pnpm exec supabase db lint --level warning`)
- [x] **Step 5: Commit** `git commit -m "feat(api): ticket, photo and comment functions"`

---

### Task 6: เว็บ — ล็อกอิน, แจ้งซ่อม, รายการใบของฉัน

**Files:**
- Create: `apps/web/app/{layout.tsx, globals.css}`, `apps/web/app/login/page.tsx`, `apps/web/app/tickets/{layout.tsx, page.tsx}`, `apps/web/app/tickets/new/page.tsx`, `apps/web/components/{TicketForm.tsx, TicketTable.tsx, LoginForm.tsx, SignOutButton.tsx}`, `apps/web/lib/{env.ts, supabase-server.ts, supabase-browser.ts}`, `apps/web/middleware.ts`, `apps/web/.env.example`, `packages/core/src/display.ts`, `supabase/seed.sql`
- Modify: `packages/api/src/lookups.ts` (`listEquipment` คืน `installLocation`, เพิ่ม `getProfile` สำหรับชื่อบน header), `packages/core/src/ticket.ts` (ค่าคงที่รูป `MAX_PHOTOS`, `MAX_PHOTO_BYTES`, `PHOTO_MIME_TYPES` ที่ api ใช้ร่วม)
- Test: `apps/web/components/{TicketForm.test.tsx, LoginForm.test.tsx}`, `packages/core/test/display.test.ts`, `packages/api/test/lookups.test.ts`

- [x] **Step 0: seed ข้อมูล dev** `supabase/seed.sql` (โหลดโดย `supabase db reset` เท่านั้น; ย้ายมาจาก Task 12) คัดจาก `Repair System/database/seed.sql`:
  - `departments`: 7 แผนก (ใช้ `name_th`)
  - ผู้ใช้ 10 คน (อีเมล `@helpdesk.test` ชุดเดิม): insert `auth.users` + `auth.identities` ด้วย `crypt('helpdesk-dev', gen_salt('bf'))` และ uuid คงที่ `5eed0000-0000-0000-0000-0000000000NN` (ไม่ใช้ `00000000-…` เพราะ pgTAP ใช้ช่วงนั้นอยู่) แล้ว insert `profiles` ด้วยชื่อ บทบาทที่แมปแล้ว (admin 1, technician 3, reporter 6) และแผนก; รหัสผ่าน dev เขียนไว้หัว `seed.sql` และ `AGENTS.md`
  - `categories`: ไฟฟ้า, ประปา, เครื่องปรับอากาศ, เฟอร์นิเจอร์, เครือข่าย (sort 1–5), อื่น ๆ (99); `equipment`: ตัวอย่าง 6 รายการกระจายแผนก
  - ไม่ระบุ id ของ identity column เอง เพื่อให้แถวที่เทสต์ insert ทีหลังไม่ชน
  - ไม่นำ `branches`, `notifications`, `login_attempts`, การตั้งค่าธีม/ภาษา หรือใบงานจาก `tests/fixtures.sql` มา

**Interfaces:**
- Consumes: `createTicket`, `attachPhoto`, `listTickets`, `createTicketSchema`
- Produces:
  - `<TicketForm categories={Category[]} />` (หน้า server ส่งฟังก์ชันให้ client component ไม่ได้ ฟอร์มจึงไป `/tickets` เองเมื่อสำเร็จครบ แทน `onSubmitted`)
  - `<TicketTable items={Ticket[]} />`
  - `STATUS_LABELS`, `PRIORITY_LABELS`, `formatThaiDateTime(iso)` ใน `@repair/core` (มือถือใช้ร่วม)
  - เส้นทาง `/login`, `/tickets`, `/tickets/new` (ผู้ไม่ล็อกอินถูก redirect ไป `/login` ผ่าน middleware; `/` และ `/login` ของคนที่ล็อกอินแล้วไป `/tickets`)

- [x] **Step 1: เขียนเทสต์ที่ล้มเหลว** ด้วย Testing Library โดย mock `@repair/api` (เพิ่มจากสามข้อด้านล่าง: เลือกอุปกรณ์แล้วเติมสถานที่, รูปที่ 6 ถูกปฏิเสธด้วย "แนบรูปได้ไม่เกิน 5 รูป", `createTicket` ล้มแล้วข้อความที่พิมพ์ยังอยู่และส่งใหม่ใช้ `clientRequestId` เดิม, login ผิดแสดง "อีเมลหรือรหัสผ่านไม่ถูกต้อง"):

```tsx
test('shows Thai validation message for empty title and does not call createTicket', /* กดส่งว่าง ๆ → เห็น "กรุณากรอกหัวข้อ" */);
test('double click on submit calls createTicket once and reuses the same clientRequestId on retry', /* … */);
test('photo upload failure keeps the ticket and shows retry button', async () => {
  // createTicket resolves, attachPhoto rejects
  // expect: ข้อความ "สร้างใบแจ้งซ่อมแล้ว แต่อัปโหลดรูปไม่สำเร็จ" + ปุ่ม "ลองอัปโหลดรูปอีกครั้ง"
  // คลิกปุ่ม → attachPhoto ถูกเรียกอีก, createTicket ไม่ถูกเรียกซ้ำ
});
```

- [x] **Step 2: รัน** `pnpm --filter web test` — คาดว่า FAIL
- [x] **Step 3: เขียน `TicketForm`** — หมวดเป็น dropdown จาก `listCategories`; ช่องอุปกรณ์ (ไม่บังคับ) ค้นด้วยรหัสทรัพย์สิน/ชื่อผ่าน `listEquipment` เลือกแล้วเติม `location` จาก `install_location` ให้ (แก้ต่อได้); สร้าง `clientRequestId` ครั้งเดียวต่อฟอร์ม (`useRef`), ปิดปุ่มระหว่างส่ง, อัปโหลดรูปหลัง `createTicket` สำเร็จแล้วเท่านั้น, เก็บรูปที่ยังอัปโหลดไม่สำเร็จไว้ใน state ให้ลองใหม่ได้; เขียนหน้า login (อีเมล+รหัสผ่าน; ผิดแสดง "อีเมลหรือรหัสผ่านไม่ถูกต้อง" ไม่บอกว่าผิดช่องไหน), `/tickets`, `/tickets/new`
- [x] **Step 4: รัน** `pnpm --filter web test` — คาดว่า PASS; แล้ว `pnpm --filter web build` และเปิด dev server ตรวจจริงว่า `/login` แสดงผลและ `/tickets` ของคนไม่ล็อกอินถูกส่งไป `/login`
- [x] **Step 5: Commit** `git commit -m "feat(web): login, create ticket and my tickets"`

---

### Task 7: เว็บ — รายละเอียดใบ, แดชบอร์ดแอดมิน/ช่าง, เปลี่ยนสถานะ

**Files:**
- Create: `packages/core/src/actions.ts`, `apps/web/app/(app)/tickets/[id]/{page.tsx, not-found.tsx}`, `apps/web/components/{StatusActions.tsx, CommentList.tsx}`, `apps/web/lib/session.ts`
- Modify: ย้าย `apps/web/app/tickets/` ไปไว้ใต้ route group `apps/web/app/(app)/` และย้าย header จาก `tickets/layout.tsx` เป็น `(app)/layout.tsx` ให้หน้า `/admin` ของ Task 7.5 ใช้ร่วม (URL ไม่เปลี่ยน); `apps/web/app/(app)/tickets/page.tsx` (admin เห็นทุกใบพร้อมตัวกรองสถานะ `?status=`, technician มีแท็บ "งานของฉัน" (ค่าเริ่มต้น) และ "คิวใบใหม่" `?tab=queue`; ตัวกรองอยู่ในหน้า ไม่ใช่ใน `TicketTable`); `packages/core/src/display.ts` (`EVENT_LABELS`, `eventLabel`); `packages/api/src/tickets.ts` (`listTickets` กรอง `assigneeId`; `getTicket` คืน `categoryName`, `equipment`, `people` (ชื่อจาก view `ticket_people`) และคืน `null` เมื่อ id ไม่ใช่ uuid)
- Test: `packages/core/test/{actions.test.ts, display.test.ts}`, `apps/web/components/{StatusActions.test.tsx, CommentList.test.tsx}`, `packages/api/test/tickets.test.ts`

**Interfaces:**
- Consumes: `getTicket`, `listTickets`, `listTechnicians`, `transitionTicket`, `reassignTicket`, `addComment`, `nextStatuses`, `canReassign`, `resolutionSchema`, `commentSchema`, `VersionConflictError`, `ForbiddenTransitionError`
- Produces:
  - `ticketActions(ticket: Pick<Ticket, 'status' | 'reporterId' | 'assigneeId'>, user: { id; role }): TicketAction[]` ใน `@repair/core` (มือถือ Task 11 ใช้ร่วม) — เริ่มจาก `nextStatuses(status, role)` แล้วใช้กฎเจ้าของเดียวกับฐานข้อมูล: reporter ต้องเป็นผู้แจ้ง; technician ต้องเป็นผู้ถูกมอบหมาย ยกเว้นใบ `new` ที่ได้ "รับงาน"; admin ได้ทุกปุ่มและได้ "มอบหมายช่าง" (`needs: 'assignee'`); เพิ่ม "ส่งต่อช่างคนอื่น" เมื่อ `canReassign` และเป็น admin หรือผู้ถูกมอบหมาย; ป้ายปุ่มอยู่ในตารางเดียวตาม `${from}>${to}` ("เสร็จงาน" มี `needs: 'resolution'`) ฐานข้อมูลยังเป็นผู้ตัดสิน ฟังก์ชันนี้แค่ซ่อนปุ่มที่จะถูกปฏิเสธ
  - `<StatusActions ticket={Ticket} user={{ id: string; role: Role }} technicians={Technician[]} />` — แสดงปุ่มจาก `ticketActions`; แผงเป็น state machine `idle | assign | done | reassign | cancel | conflict` + `pending` + ข้อความ error; ส่ง `expectedVersion = ticket.version` ทุกครั้ง; ปุ่มทั้งหมดปิดระหว่างรอผล; "มอบหมายช่าง" เปิดตัวเลือกช่าง; "รับงาน" ส่ง `assigneeId` = ตัวเอง; "ส่งต่อช่างคนอื่น" เปิดตัวเลือกช่าง (ไม่รวมคนปัจจุบัน) + ช่องเหตุผลบังคับ ("กรุณากรอกเหตุผล"); "ยกเลิกใบแจ้ง" ถามยืนยันในหน้า (ไม่ใช้ `window.confirm`); สำเร็จแล้ว `router.refresh()` (หน้า server ส่ง `onChanged` ให้ client component ไม่ได้ เหตุผลเดียวกับ `TicketForm`) ยกเว้นช่างที่ส่งต่องานซึ่งมองไม่เห็นใบนั้นแล้ว จึงไป `/tickets`; หน้า detail ใส่ `key={ticket.version}` ให้แผงเริ่มใหม่เมื่อข้อมูลใหม่มาถึง
  - `<CommentList ticketId comments people />` — เรียงเก่าไปใหม่ พร้อมชื่อผู้เขียนและวันที่ไทย; ฟอร์มตรวจด้วย `commentSchema` ส่งสำเร็จแล้วล้างช่องและ `router.refresh()`

- [x] **Step 1: เขียนเทสต์ที่ล้มเหลว** (นอกจากห้าข้อด้านล่าง: "รับงาน" ส่ง `assigneeId` ของตัวเองและ `expectedVersion`, "ยกเลิกใบแจ้ง" ต้องผ่านขั้นยืนยัน, ปุ่มปิดระหว่างรอผล, `ForbiddenTransitionError` แสดง "คุณไม่มีสิทธิ์ทำรายการนี้", error อื่นแสดง "ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง", ช่างที่ส่งต่องานกลับไป `/tickets`; `actions.test.ts` สำหรับ `ticketActions`; `CommentList.test.tsx`: ความคิดเห็นว่างแสดงข้อความไทยและไม่เรียก `addComment`, ส่งสำเร็จแล้วช่องว่าง):

```tsx
test('reporter on a done ticket sees only "ปิดงาน" and "ขอแก้ไขใหม่"', /* … */);
test('closed ticket renders no action buttons', /* … */);
test('technician on a new ticket sees "รับงาน" and it assigns to themself', /* … */);
test('"ส่งต่อช่างคนอื่น" requires a reason and excludes the current technician from the list', /* … */);
test('VersionConflictError shows "มีผู้อื่นอัปเดตใบนี้แล้ว กรุณาโหลดใหม่" and a reload button, ticket state unchanged', /* … */);
```

- [x] **Step 2: รัน** `pnpm --filter web test StatusActions` — คาดว่า FAIL
- [x] **Step 3: เขียน `StatusActions`, `CommentList` และหน้า detail** — ส่ง `expectedVersion = ticket.version` ทุกครั้ง; ตอนชน version แสดงข้อความพร้อมปุ่ม "โหลดใหม่" ที่เรียก `router.refresh()` ไม่ refetch เงียบ ๆ และใบที่แสดงไม่เปลี่ยนจนกว่าจะกด; ปุ่ม "เสร็จงาน" เปิดช่องกรอกวิธีแก้ไขก่อนส่ง (ตรวจด้วย `resolutionSchema`); หน้า detail (`getTicket` ได้ `null` → `notFound()` หน้า "ไม่พบใบแจ้งซ่อมนี้") แสดงเลขใบ หัวข้อ สถานะ ความเร่งด่วน หมวด อุปกรณ์ สถานที่ รายละเอียด ผู้แจ้ง ช่าง วันที่แจ้ง/อัปเดต วิธีแก้ไขและวันที่แก้ไขเสร็จ รูป (signed URL กดเปิดขนาดเต็ม) ประวัติพร้อมชื่อผู้ทำและรายละเอียด (เหตุผลส่งต่อ, วิธีแก้ไข) และความคิดเห็น
- [x] **Step 4: รันเทสต์ซ้ำ** — คาดว่า PASS (เพิ่มเคส: กด "เสร็จงาน" โดยไม่กรอกวิธีแก้ไข → เห็น "กรุณากรอกวิธีแก้ไข" และไม่เรียก `transitionTicket`)
- [x] **Step 5: Commit** `git commit -m "feat(web): ticket detail, status actions and staff dashboard"`

---

### Task 7.5: เว็บ — หน้า admin (ผู้ใช้, แผนก, หมวด, อุปกรณ์)

**Files:**
- Create: `supabase/migrations/0005_admin.sql`, `supabase/functions/admin-users/{index.ts, handler.ts, deno.json}`, `supabase/templates/invite.html`, `packages/core/src/admin.ts`, `packages/api/src/admin.ts`, `apps/web/app/auth/confirm/route.ts`, `apps/web/app/set-password/page.tsx`, `apps/web/app/(app)/admin/{users,lists,equipment}/page.tsx`, `apps/web/components/{Field,useAction,InviteUserForm,UserRow,LookupRow,EquipmentRow,SetPasswordForm}.tsx`, root `vitest.config.ts` และ `tsconfig.json`
- Modify: `apps/web/middleware.ts` (`/auth/confirm` เปิดให้ผู้ที่ยังไม่เข้าระบบ; ผู้ที่ไม่ใช่ admin เข้า `/admin/*` → redirect `/tickets`), `apps/web/app/(app)/layout.tsx` (ลิงก์ ผู้ใช้ / แผนกและหมวด / อุปกรณ์ เฉพาะ admin), `apps/web/app/login/page.tsx` (`?error=link`), `packages/api/src/lookups.ts`, `packages/core/src/display.ts`, `supabase/config.toml` (template คำเชิญ, `additional_redirect_urls`)
- Test: `supabase/functions/admin-users/handler.test.ts`, `supabase/tests/equipment_status.sql`, `supabase/tests/rls.sql`, `packages/api/test/{admin,lookups,tickets}.test.ts`, `packages/core/test/{admin,display}.test.ts`, `apps/web/components/admin.test.tsx`

**Interfaces:**
- Consumes: ตาราง `profiles`, `departments`, `categories`, `equipment` (Task 3)
- Produces:
  - `0005_admin.sql`: ผู้ใช้ที่ active ทุกคนอ่านแผนก หมวด อุปกรณ์ได้ทุกแถว (ใบเก่ายังแสดงชื่อที่ปิดใช้งานแล้ว) ส่วน picker ซ่อนเองใน `@repair/api`; `sync_equipment_status(p_equipment_id)` (client เรียกไม่ได้) ตั้งอุปกรณ์เป็น `under_repair` เมื่อมีใบ `in_progress` อยู่ ไม่งั้น `active` และไม่แตะ `retired`; `transition_ticket` และ `reassign_ticket` เรียกหลังเปลี่ยนสถานะทุกครั้ง
  - Edge Function `admin-users` (service-role จาก env ของ function เท่านั้น; `verify_jwt` เปิด): body เป็น zod discriminated union ใน core `admin.ts`: `list` → profiles พร้อมอีเมล; `create { email, displayName, role, departmentId }` → `inviteUserByEmail` (redirect `${WEB_BASE_URL}/auth/confirm`) แล้ว upsert `profiles` (ถ้าเขียน profile ไม่ได้ ลบ Auth user ทิ้ง); `update { userId, displayName?, role?, departmentId?, isActive? }` → `isActive` สั่ง `ban_duration` `876000h` / `none` ด้วย
  - กฎใน `handler.ts` (ไม่ import ของ Deno; deps `{ getCaller, listUsers, listProfiles, inviteUser, upsertProfile, updateProfile, setBan, deleteUser }`): ไม่มี token → 401; ไม่ใช่ admin ที่ active → 403 ก่อนเรียก dep อื่น; body ผิด → 400 ข้อความไทยจาก zod; อีเมลที่มีใน Auth แล้ว (ตรวจก่อนเชิญ เพราะ Auth ส่งคำเชิญซ้ำให้อีเมลที่ยังไม่ยืนยันแทนที่จะ error) → 409 "อีเมลนี้มีผู้ใช้แล้ว"; ปิดบัญชีหรือเปลี่ยนบทบาทตัวเอง → 400 "ไม่สามารถปิดบัญชีหรือเปลี่ยนบทบาทของตัวเองได้"
  - รับคำเชิญ: อีเมล (`templates/invite.html`) ลิงก์ไป `/auth/confirm?token_hash=…&type=invite` → `verifyOtp` → `/set-password` (อย่างน้อย 8 ตัว ยืนยันตรงกัน) → `/tickets`; ลิงก์เสีย → `/login?error=link` "ลิงก์ไม่ถูกต้องหรือหมดอายุ"
  - `packages/api/src/admin.ts`: `adminListUsers`, `adminCreateUser`, `adminUpdateUser` เรียก Edge Function (ข้อผิดพลาด → `AdminError` พร้อมข้อความไทย); `saveDepartment`, `saveCategory`, `saveEquipment` เขียนตรงผ่าน RLS (admin เท่านั้น; รหัสทรัพย์สินซ้ำ → `DuplicateAssetTagError`); `listCategories` / `listDepartments` / `listEquipment` ซ่อนรายการที่ปิด/ปลดระวาง เว้นแต่ส่ง `{ includeInactive: true }`
  - `/admin/users`: ตาราง ชื่อ อีเมล บทบาท แผนก สถานะ, ฟอร์มเชิญ, แก้ชื่อ/บทบาท/แผนกรายแถว, ปิดใช้งาน/เปิดใช้งานพร้อมยืนยันในหน้า (แถวของตัวเองไม่มีปุ่มปิดและไม่มีช่องบทบาท); `/admin/lists`: แผนกและหมวด เพิ่ม/เปลี่ยนชื่อ/ลำดับ (หมวด)/ปิด-เปิด ไม่ลบ; `/admin/equipment`: ตาราง + ฟอร์มเพิ่ม/แก้ (รหัสทรัพย์สินซ้ำ → "รหัสทรัพย์สินนี้มีอยู่แล้ว")

- [x] **Step 1: เขียนเทสต์ที่ล้มเหลว**:

```ts
test('non-admin caller gets 403 and no Auth API is called', /* … */);
test('inactive admin caller gets 403', /* … */);
test('admin cannot deactivate their own account (400)', /* … */);
test('duplicate email returns Thai error "อีเมลนี้มีผู้ใช้แล้ว"', /* … */);
test('deactivating a user also bans them in Auth', /* … */);
```

พร้อม pgTAP `equipment_status.sql` (in_progress → ส่งต่อ → active; ยกเลิกหลังส่งต่อยัง active; สองใบบนอุปกรณ์เดียว ปิดใบหนึ่งยัง under_repair; retired คงเดิม) และเทสต์เว็บ (ฟอร์มเชิญตรวจข้อมูลและแสดง 409, แถวตัวเองไม่มีปุ่มปิด, ปิดใช้งานต้องยืนยัน, ปิดหมวดเรียก save ด้วย `isActive: false`, รหัสทรัพย์สินซ้ำ)

- [x] **Step 2: รัน** `corepack pnpm test` และ `corepack pnpm test:db` — คาดว่า FAIL
- [x] **Step 3: เขียน migration, handler, index.ts, admin.ts, หน้ารับคำเชิญ และหน้า admin ทั้งสาม**
- [x] **Step 4: รันเทสต์ซ้ำ** — คาดว่า PASS (`test:db` ต้องให้ function ถูก serve อยู่ ซึ่ง `db:start` ทำให้เอง) และพิสูจน์คำเชิญจริง: เชิญจากหน้า `/admin/users` อ่านอีเมลที่ http://127.0.0.1:54324 เปิดลิงก์ ตั้งรหัสผ่าน แล้วเข้าระบบด้วยรหัสนั้น
- [x] **Step 5: Commit** `fix(db): lookup visibility and derived equipment status` แล้ว `feat(web): admin pages for users, lists and equipment`

---

### Task 7.6: เว็บ — หน้าสรุปรายงานของ admin

**Files:**
- Create: `supabase/migrations/0006_reports.sql`, `apps/web/app/(app)/admin/reports/page.tsx`, `packages/api/src/reports.ts`, `packages/core/src/dates.ts`
- Modify: `packages/api/src/errors.ts` (`forbidden`, `invalid_range`), `apps/web/app/(app)/layout.tsx` (ลิงก์ "รายงาน")
- Test: `supabase/tests/reports.sql`

**Interfaces:**
- Consumes: `tickets`, `categories`, `profiles` (Task 3)
- Produces:
  - `ticket_summary(p_from date, p_to date) returns jsonb` (security definer; ผู้เรียกที่ไม่ใช่ admin active → exception `forbidden`, `p_from > p_to` → `invalid_range`): นับใบที่ `created_at` อยู่ในช่วง (ตามวันเวลา `Asia/Bangkok`, รวมทั้งสองวัน) แยกตามสถานะ (ครบทั้ง 6 สถานะแม้เป็น 0) หมวด และช่าง (ใบที่ยังไม่มอบหมายเป็นแถว `assignee_id: null`) และ `avg_resolve_hours` = ค่าเฉลี่ย `resolved_at - created_at` ของใบที่มี `resolved_at`
  - `getTicketSummary(db, { from: string; to: string })` ใน `reports.ts`
  - `/admin/reports`: เลือกช่วงวันที่ (ค่าเริ่มต้น = เดือนปัจจุบัน) แล้วแสดงตารางตัวเลข ไม่มีกราฟ (ฟอร์ม GET ธรรมดา ช่วงวันที่ไม่ถูกต้องแสดงข้อความภาษาไทยแล้วกลับไปใช้เดือนปัจจุบัน; `bangkokMonthRange` และ `dateRangeSchema` อยู่ใน `packages/core/src/dates.ts`)

- [x] **Step 1: เขียนเทสต์ pgTAP ที่ล้มเหลว** ใน `reports.sql`: seed 3 ใบในช่วงและ 1 ใบนอกช่วง → นับได้ 3; ใบที่สร้าง `2026-11-30T17:30:00Z` นับเป็นวันที่ 1 ธ.ค.; ใบ `done` 2 ใบใช้เวลา 2 และ 4 ชั่วโมง → `avg_resolve_hours = 3`; reporter เรียก → `throws_ok 'forbidden'`
- [x] **Step 2: รัน** `supabase test db` — คาดว่า FAIL
- [x] **Step 3: เขียน `ticket_summary`, `getTicketSummary` และหน้า `/admin/reports`**
- [x] **Step 4: รันซ้ำ** — คาดว่า PASS
- [x] **Step 5: Commit** `git commit -m "feat: admin ticket summary report"`

---

### Task 8: แจ้งเตือน (Edge Function + กฎผู้รับ)

**Files:**
- Create: `packages/core/src/notify.ts`, `supabase/functions/notify-ticket-event/{index.ts, process.ts, deno.json}`, `supabase/migrations/0007_notify.sql`
- Modify: `packages/core/src/index.ts`, `supabase/config.toml` (`verify_jwt = false` ของฟังก์ชันนี้), `supabase/seed.sql` (Vault secrets ของเครื่อง dev), `supabase/functions/.env.example`, `tsconfig.json`
- Test: `packages/core/test/notify.test.ts`, `supabase/functions/notify-ticket-event/process.test.ts` (Vitest ที่ root ครอบ `supabase/functions/**/*.test.ts`), `supabase/tests/notify.sql`

**Interfaces:**
- Consumes: ตาราง `ticket_events`, `profiles.expo_push_token`
- Produces:
  - `recipientsFor(e: { toStatus: TicketStatus; actorId: string | null }, t: { reporterId: string; assigneeId: string | null }, staff: { adminIds: string[]; technicianIds: string[] }): string[]` — ไม่มีรายการซ้ำ และไม่รวม `actorId` (ส่งต่องานใช้ event `to_status = 'assigned'` จึงแจ้งช่างคนใหม่ + ผู้แจ้งด้วยกติกาเดียวกัน); กติกาเป็นตาราง `RECIPIENTS` หนึ่งแถวต่อสถานะ
  - `messageFor(toStatus: TicketStatus, ticketNo: string): { title: string; body: string }` (ภาษาไทย, ตาราง `MESSAGES`)
  - `ticketEventPayloadSchema` (zod) — body ที่ trigger ส่งมา `{ id, ticket_id, actor_id, action, to_status }`
  - `type Deps = { loadTicket(id: string): Promise<{ id; ticketNo } | null>; listStaffIds(): Promise<{ adminIds: string[]; technicianIds: string[] }>; getContact(userId: string): Promise<{ pushToken: string | null } | null>; sendPush(token: string, m: { title: string; body: string; ticketId: string }): Promise<void> }` — `listStaffIds` เฉพาะบัญชี active, `getContact` คืน `null` เมื่อไม่มีโปรไฟล์หรือปิดบัญชี
  - `processEvent(e: { id: string; ticketId: string; actorId: string | null; toStatus: TicketStatus; reporterId: string; assigneeId: string | null } (ผู้แจ้งและช่างของใบ ณ ตอนเกิดเหตุการณ์ ซึ่ง trigger อ่านใน transaction เดียวกันแล้วส่งมาใน payload; ผู้รับคิดจากค่านี้ ไม่อ่านจากใบภายหลัง), deps: Deps): Promise<{ sent: number; failed: number; skipped: number }>` และ `handle({ secret, body }, expectedSecret, deps)` ใน `process.ts` — ไม่ import อะไรเฉพาะ Deno เพื่อให้ Vitest รันได้
  - `index.ts` (Deno) ต่อ deps จริงด้วย service-role key และส่ง Expo push ไป `EXPO_PUSH_URL` (ค่าเริ่มต้น `https://exp.host/--/api/v2/push/send`); ตอบ 200 เสมอเมื่อประมวลผลจบ
  - trigger `notify_ticket_event` (after insert on `ticket_events` ที่มี `to_status`) ส่ง event ด้วย `pg_net` ไป URL ใน Vault secret `notify_function_url` พร้อม header `x-webhook-secret` = Vault secret `notify_webhook_secret`; ไม่มี secret ก็ไม่ส่ง และ error ใด ๆ เป็นแค่ warning เพื่อไม่ให้การเปลี่ยนใบ rollback

กติกาผู้รับ (เฉพาะบัญชีที่ `is_active`): `new` → ผู้ดูแลและช่างทุกคน (คิวรอรับงาน); `assigned` → ช่างที่ได้รับมอบหมาย + ผู้แจ้ง; `in_progress` → ผู้แจ้ง + ช่างที่ได้รับมอบหมาย (เพื่อให้การเปิดงานซ้ำ `done → in_progress` ของผู้แจ้งถึงช่าง; ผู้ทำรายการถูกตัดออกเสมอ); `done` → ผู้แจ้ง + ผู้ดูแล; `closed`, `cancelled` → ช่างที่เกี่ยวข้อง + ผู้ดูแล

ฟังก์ชันปิด `verify_jwt` เพราะผู้เรียกคือฐานข้อมูล ไม่ใช่ผู้ใช้ จึงตรวจ header `x-webhook-secret` เทียบกับ env `NOTIFY_WEBHOOK_SECRET` แทน (ไม่ตรง/ไม่มี → 401, body ผิด → 400, event ที่ไม่มีสถานะ → 200 โดยไม่ทำอะไร)

- [x] **Step 1: เขียนเทสต์ที่ล้มเหลว**:

```ts
test('new ticket notifies all admins and technicians except the actor', () =>
  expect(recipientsFor({ toStatus: 'new', actorId: 'a1' }, { reporterId: 'r1', assigneeId: null }, { adminIds: ['a1', 'a2'], technicianIds: ['t1'] }).sort()).toEqual(['a2', 't1']));
test('assigned notifies technician and reporter', () =>
  expect(recipientsFor({ toStatus: 'assigned', actorId: 'a1' }, { reporterId: 'r1', assigneeId: 't1' }, { adminIds: ['a1'], technicianIds: ['t1', 't2'] }).sort()).toEqual(['r1', 't1']));
test('technician taking a ticket themself notifies only the reporter', /* actor t1 = assignee → ['r1'] */);
test('reassign by the old technician notifies the new assignee and the reporter', /* … */);
test('a reporter reopening a done ticket notifies the assignee', /* … */);
test('no duplicates when reporter is also admin', /* … */);
test('actor never notified of own action', /* … */);
test('every status has a Thai message that names the ticket', /* … */);
// process.test.ts
test('processEvent pushes to every recipient that has a token and skips those without', /* … */);
test('a push failure for one recipient does not stop the others', /* … */);
test('a missing or wrong webhook secret gets 401 and processes nothing', /* … */);
// supabase/tests/notify.sql: ไม่มี secret ก็สร้างใบได้และไม่มีคิว; มี secret แล้วสร้างใบ/transition เพิ่มคิวใน net.http_request_queue ทีละแถว; URL เสียไม่ทำให้สร้างใบล้ม; client เรียกฟังก์ชัน trigger ไม่ได้
```

- [x] **Step 2: รัน** `corepack pnpm --filter @repair/core test notify`, `corepack pnpm exec vitest run process` และ `corepack pnpm exec supabase test db` — คาดว่า FAIL
- [x] **Step 3: เขียน `recipientsFor`, `messageFor`, `processEvent`, `index.ts` และ `0007_notify.sql`** (`index.ts` ใช้ service-role key จาก secret ของ Supabase เท่านั้น; ถ้า push ของผู้รับคนใดล้มเหลวให้ log แล้วไปคนถัดไป ไม่ throw)
- [x] **Step 4: รันเทสต์ซ้ำ** — คาดว่า PASS; แล้วลองบน local stack: ตั้ง `EXPO_PUSH_URL` ให้ชี้ HTTP listener บนเครื่อง, สร้างใบและให้ช่างรับงาน แล้วดูว่า push ถึงคนที่ถูกต้องและผู้ทำรายการไม่ได้รับ
- [x] **Step 5: Commit** `git commit -m "feat: ticket event notifications"`

---

### Task 9: อีเมลแจ้งเตือน

**Files:**
- Create: `packages/core/src/email.ts`, `supabase/functions/notify-ticket-event/email.ts`
- Modify: `packages/core/src/index.ts`, `supabase/functions/notify-ticket-event/process.ts` (ส่งอีเมลควบคู่ push), `supabase/functions/notify-ticket-event/index.ts` (ต่อ deps จริง), `supabase/functions/.env.example`
- Test: `packages/core/test/email.test.ts`, `supabase/functions/notify-ticket-event/email.test.ts`, `supabase/functions/notify-ticket-event/process.test.ts` (เพิ่มเคส)

**Interfaces:**
- Consumes: `recipientsFor`, `messageFor`, `processEvent`, `Deps` (Task 8); `TicketStatus`
- Produces:
  - `escapeHtml(s: string): string` — แทน `& < > " '` ด้วย entity
  - `buildEmail(toStatus: TicketStatus, t: { id: string; ticketNo: string; title: string }, baseUrl: string): { subject: string; text: string; html: string }` — `subject` = `[แจ้งซ่อม] ` + `messageFor(toStatus, t.ticketNo).title`; `text`/`html` มีข้อความจาก `messageFor(...).body`, หัวข้อใบ และลิงก์ `{baseUrl}/tickets/{id}` (ตัด `/` ท้าย `baseUrl` ทุกตัวก่อนต่อ, `id` ผ่าน `encodeURIComponent`) พร้อมเลขใบและป้ายสถานะภาษาไทย (`STATUS_LABELS`) และบรรทัดท้าย `อีเมลนี้ส่งอัตโนมัติ กรุณาอย่าตอบกลับ`; `text` ใช้หัวข้อดิบ, `html` (`lang="th"` ไม่มีตาราง) ใส่ทุกค่ารวมลิงก์ผ่าน `escapeHtml`
  - `Deps` ขยาย: `loadTicket` คืน `{ id; ticketNo; title } | null`, `getContact` คืน `{ pushToken: string | null; email: string | null } | null` และเพิ่ม `sendEmail(to: string, mail: { subject: string; text: string; html: string }, idempotencyKey: string): Promise<void>`, `webBaseUrl: string`, `emailEnabled: boolean` (ปิดอยู่ `sendEmail` ไม่ถูกเรียกและนับเป็น skipped)
  - `processEvent` คืนจำนวนแยกช่องทาง `{ push: { sent, failed, skipped }, email: { sent, failed, skipped } }` และ `handle` ตอบ 200 ด้วยค่านี้
  - `sendEmail` จริง (`email.ts` `sendViaResend(fetch, { apiUrl, apiKey, from }, to, mail, key)` รับ `fetch` และค่า env เป็นอาร์กิวเมนต์ เพื่อให้ Vitest ทดสอบได้): `POST ${RESEND_API_URL ?? 'https://api.resend.com/emails'}` พร้อม header `Authorization: Bearer ${RESEND_API_KEY}` และ `Idempotency-Key`, body `{ from: EMAIL_FROM, to: [to], subject, text, html }`; สถานะตอบกลับที่ไม่ใช่ 2xx → throw พร้อมสถานะและข้อความตอบกลับ; `index.ts` เปิดอีเมลเมื่อมีทั้ง `RESEND_API_KEY` และ `EMAIL_FROM` เท่านั้น (เครื่อง dev ปล่อยว่าง เพราะที่อยู่ `@helpdesk.test` ของ seed ไม่มีจริง), `WEB_BASE_URL` ค่าเริ่มต้น `http://localhost:3000`
  - คีย์กันส่งซ้ำ: `${event.id}:${userId}`; `getContact` จริงอ่านอีเมลจาก `supabase.auth.admin.getUserById`

- [x] **Step 1: เขียนเทสต์ที่ล้มเหลว**:

```ts
// email.test.ts
const t = { id: 'abc', ticketNo: 'RQ-2611-0001', title: '<script>alert(1)</script> & "x"' };
test('subject starts with [แจ้งซ่อม] and contains the ticket number', () =>
  expect(buildEmail('assigned', t, 'https://x.test').subject).toMatch(/^\[แจ้งซ่อม\] .*RQ-2611-0001/));
test('html escapes the title but text keeps it raw', () => {
  const m = buildEmail('assigned', t, 'https://x.test');
  expect(m.html).not.toContain('<script>');
  expect(m.html).toContain('&lt;script&gt;');
  expect(m.text).toContain('<script>alert(1)</script>');
});
test('link is {baseUrl}/tickets/{id} with no double slash', () =>
  expect(buildEmail('done', t, 'https://x.test/').html).toContain('https://x.test/tickets/abc'));
test('email never includes description or comments', /* buildEmail รับเฉพาะ id/ticketNo/title — ยืนยันด้วย type */);
// process.test.ts
test('sends one email per recipient that has an address, with key `${event.id}:${userId}`', /* … */);
test('recipient without email still gets push; recipient without token still gets email', /* … */);
test('email failure does not block push and push failure does not block email', /* ใช้ Promise.allSettled */);
test('retrying the same event reuses the same idempotency keys', /* … */);
// เพิ่ม: escapeHtml ครบห้าตัวและไม่ escape `&` ซ้ำ; `"` ในหัวข้อหลุดออกจาก attribute ไม่ได้; ลิงก์ใน text มีครั้งเดียว; `/` ท้ายหลายตัวถูกตัด; มีป้ายสถานะ;
// emailEnabled false ไม่ส่งอีเมลและนับ skipped; อีเมลมีหัวข้อที่ escape และลิงก์; ผู้รับไม่มีโปรไฟล์/ปิดบัญชีไม่ได้ทั้งสองช่องทาง;
// supabase/functions/notify-ticket-event/email.test.ts: URL override, header, รูป body, 422 → throw
```

- [x] **Step 2: รัน** `corepack pnpm exec vitest run` และ `corepack pnpm --filter @repair/core test email` — คาดว่า FAIL
- [x] **Step 3: เขียน `escapeHtml`, `buildEmail`, ขยาย `processEvent` และ `sendEmail`** — ส่ง push กับอีเมลของผู้รับแต่ละคนด้วย `Promise.allSettled` และ log ความล้มเหลวโดยไม่ throw
- [x] **Step 4: รันเทสต์ซ้ำ** — คาดว่า PASS; แล้วลองบน local stack: ตั้ง `RESEND_API_URL` ให้ชี้ HTTP listener บนเครื่อง, สร้างใบที่หัวข้อมี `<b>`, `&`, `"` และให้ช่างรับงาน แล้วดูว่าอีเมลถึงคนที่ถูกต้อง หัวข้อถูก escape และลิงก์ถูก; เอา `RESEND_API_KEY` ออกแล้วต้องไม่มีอีเมลออก
- [x] **Step 5: Commit** `git commit -m "feat: email notifications via Resend"`

---

### Task 10: แอป — ล็อกอิน, แจ้งซ่อมพร้อมถ่ายรูป, รายการใบ

**Files:**
- Create: `apps/mobile/index.ts` (โหลด `lib/crypto.ts` ก่อน `expo-router/entry`), `apps/mobile/app/{_layout.tsx, index.tsx, (auth)/login.tsx, (tabs)/_layout.tsx, (tabs)/tickets.tsx, tickets/new.tsx}`, `apps/mobile/lib/{supabase.ts, encryptedStorage.ts, env.ts, crypto.ts, photos.ts, useTicketSubmit.ts}`, `apps/mobile/components/ui.tsx`, `apps/mobile/.env.example`; root script `mobile:dev`
- Session: `expo-secure-store` เก็บค่าได้ราว 2 KB แต่ session ของ Supabase ใหญ่กว่า จึงเก็บกุญแจ AES-256 สุ่มไว้ใน SecureStore และเก็บ session ที่เข้ารหัส AES-GCM แล้วไว้ใน AsyncStorage (แบบเดียวกับคู่มือ Expo ของ Supabase แต่ใช้ AES ของ `expo-crypto` ไม่เพิ่มไลบรารี)
- Hermes ไม่มี `crypto.randomUUID` จึงเติมจาก `expo-crypto` ที่ entry ครั้งเดียว (`lib/crypto.ts`) ไม่แก้จุดเรียกใน `@repair/api`
- Test: `apps/mobile/test/{new, login, tickets, layout, crypto}.test.tsx` (ไม่วางใน `app/` เพราะ Expo Router นับทุกไฟล์ใน `app/` เป็น route) และ `packages/api/test/photos.test.ts` เพิ่มกรณี JPEG ที่ส่งเป็น `ArrayBuffer`

**Interfaces:**
- Consumes: `createTicket`, `attachPhoto`, `listTickets`, `listCategories`, `listEquipment`, `createTicketSchema`
- Produces: หน้าจอ `/login`, `/(tabs)/tickets` (ดึงลงเพื่อโหลดใหม่, ดึงเพิ่มเมื่อเลื่อนสุดด้วย `nextCursor`), `/tickets/new` (เลือกรูปจากกล้อง/คลัง สูงสุด 5 รูป ย่อเป็น JPEG ด้านยาว 1600 px คุณภาพ 0.7 ก่อนอัปโหลด); `useTicketSubmit` (สร้างใบ → อัปโหลดรูป → ลองใหม่เฉพาะรูปที่ล้ม) ให้ Task 11 ใช้ต่อได้โดยไม่ต้องแก้

- [x] **Step 1: เขียนเทสต์ที่ล้มเหลว** ด้วย jest-expo + RNTL (mock `@repair/api`, `expo-image-picker`, `expo-image-manipulator`, `lib/supabase`, `expo-router`):

```tsx
test('shows Thai validation errors and blocks submit when form is empty', /* … */);
test('selecting a 6th photo is refused with "แนบรูปได้ไม่เกิน 5 รูป"', /* … */);
test('photo failure keeps ticket, shows retry; retry does not call createTicket again', /* … */);
test('draft text survives a failed createTicket (network error) and can be resubmitted with same clientRequestId', /* … */);
// เพิ่ม: เลือกอุปกรณ์แล้วเติมสถานที่, ไม่ได้สิทธิ์กล้องแล้วแสดงข้อความไทย, ล็อกอินผิดแสดง "อีเมลหรือรหัสผ่านไม่ถูกต้อง",
// รายการโหลดหน้าถัดไปเมื่อเลื่อนสุดและแสดง "ยังไม่มีใบแจ้งซ่อม", ไม่มีตัวแปร env แสดงข้อความไทย, ล็อกอิน/ออกแล้วสลับหน้าจอ, shim ของ crypto
```

- [x] **Step 2: รัน** `corepack pnpm --filter mobile test` — คาดว่า FAIL
- [x] **Step 3: เขียนหน้าจอทั้งสาม** — ใช้ตรรกะเดียวกับ `TicketForm` (หมวดจาก `listCategories`, เลือกอุปกรณ์ได้) (สร้าง `clientRequestId` ครั้งเดียวต่อฟอร์ม, อัปโหลดรูปหลังสร้างใบ); ย่อรูปก่อนอัปโหลดด้วย `expo-image-manipulator` ให้ไม่เกิน 5 MB
- [x] **Step 4: รัน** `corepack pnpm --filter mobile test` — คาดว่า PASS; แล้ว `expo export --platform android` และ `--platform ios` ต้อง bundle ได้ และ `corepack pnpm mobile:dev` ต้องเสิร์ฟ manifest ที่ IP Wi-Fi
- [x] **Step 5: Commit** `git commit -m "feat(mobile): login, create ticket with photos, ticket list"`

---

### Task 11: แอป — รายละเอียดใบ, ปุ่มเปลี่ยนสถานะ, push token

**Files:**
- Create: `apps/mobile/app/tickets/[id].tsx`, `apps/mobile/components/{StatusActions,CommentList}.tsx`, `apps/mobile/lib/{push,useProfile}.ts`
- Modify: `apps/mobile/app/_layout.tsx` (`ProfileProvider`, ลงทะเบียน push หลังล็อกอิน, แตะการแจ้งเตือน, `tickets/[id]` อยู่ใน guard), `apps/mobile/app/(tabs)/_layout.tsx` (ออกจากระบบล้าง token ก่อน), `apps/mobile/app/(tabs)/tickets.tsx` (รายการตามบทบาท), `apps/mobile/app.json` (plugin `expo-notifications`), `apps/mobile/.env.example` (`EXPO_PUBLIC_EAS_PROJECT_ID`), `packages/api/src/lookups.ts` (`savePushToken`)
- Test: `apps/mobile/test/{detail,push,tickets,layout}.test.tsx`, `packages/api/test/lookups.test.ts`

**Interfaces:**
- Consumes: `getProfile`, `getTicket`, `listTickets`, `listTechnicians`, `transitionTicket`, `reassignTicket`, `addComment`, `ticketActions`, `resolutionSchema`, `commentSchema`, `VersionConflictError`, `ForbiddenTransitionError`
- Produces:
  - `savePushToken(db: Db, userId: string, token: string | null): Promise<void>` ใน `@repair/api` — เขียน `profiles.expo_push_token` ของตัวเองเท่านั้น (RLS)
  - `registerPushToken(db: Db, userId: string): Promise<'registered' | 'denied' | 'unsupported'>` — `'unsupported'` เมื่อไม่ใช่เครื่องจริง, Expo Go บน Android (ไม่มี remote push ตั้งแต่ SDK 53) หรือไม่มี EAS project id (`extra.eas.projectId` ที่ `npx eas init` เขียน หรือ `EXPO_PUBLIC_EAS_PROJECT_ID`); Android สร้าง channel ก่อนขอสิทธิ์; ไม่ได้สิทธิ์ → `'denied'` ไม่เขียนอะไร; ไม่งั้นบันทึก Expo push token; root layout เรียกครั้งเดียวเมื่อมี session โดยไม่รอผล
  - `signOut(db, userId)` — ล้าง token ก่อน (เครื่องที่ใช้ร่วมกันจะไม่ได้แจ้งเตือนของคนก่อน) แล้วออกจากระบบแม้ล้างไม่สำเร็จ
  - ออกจากระบบ (เว็บ `SignOutButton` และแอป `signOut`) ใช้ `signOut({ scope: 'local' })` ออกเฉพาะเครื่องที่กด บัญชีเดียวกันบนเครื่องอื่นยังอยู่ในระบบ (ค่าเริ่มต้น `global` ของ Supabase เด้งออกทุกเครื่อง)
  - `useNotificationTaps(signedIn)` — banner ตอนแอปเปิดอยู่; แตะแล้วเปิด `/tickets/${data.ticketId}` ทั้งตอนแอปเปิดอยู่และ cold start (รับเฉพาะ guid)
  - `useProfile()` → `{ userId, profile }` ใช้ร่วมกันระหว่างรายการและหน้ารายละเอียด
  - รายการตามบทบาทเหมือนเว็บ: ช่างมี "งานของฉัน" / "คิวใบใหม่", admin มีชิปสถานะ, เปิดใบด้วยการแตะแถว; หน้ารายละเอียดแสดงข้อมูลเท่าหน้าเว็บ หัวเรื่องเป็นเลขใบ แผงปุ่ม state machine เดียวกับ `StatusActions` ของเว็บ (ชนเวอร์ชัน → "มีผู้อื่นอัปเดตใบนี้แล้ว กรุณาโหลดใหม่" + ปุ่ม "โหลดใหม่"; ช่างที่ส่งต่องานกลับไปรายการ)

- [x] **Step 1: เขียนเทสต์ที่ล้มเหลว**:

```ts
test('registerPushToken returns "denied" and writes nothing when permission refused', /* … */);
test('registerPushToken returns "unsupported" on simulator/no device', /* … */);
test('registerPushToken saves token to profiles for the current user', /* … */);
// detail.test.tsx
test('technician assigned to ticket sees "เริ่มงาน" on assigned ticket', /* … */);
test('VersionConflictError shows reload message', /* … */);
// เพิ่ม: ช่างเห็นสองมุมมองและคิวโหลด status 'new', ชิปสถานะของ admin, ไม่พบใบ, ผู้แจ้งบนใบ done ของตัวเองเห็นแค่ ปิดงาน/ขอแก้ไขใหม่,
// เสร็จงานไม่กรอกวิธีแก้ไข, ส่งต่อไม่รวมช่างคนเดิมและต้องมีเหตุผล, ForbiddenTransitionError, ตรวจความคิดเห็น,
// 'unsupported' บน Expo Go Android และเมื่อไม่มี project id, ออกจากระบบล้าง token ก่อน, แตะการแจ้งเตือนที่ ticketId ไม่ใช่ guid ไม่เปิดอะไร, savePushToken เขียนแถวคนอื่นไม่ได้
```

- [x] **Step 2: รัน** `corepack pnpm --filter mobile test` — คาดว่า FAIL
- [x] **Step 3: เขียน `push.ts`, `useProfile.ts`, หน้ารายละเอียด และรายการตามบทบาท**
- [x] **Step 4: รัน** `corepack pnpm --filter mobile test` และ `corepack pnpm test:db` — คาดว่า PASS; `expo export` ทั้ง ios และ android ต้อง bundle ได้ และ `npx expo-doctor` ผ่าน; push ทดสอบบนเครื่องจริงได้หลังมีบัญชี Expo และ project id เท่านั้น (Task 12)
- [x] **Step 5: Commit** `git commit -m "feat(mobile): ticket detail, status actions and push registration"`

---

### Task 12: ปล่อยใช้งานและ smoke test

แบ่งเป็นสี่ task ย่อย ทำทีละข้อและ commit แยกกัน

**ทำบน Supabase project จริงแล้ว (นอก repo):**
- [x] push schema ด้วย `supabase db push`
- [x] deploy `admin-users` และ `notify-ticket-event` (`verify_jwt = false` ตาม `config.toml`)
- [x] ตั้ง secrets ของ Edge Function ด้วย `supabase secrets set` และ Vault secrets สองตัวของ trigger `notify_ticket_event` ผ่าน SQL editor: `select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/notify-ticket-event', 'notify_function_url');` และ `select vault.create_secret('<ค่าเดียวกับ NOTIFY_WEBHOOK_SECRET>', 'notify_webhook_secret');` (seed.sql ไม่ถูกโหลดใน production; ถ้าไม่ตั้ง trigger จะไม่ส่งอะไรเลย)
- [x] อีเมลของ Auth (คำเชิญ) ส่งผ่าน Gmail SMTP พร้อม template คำเชิญภาษาไทย
- [x] สร้าง admin คนแรก

---

### Task 12.1: smoke test ด้วย Playwright

**Files:**
- Create: `e2e/smoke.spec.ts`, `e2e/resend-mock.ts`, `playwright.config.ts`
- Modify: `package.json` (`@playwright/test`, สคริปต์ `test:e2e`), `apps/web/next.config.ts` (`distDir` จาก `NEXT_DIST_DIR` ให้ server ของเทสต์ไม่ใช้ `.next` ร่วมกับ dev server), `apps/web/tsconfig.json`, `tsconfig.json`, `.gitignore`, `AGENTS.md`

- [x] **Step 1: เขียน Playwright smoke** ผ่าน UI จริงด้วยบัญชี dev จาก `supabase/seed.sql`: reporter ล็อกอิน → สร้างใบแจ้งซ่อมพร้อมรูป เลือกอุปกรณ์จากช่องค้นแล้วเห็นสถานที่ถูกเติม → เห็นเลข `RQ-` ในรายการและอุปกรณ์ในหน้า detail; admin มอบหมายช่าง → ช่าง `ส่งต่อช่างคนอื่น` (ตัวเลือกไม่มีชื่อตัวเอง เหตุผลว่างถูกปฏิเสธ) → ช่างคนใหม่ `เริ่มงาน` → `เสร็จงาน` (วิธีแก้ไขว่างเห็น "กรุณากรอกวิธีแก้ไข") → reporter `ปิดงาน` แล้วใบอยู่สถานะปิดงานและไม่มีปุ่มเหลือ; admin ปิดบัญชีผู้ใช้หนึ่งคนแล้วผู้ใช้นั้นล็อกอินไม่ได้ จากนั้นเปิดคืนและล็อกอินได้; เซิร์ฟเวอร์จำลอง Resend (`globalSetup` พอร์ต 8799, `RESEND_API_URL` ชี้มา) ได้รับอีเมลถึงผู้แจ้งตอน `assigned` และ `done` (รันเมื่อ `E2E_EMAIL=1` เท่านั้น เพราะต้อง restart stack ด้วยค่าใน `supabase/functions/.env` ตาม AGENTS.md); หัวข้อใบมี run id ไม่ซ้ำ จึงไม่ต้องใช้ฐานข้อมูลว่าง; config ไม่ยอมรันถ้า `NEXT_PUBLIC_SUPABASE_URL` ไม่ใช่ local
- [x] **Step 2: รัน** `corepack pnpm test:e2e` กับ Supabase local — ฟีเจอร์ทำเสร็จหมดแล้วจึงผ่านตั้งแต่รอบแรก; ยืนยันว่าเทสต์จับความผิดได้โดยแก้ให้คาดสถานะสุดท้ายผิดแล้วเห็น FAIL จากนั้นแก้คืน; รันผ่านสองรอบติดกัน และหนึ่งรอบด้วย `E2E_EMAIL=1`
- [x] **Step 3: Commit** `git commit -m "test: e2e smoke test of the full ticket cycle"`

---

### Task 12.2: เว็บบน Vercel

**Files:**
- Create: `.env.example`, `README.md` (ขั้นตอนตั้งค่า Supabase/Vercel/EAS)

- [x] **Step 1: เพิ่ม `.env.example`, README;** seed (`supabase/seed.sql`) ย้ายไปทำใน Task 6 แล้วเพื่อให้ใช้เว็บได้ตั้งแต่ตอนนั้น; README อ้างรหัสผ่าน dev จากหัว `seed.sql`
- [x] **Step 2: deploy** ด้วย `vercel deploy --prod` พร้อม `NEXT_PUBLIC_SUPABASE_URL` และ `NEXT_PUBLIC_SUPABASE_ANON_KEY` ของ project จริง; ตั้ง `WEB_BASE_URL` ของ Edge Function เป็น URL ของ Vercel และเพิ่ม `<url>/auth/confirm` ใน redirect URLs ของ Auth (2026-11-13: https://repair-request-system-ten.vercel.app, Root Directory `apps/web`, คีย์ `sb_publishable_`)
- [x] **Step 3: ตรวจบนเว็บจริง** ล็อกอิน admin → เชิญผู้ใช้ → ลิงก์ในอีเมลพาไป `/set-password` บนโดเมน Vercel
- [x] **Step 4: Commit** `git commit -m "chore: deployment docs"`

---

### Task 12.3: แอปมือถือ build ด้วย EAS (ยกเลิก)

> **ยกเลิก (2026-12-07):** ผู้ใช้ยกเลิกการปล่อยแอปมือถือ (ก่อนหน้านี้พักไว้ตั้งแต่ 2026-12-01) จะไม่สร้างบัญชี Expo ไม่ `eas init` และไม่ build ผู้ใช้ทุกคนใช้เว็บ ซึ่งแจ้งเตือนผ่านกระดิ่งและ Web Push ได้อยู่แล้ว โค้ดใน `apps/mobile` ยังเก็บไว้และเทสต์ยังรันใน CI

---

### Task 12.4: อีเมลแจ้งเตือนใน production (ยกเลิก)

> **ยกเลิก (2026-12-07):** ผู้ใช้ยกเลิกอีเมลแจ้งเตือนที่ต้องมีโดเมน (ก่อนหน้านี้พักไว้ตั้งแต่ 2026-11-13 เพราะไม่มีโดเมน) จะไม่ยืนยันโดเมนกับ Resend และไม่ตั้ง `RESEND_API_KEY`/`EMAIL_FROM` บน cloud ฟังก์ชัน `notify-ticket-event` และ `pm-reminders` นับอีเมลเป็น skipped โดยไม่มีอะไรพัง แจ้งเตือนผ่านกระดิ่งในเว็บและ Web Push แทน อีเมลเชิญและรีเซ็ตรหัสผ่านยังส่งผ่าน SMTP ของ Supabase Auth (Gmail) ตามเดิม โค้ดอีเมลยังเก็บไว้

---

### Task 12.5: หน้าเข้าสู่ระบบแบบ AURORA (glassmorphism โทนกลางคืน)

ใช้กับ `/login` และ `/set-password` บนเว็บเท่านั้น หน้าอื่นและแอปมือถือคงเดิม สีพื้น `#060918`, ตัวอักษร `#E8ECF8`, ตัวรอง `#8B93B5`, แสงออโรรา `#3EE6C4` กับ `#8A6CFF`; การ์ดกระจก (`backdrop-filter: blur`) มุม 16px; ฟอนต์ยังเป็น Noto Sans Thai เพราะ `system-ui` บางเครื่องไม่มีอักษรไทย; ภาพเคลื่อนไหวทั้งหมดหยุดเมื่อ `prefers-reduced-motion: reduce`; สีทุกคู่ผ่าน WCAG AA (ข้อความ 4.5:1)

**Files:**
- Create: `apps/web/components/AuthShell.tsx`, `apps/web/components/AuthShell.test.tsx`
- Modify: `apps/web/app/login/page.tsx`, `apps/web/app/set-password/page.tsx`, `apps/web/app/globals.css`

- [x] **Step 1: เขียนเทสต์ที่ล้มเหลว** `AuthShell.test.tsx`: แสดงชื่อระบบ "ระบบแจ้งซ่อม" และ children ภายใน `main`; ชั้นแสงตกแต่งมี `aria-hidden="true"`
- [x] **Step 2: รัน** `corepack pnpm --filter web test AuthShell` — คาดว่า FAIL
- [x] **Step 3: เขียน `AuthShell`** ให้สองหน้าใช้ และสไตล์ใต้ `.auth` ใน `globals.css` (override token สีเฉพาะใน `.auth` จึงไม่กระทบหน้าอื่น)
- [x] **Step 4: รัน** `corepack pnpm --filter web test`, `corepack pnpm typecheck`, `corepack pnpm --filter web build` — คาดว่า PASS; แล้วเปิด `/login` ดูจริงที่กว้าง 375px และ 1280px
- [x] **Step 5: Commit** `git commit -m "feat(web): aurora glass sign-in pages"`

---

### Task 12.6: ทุกหน้าของเว็บใช้ธีม AURORA

ขยาย Task 12.5 จากสองหน้าไปทุกหน้าของเว็บ (รายการใบ, แจ้งซ่อม, รายละเอียดใบ, หน้า admin, รายงาน) แอปมือถือคงเดิม token สีย้ายไป `:root` (พร้อม `color-scheme: dark` ให้ `<select>` และตัวเลือกวันที่เป็นสีมืด), แสงออโรราย้ายไปอยู่ใน root layout หน้าเดียวใช้ร่วมกันทุกหน้า, การ์ด ตาราง แถบหัว และกล่องข้อความเป็นกระจก, ป้ายสถานะแต่ละสีอ่านได้บนพื้นมืด (WCAG AA)

**Files:**
- Create: `apps/web/components/Aurora.tsx`, `apps/web/components/Aurora.test.tsx`
- Modify: `apps/web/app/layout.tsx`, `apps/web/app/(app)/layout.tsx`, `apps/web/components/AuthShell.tsx`, `apps/web/components/AuthShell.test.tsx`, `apps/web/app/globals.css`

- [x] **Step 1: เขียนเทสต์ที่ล้มเหลว** `Aurora.test.tsx`: ชั้นแสงมี `aria-hidden="true"`; ย้ายเทสต์เดิมเรื่องนี้ออกจาก `AuthShell.test.tsx`
- [x] **Step 2: รัน** `corepack pnpm --filter web test Aurora` — คาดว่า FAIL
- [x] **Step 3: เขียน `Aurora`, ใส่ใน root layout, เขียน `globals.css` ใหม่ทั้งไฟล์ด้วยธีมเดียว**
- [x] **Step 4: รัน** `corepack pnpm --filter web test`, `corepack pnpm typecheck`, `corepack pnpm --filter web build` — คาดว่า PASS; แล้วเปิดหน้า login, รายการใบ, แจ้งซ่อม, รายละเอียดใบ และหน้า admin ดูจริงที่ 375px และ 1280px
- [x] **Step 5: Commit** `git commit -m "feat(web): aurora theme on every page"`

---

### Task 12.7: แอปมือถือใช้ธีม AURORA และผู้ใช้เลือกสีธีมได้ (เว็บและแอป)

ธีมสีมี 4 ชุด: ออโรรา (ค่าเริ่มต้น, เขียว-ม่วง), สนธยา (ส้ม-ชมพู), มหาสมุทร (ฟ้า-คราม) และกลางวัน (โทนสว่าง) ชุดสีอยู่ที่เดียวคือ `packages/core/src/theme.ts` (`THEMES`, `THEME_IDS`, `DEFAULT_THEME`, `parseThemeId`, `contrastRatio`, `withAlpha`) เว็บและแอปอ่านจากที่นี่ การเลือกธีมเก็บต่อเครื่อง ไม่เก็บในฐานข้อมูล: เว็บเก็บใน cookie `theme` (root layout อ่านแล้วใส่ `data-theme`/`data-scheme` บน `<html>` จึงไม่กระพริบตอนโหลด), แอปเก็บใน AsyncStorage key `theme`

- เว็บ: root layout สร้างตัวแปร CSS ของทุกธีมจาก `THEMES`; `globals.css` ใช้แต่ตัวแปร (`color-mix`) ไม่มีค่าสีตายตัว; `ThemePicker` (radio ของจริง ซ่อนไว้ แสดงเป็นวงสี) อยู่ที่แถบหัวและใต้ฟอร์มหน้าเข้าสู่ระบบ
- แอป: `lib/theme.tsx` (`ThemeProvider`, `useTheme`, `useStyles`; นอก provider ได้ธีมเริ่มต้น เทสต์เดิมจึงไม่ต้องห่อ), `components/Screen.tsx` วาดพื้นและแถบแสงออโรราด้วย `expo-linear-gradient` (หยุดเคลื่อนไหวเมื่อเปิด "ลดการเคลื่อนไหว"), ปุ่มหลักไล่สี, การ์ดโปร่งแสง, header/tab bar/status bar ตามธีม; เลือกธีมได้ที่แท็บ "ตั้งค่า" และใต้ฟอร์มหน้าเข้าสู่ระบบ

**Files:**
- Create: `packages/core/src/theme.ts`, `packages/core/test/theme.test.ts`, `apps/web/components/ThemePicker.tsx`, `apps/web/components/ThemePicker.test.tsx`, `apps/web/lib/theme.ts`, `apps/mobile/lib/theme.tsx`, `apps/mobile/components/Screen.tsx`, `apps/mobile/components/ThemePicker.tsx`, `apps/mobile/app/(tabs)/settings.tsx`, `apps/mobile/test/theme.test.tsx`
- Modify: `packages/core/src/index.ts`, `apps/web/app/layout.tsx`, `apps/web/app/(app)/layout.tsx`, `apps/web/components/AuthShell.tsx`, `apps/web/app/globals.css`, `apps/mobile/components/ui.tsx` และทุกหน้าจอของแอปที่ใช้ `colors`/`styles`

- [x] **Step 1: เขียนเทสต์ที่ล้มเหลว**
  - core `theme.test.ts`: `parseThemeId` คืนค่าเริ่มต้นเมื่อค่าไม่รู้จัก; ทุกธีมมีชื่อไทย; ทุกธีมผ่าน 4.5:1 สำหรับ text/muted/link/danger/สีสถานะ บนพื้นและการ์ด และ `onAccent` บนสี accent ทั้งสอง
  - web `ThemePicker.test.tsx`: มี radio 4 อันตามชื่อไทย อันปัจจุบันถูกเลือก; กดอันอื่นแล้ว `<html data-theme>` เปลี่ยนและ cookie มี `theme=<id>`
  - mobile `theme.test.tsx`: `ThemeProvider` อ่านธีมที่บันทึกไว้; กดเลือกใน `ThemePicker` แล้วบันทึกลง AsyncStorage และ radio ที่เลือกเปลี่ยน
- [x] **Step 2: รัน** `corepack pnpm test` — คาดว่า FAIL
- [x] **Step 3: เขียน core, เว็บ แล้วแอป**
- [x] **Step 4: รัน** `corepack pnpm test`, `corepack pnpm typecheck`, `corepack pnpm --filter web build`, `expo export --platform android` — คาดว่า PASS; ดูเว็บทุกธีมที่ 375px/1280px และดูแอปผ่าน `expo export --platform web` ไม่ได้ (แอปไม่มี web target) จึงให้ผู้ใช้ลองบน Expo Go
- [x] **Step 5: Commit** `git commit -m "feat: selectable color themes on web and mobile"`

---

### Task 12.8: เว็บใช้หน้าตาแบบระบบเดิม (PHP helpdesk) และตั้งค่าโหมดสว่าง/มืดกับขนาดตัวอักษร

ทุกหน้าของเว็บเปลี่ยนจากธีม AURORA เป็นหน้าตาของระบบเดิม (`Repair System/public/assets/app.css`): แถบด้านข้างสีน้ำเงินเข้มพร้อมไอคอน, การ์ด `panel`, หัวหน้า `page-head`, ป้ายสถานะมีจุด, timeline, หน้าเข้าสู่ระบบแบบ `guest` ตัวเลือกธีมสีบนเว็บถูกแทนด้วยหน้า "ตั้งค่า" (โหมดสว่าง/มืด, ขนาดตัวอักษร ปกติ/ใหญ่/ใหญ่มาก) เก็บใน cookie `theme` และ `font_scale` แอปมือถือคงเดิม (ยังใช้ `THEMES` ใน core)

**Files:**
- Create: `apps/web/lib/preferences.ts`, `apps/web/lib/preferences.test.ts`, `apps/web/components/SettingsForm.tsx`, `apps/web/components/SettingsForm.test.tsx`, `apps/web/components/SideNav.tsx`, `apps/web/components/SideNav.test.tsx`, `apps/web/app/(app)/settings/page.tsx`
- Delete: `apps/web/components/Aurora.tsx`, `apps/web/components/ThemePicker.tsx` (และเทสต์), `apps/web/lib/theme.ts`
- Modify: `apps/web/app/globals.css`, `apps/web/app/layout.tsx`, `apps/web/app/(app)/layout.tsx`, ทุกหน้าใน `apps/web/app` และ component ของหน้าเหล่านั้น

- [x] **Step 1: เขียนเทสต์ที่ล้มเหลว** `parsePreferences` คืน light/normal เมื่อค่าไม่รู้จัก; `SettingsForm` เลือกแล้ว `<html>` และ cookie เปลี่ยน; `SideNav` ใส่ `aria-current` ที่ลิงก์ที่ตรงที่สุด
- [x] **Step 2: เขียน design system, แถบด้านข้าง, หน้าตั้งค่า แล้ว re-skin ทุกหน้า**
- [x] **Step 3: รัน** `corepack pnpm --filter web test`, `corepack pnpm typecheck`, `corepack pnpm --filter web build`, `corepack pnpm test:e2e` แล้วดูภาพหน้าจอทุกหน้าที่ 1280px และ 390px ทั้งสองโหมดและตัวอักษรใหญ่
- [x] **Step 4: Commit** แยกเป็น design system + shell + settings และ re-skin หน้า

---


### Task 13: แจ้งเตือนในเว็บ (กระดิ่งและหน้าการแจ้งเตือน)

ตอนนี้ยังไม่มี push (รอ 12.3) และอีเมล (รอ 12.4) ช่างจึงไม่รู้ว่าได้รับมอบหมายงานจนกว่าจะเข้ามาดูเอง งานนี้เพิ่มกล่องแจ้งเตือนในเว็บเป็นช่องทางที่สามของ `notify-ticket-event` ผู้รับและข้อความใช้กฎเดิมใน `packages/core/src/notify.ts` (`recipientsFor`, `messageFor`) ไม่เขียนกฎผู้รับซ้ำใน SQL

**Data shape:** ตาราง `notifications(id bigint identity, user_id uuid → profiles, event_id bigint → ticket_events, read_at timestamptz null, created_at)` unique `(event_id, user_id)` แถวหนึ่งคือ "ผู้ใช้คนนี้ต้องรู้เรื่อง event นี้" สถานะ ใบ และเวลาอ่านจาก `ticket_events` และ `tickets` ตอนแสดงผล ไม่เก็บข้อความซ้ำ

- ฟังก์ชันใส่แถวด้วย service role แบบ upsert ที่ข้ามแถวซ้ำ event ที่ส่งซ้ำจึงไม่สร้างแจ้งเตือนซ้ำ และการบันทึกล้มเหลวไม่ขวางช่องทางอื่น (นับใน `counts.inbox`)
- RLS: ผู้ใช้ที่ active อ่านได้เฉพาะแถวของตัวเอง แก้ได้เฉพาะคอลัมน์ `read_at` ของแถวตัวเอง client insert/delete ไม่ได้ แถวที่ผู้ใช้มองไม่เห็นใบแล้ว (เช่น ส่งต่องานไปแล้ว) ไม่แสดงและไม่นับ
- ตารางอยู่ใน publication `supabase_realtime` เว็บจึงอัปเดตตัวเลขทันทีเมื่อมีแถวใหม่

**Files:**
- Create: `supabase/migrations/0009_notifications.sql`, `supabase/tests/notifications.sql`, `packages/api/src/notifications.ts`, `packages/api/test/notifications.test.ts`, `apps/web/app/(app)/notifications/page.tsx`, `apps/web/components/NotificationList.tsx`, `apps/web/components/NotificationBell.tsx` (และเทสต์)
- Modify: `supabase/functions/notify-ticket-event/{process.ts,process.test.ts,index.ts}`, `packages/api/src/{index.ts,rows.ts}`, `packages/api/src/database.types.ts` (`gen:types`), `apps/web/app/(app)/layout.tsx`, `apps/web/components/SideNav.tsx`, `apps/web/app/(app)/tickets/[id]/page.tsx`, `apps/web/app/globals.css`, `e2e/smoke.spec.ts`, `AGENTS.md`

- [x] **Step 1: เทสต์ที่ล้มเหลว** pgTAP: เห็นเฉพาะแถวตัวเอง, insert ไม่ได้, แก้ `read_at` ของคนอื่นไม่ได้, แก้คอลัมน์อื่นไม่ได้, บัญชีที่ปิดใช้งานเห็น 0 แถว; `process.test.ts`: ผู้รับทุกคนได้แถว inbox แม้ไม่มี token หรืออีเมล, inbox ล้มเหลวแล้ว push ยังส่ง; api: รายการเรียงใหม่สุดก่อน, `countUnread`, อ่านแล้วตัวเลขลด
- [x] **Step 2: เขียน migration, ช่องทาง inbox ในฟังก์ชัน, api** `listNotifications(db, { limit })`, `countUnread(db)`, `markNotificationsRead(db, { ids } | { ticketId } | 'all')`
- [x] **Step 3: เว็บ** ลิงก์ "การแจ้งเตือน" ในแถบด้านข้างพร้อมป้ายจำนวนที่ยังไม่อ่าน (อ่านจาก layout และอัปเดตผ่าน Realtime ด้วย `router.refresh()`), หน้า `/notifications` แสดง 30 รายการล่าสุด (หัวข้อและข้อความจาก `messageFor`, เวลา `formatThaiDateTime`, รายการที่ยังไม่อ่านเด่นกว่า), คลิกแล้วทำเครื่องหมายว่าอ่านและเปิดใบ, ปุ่ม "อ่านทั้งหมด"; เปิดหน้าใบแล้วแจ้งเตือนของใบนั้นถือว่าอ่านแล้ว
- [x] **Step 4: รัน** `corepack pnpm test`, `corepack pnpm test:db`, `corepack pnpm typecheck`, `corepack pnpm test:e2e` (เพิ่มขั้น: หลัง admin มอบหมาย kittipong เห็นแจ้งเตือน "มอบหมายงาน" ของใบนั้น) แล้ว `corepack pnpm db:reset`
- [x] **Step 5: ขึ้น cloud** `supabase db push --remote` และ `supabase functions deploy notify-ticket-event --remote` (ผู้ใช้อนุมัติก่อน)
- [x] **Step 6: Commit** `git commit -m "feat: in-app notifications on the web"`

---

### Task 14: แจ้งเตือนขึ้นหน้าจอด้วย Web Push

Task 13 แจ้งเตือนได้เฉพาะตอนเปิดเว็บอยู่ ส่วน push ของแอปมือถือฟรีแค่บน Android และอีเมลต้องมีโดเมน งานนี้ให้เว็บบน `*.vercel.app` ส่งแจ้งเตือนขึ้นหน้าจอได้แม้ปิดแท็บแล้ว โดยใช้ Web Push ที่เบราว์เซอร์มีอยู่แล้วกับกุญแจ VAPID ที่สร้างเองได้ ฟรีทั้ง Android และ iPhone (iOS 16.4 ขึ้นไป และต้องเพิ่มเว็บไปยังหน้าจอโฮมก่อน) ผู้รับและข้อความใช้ `recipientsFor` และ `messageFor` เดิม

**Data shape:** ตาราง `web_push_subscriptions(id bigint identity, user_id uuid → profiles, endpoint text unique, p256dh text, auth text, created_at)` แถวหนึ่งคือเบราว์เซอร์หนึ่งตัวที่ผู้ใช้เปิดรับแจ้งเตือน endpoint ระบุเบราว์เซอร์ ไม่ใช่คน คนหนึ่งจึงมีได้หลายแถว (มือถือ คอมพิวเตอร์)

- RPC `save_web_push_subscription(endpoint, p256dh, auth)` (security definer) ผูก endpoint กับผู้เรียก และเอาออกจากคนอื่นถ้ามี เหมือน `claim_push_token` เบราว์เซอร์ที่คนก่อนออกจากระบบไม่สำเร็จจึงไม่ได้รับแจ้งเตือนของคนก่อนอีก
- RLS: ผู้ใช้ที่ active อ่านและลบได้เฉพาะแถวของตัวเอง insert และ update ได้ทาง RPC เท่านั้น
- ฟังก์ชันส่งช่องทางที่สี่ `counts.web` ทีละผู้รับ ส่งทุกเบราว์เซอร์ของผู้รับ เบราว์เซอร์ที่ตอบ 404/410 (ยกเลิกไปแล้ว) ถูกลบแถว ล้มเหลวแล้วไม่ขวางช่องทางอื่น ปิดอยู่จนกว่าจะตั้ง `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` และ `VAPID_SUBJECT`
- เว็บ: `public/sw.js` แสดงแจ้งเตือนและเปิด `/tickets/<id>` เมื่อกด, `app/manifest.ts` ให้ iPhone เพิ่มไปยังหน้าจอโฮมเป็นแอปได้, หน้า "ตั้งค่า" มีปุ่มเปิดหรือปิดการแจ้งเตือนบนอุปกรณ์นี้ (บอกเหตุผลเป็นภาษาไทยเมื่อเบราว์เซอร์ไม่รองรับหรือถูกปฏิเสธสิทธิ์), ออกจากระบบแล้วลบ subscription ของเบราว์เซอร์นี้ก่อน

**Files:**
- Create: `supabase/migrations/0010_web_push.sql`, `supabase/tests/web_push.sql`, `packages/api/src/webPush.ts`, `packages/api/test/webPush.test.ts`, `apps/web/public/sw.js`, `apps/web/app/manifest.ts`, `apps/web/components/PushToggle.tsx` (และเทสต์), `apps/web/lib/webPush.ts`
- Modify: `supabase/functions/notify-ticket-event/{process.ts,process.test.ts,index.ts}`, `supabase/functions/.env.example`, `packages/api/src/{index.ts,database.types.ts}`, `apps/web/middleware.ts`, `apps/web/components/SignOutButton.tsx`, `apps/web/app/(app)/settings/page.tsx`, `apps/web/.env.example`, `apps/web/public/icon.svg`, `README.md`, `AGENTS.md`

- [x] **Step 1: เทสต์ที่ล้มเหลว** pgTAP: RPC ผูก endpoint กับผู้เรียกและย้ายจากคนอื่น, เห็นและลบได้เฉพาะแถวตัวเอง, insert ตรงไม่ได้, บัญชีที่ปิดใช้งานเรียก RPC ไม่ได้; `process.test.ts`: ส่งทุกเบราว์เซอร์ของผู้รับ, ไม่มี subscription นับ skipped, web push ล้มเหลวแล้วช่องทางอื่นยังส่ง; api: save แล้ว list เห็น, delete แล้วหาย
- [x] **Step 2: migration, ช่องทาง web ในฟังก์ชัน, api** `saveWebPushSubscription(db, sub)`, `deleteWebPushSubscription(db, endpoint)`
- [x] **Step 3: เว็บ** service worker, manifest, `PushToggle`, ออกจากระบบแล้วลบ subscription
- [x] **Step 4: รัน** `corepack pnpm test`, `corepack pnpm test:db`, `corepack pnpm typecheck`, `corepack pnpm test:e2e` และลองจริงในเบราว์เซอร์กับ stack ในเครื่อง แล้ว `corepack pnpm db:reset`
- [x] **Step 5: ขึ้น cloud** สร้างกุญแจ VAPID, ตั้ง secret ของฟังก์ชันและ `NEXT_PUBLIC_VAPID_PUBLIC_KEY` บน Vercel, `supabase db push --remote`, `supabase functions deploy notify-ticket-event --remote` (ผู้ใช้อนุมัติก่อน) — ตรวจบน cloud แล้ว 2026-12-08: VAPID ทั้งสามตั้งเป็น secret ของฟังก์ชันและ `NEXT_PUBLIC_VAPID_PUBLIC_KEY` อยู่บน Vercel production
- [x] **Step 6: Commit** `git commit -m "feat: web push notifications"`

---


### Task 15: ลบรูปของใบที่ปิดงานเกิน 1 เดือนอัตโนมัติ และปุ่ม "ลบใบแจ้งซ่อม" ของ admin

Storage ฟรีของ Supabase มี 1 GB และรูปคือสิ่งที่กินพื้นที่ งานนี้ลบรูปของใบที่ปิดงานไปแล้วเกิน 1 เดือน โดยใบ ประวัติ และรายงานยังอยู่ครบ และให้ admin ลบใบที่แจ้งผิดหรือแจ้งซ้ำได้ทีละใบ

**Data shape:** ไม่มีตารางใหม่ "ใบที่ปิดงานเมื่อไร" คือเวลาของ event ล่าสุดที่ `to_status = 'closed'` ของใบที่สถานะยังเป็น `closed` (ปิดแล้วเปลี่ยนต่อไม่ได้)

- `expired_closed_photos(p_days, p_limit)` คืน `(id, storage_path)` ของรูปที่ครบกำหนด เรียกได้เฉพาะ service role
- Edge Function `purge-photos` (`verify_jwt = false`, ตรวจ header `x-webhook-secret` เหมือน `notify-ticket-event`) ลบไฟล์ใน Storage ก่อน แล้วจึงลบแถว `ticket_attachments` ทีละชุด รันซ้ำได้ เพราะการลบไฟล์ที่ไม่มีแล้วไม่ทำอะไร
- pg_cron เรียก `request_photo_purge()` ทุกวันเวลา 02:00 น. (เวลาไทย) ซึ่ง post ไปที่ Vault secret `purge_function_url` ถ้าไม่มี secret ก็ไม่ทำอะไร
- RPC `delete_ticket(p_ticket_id)` เฉพาะ admin ที่ active ลบใบ (ประวัติ ความคิดเห็น รูป และแจ้งเตือนถูกลบตาม) ปรับสถานะอุปกรณ์ด้วย `sync_equipment_status` และคืน path ของรูป เพื่อให้ client ลบไฟล์ต่อ นโยบาย Storage ให้ admin ลบได้เฉพาะไฟล์ที่ไม่ได้ผูกกับใบใดแล้ว

**Files:**
- Create: `supabase/migrations/0012_ticket_delete_photo_purge.sql`, `supabase/tests/ticket_delete.sql`, `supabase/functions/purge-photos/{index.ts,handler.ts,handler.test.ts}`, `packages/api/test/deleteTicket.test.ts`, `apps/web/components/DeleteTicket.tsx` (และเทสต์)
- Modify: `supabase/config.toml`, `supabase/seed.sql`, `packages/api/src/{tickets.ts,errors.ts,database.types.ts}`, `apps/web/app/(app)/tickets/[id]/page.tsx`, `README.md`, `AGENTS.md`

- [x] **Step 1: เทสต์ที่ล้มเหลว** pgTAP: ช่างและผู้แจ้งเรียก `delete_ticket` ไม่ได้, admin ลบแล้วแถวที่เกี่ยวข้องหาย, อุปกรณ์ที่กำลังซ่อมกลับเป็นใช้งาน, `expired_closed_photos` คืนเฉพาะรูปของใบที่ปิดเกินกำหนด, client เรียกไม่ได้; handler: ไม่มี secret ได้ 401, ลบไฟล์ก่อนแถว, ไฟล์ลบไม่สำเร็จแล้วไม่ลบแถว
- [x] **Step 2: migration, Edge Function, api `deleteTicket(db, id)`**
- [x] **Step 3: เว็บ** หน้าใบแจ้งซ่อมของ admin มีปุ่ม "ลบใบแจ้งซ่อม" ที่ต้องกดยืนยันอีกครั้ง ลบแล้วกลับไปหน้ารายการ
- [x] **Step 4: รัน** `corepack pnpm test`, `corepack pnpm test:db`, `corepack pnpm typecheck`, `corepack pnpm test:e2e` และลองในเบราว์เซอร์
- [x] **Step 5: ขึ้น cloud** `supabase db push --remote`, `supabase functions deploy purge-photos --remote`, สร้าง Vault secret `purge_function_url` (ผู้ใช้อนุมัติก่อน) — ตรวจบน cloud แล้ว 2026-12-08: `purge-photos` ACTIVE, Vault `purge_function_url` มีแล้ว และ cron `purge-closed-photos` สำเร็จทุกวันใน 7 วันล่าสุด
- [x] **Step 6: Commit**

---

## ฟีเจอร์จากระบบ Repair Management System (Google Apps Script)

ระบบ `MORk2548/Repair-Management-System` (Apps Script + Google Sheets) มีฟีเจอร์ที่ระบบนี้ยังไม่มี Task 16–29 แปลงมาเป็น TypeScript บนโครงเดิม (กฎใน `packages/core`, สิทธิ์และการเปลี่ยนแปลงใน RLS/RPC, การเรียกใน `packages/api`) ใช้เป็นข้อมูลอ้างอิงเท่านั้น ไม่คัดลอกโค้ด

**ขอบเขตที่ผู้ใช้เลือก (2026-11-28):**
- ไม่เพิ่มบทบาท Officer/Director งานของสองบทบาทนี้ให้ `admin` ทำ (Officer ของเดิม ≈ admin, Director ≈ admin แบบดูอย่างเดียว)
- เพิ่มตาราง **สาขา** แยกจากแผนก
- เว็บได้ทุกฟีเจอร์; แอปมือถือได้เฉพาะฟีเจอร์ของงานซ่อม (สาขาในฟอร์ม, ป้ายเกินกำหนด, เปิดงานแทน, ค่าใช้จ่ายและรูปหลังซ่อม, กรอบยืนยันผล 7 วัน) ส่วน ทะเบียนทรัพย์สิน, PM, ปฏิทิน, Dashboard, รายงาน ทำบนเว็บเท่านั้น
- ข้ามส่วนที่ Supabase ทำแทนอยู่แล้ว: session และแฮชรหัสผ่านเอง, ล็อกบัญชีหลังล็อกอินผิด (Auth จำกัดความถี่ให้), อัปโหลด Drive แบบ chunk และล้างไฟล์ค้าง, สำรอง Spreadsheet รายวัน, ตรวจคอลัมน์ชีต, clasp
- ไม่แตะ Web Push (Task 14) ฟีเจอร์ใหม่ที่ต้องแจ้งเตือนใช้ช่องทางเดิมผ่าน `ticket_events` เท่านั้น

| ระบบเดิม | ในระบบนี้ | Task |
|---|---|---|
| สาขา (`Branches`, `branch` ในผู้ใช้/งาน/ทรัพย์สิน), อีเมลงานใหม่ถึงเจ้าหน้าที่สาขานั้น | ตาราง `branches`, `branch_id` ใน `profiles`/`tickets`/`equipment`, ผู้รับแจ้งเตือนใบใหม่ตามสาขา | 16 |
| เปลี่ยนรหัสผ่านเองโดยกรอกรหัสเดิม, ออกจากระบบอุปกรณ์อื่น; admin ตั้งรหัสใหม่ให้; ห้ามลดบทบาท admin คนสุดท้าย; ปิดบัญชีไม่ได้ถ้ายังมีงานกำลังซ่อมหรือแผน PM | `/account` เปลี่ยนรหัสผ่าน, `admin-users` action ใหม่และกฎใหม่ | 17 |
| ป้าย "รอรับงานเกิน 1 วัน", เรียงงานค้างก่อน, ตัวกรอง "เกินกำหนด" | `packages/core/src/overdue.ts` ใช้ทั้งเว็บและแอป | 18 |
| เปิดงานแทนผู้แจ้ง (โทรศัพท์/มาแจ้งด้วยตนเอง/อีเมล) | RPC `create_ticket_on_behalf`, `tickets.intake_channel` | 19 |
| ค่าใช้จ่ายจริงตอนปิดงาน, รูปหลังซ่อม | `tickets.repair_cost`, `ticket_attachments.kind` | 20 |
| ผู้แจ้งยืนยันผลภายใน 7 วัน ไม่กดถือว่ายืนยัน | pg_cron ปิดใบ `done` ที่เกิน 7 วันอัตโนมัติ, แถบ "รอยืนยันผล" | 21 |
| Dashboard 4 ตัวเลข, งานตามหมวด, งานรายเดือน 6 เดือน, สีหมวด | `/dashboard`, RPC `dashboard_summary()`, `categories.color` | 22 |
| ทะเบียนทรัพย์สิน: ประเภท, ยี่ห้อ, ชื่อเครื่อง, วันซื้อ, วันหมดประกัน, สถานะชำรุด, ช่างเพิ่มและแก้บางช่องได้, ประวัติซ่อมและค่าใช้จ่ายรวม | ขยาย `equipment`, ตาราง `equipment_types`, `/equipment` | 23 |
| นำเข้าทรัพย์สินจาก CSV, แบบฟอร์มนำเข้า, ข้ามแถวซ้ำพร้อมเลขบรรทัด | `packages/core/src/equipmentCsv.ts`, RPC `import_equipment` | 24 |
| ประเภทการตรวจเช็ค (รายการตรวจทีละข้อ), แผน PM ทุก N วัน/สัปดาห์/เดือน | ตาราง `check_types`, `maintenance_plans`, `packages/core/src/pm.ts` | 25 |
| บันทึกผลตรวจรายข้อ ล่วงหน้าไม่เกิน 7 วัน รอบละครั้ง ไม่ผ่านแล้วเปิดใบแจ้งซ่อมได้ทันที | ตาราง `inspections`, RPC `record_inspection` | 26 |
| ปฏิทินงาน 3 ชั้น (งานซ่อม, PM, วันหมดประกัน) มุมมองเดือน/สัปดาห์/กำหนดการ | `/calendar`, RPC `calendar_data(from, to)` | 27 |
| อีเมลเตือน PM ที่ครบหรือเกินกำหนดทุกเช้า | pg_cron + Edge Function `pm-reminders` | 28 |
| รายงาน 3 แท็บ (งานซ่อมตามสาขาพร้อมค่าใช้จ่าย, PM ตามแผน, ทรัพย์สิน), ส่งออก CSV, พิมพ์ | ขยาย `/admin/reports` | 29 |

---

### Task 16: สาขา

**Data shape:** `branches(id int identity, name text unique (lower), is_active bool)`; `profiles.branch_id`, `tickets.branch_id`, `equipment.branch_id` (int → branches, null ได้) ใบที่ผู้แจ้งไม่เลือกสาขาใช้สาขาของผู้แจ้ง (default ใน trigger ก่อน insert) RLS อ่านได้ทุกคนที่ active เหมือน `departments` เขียนได้เฉพาะ admin ปิดสาขาที่ยังมีผู้ใช้ที่ active อยู่ไม่ได้ (`branch_in_use`)

- แจ้งเตือนใบใหม่ (`new`) ส่งถึง admin และช่างที่ไม่มีสาขา (ทีมกลาง) หรือสาขาตรงกับใบ: payload ของ trigger เพิ่ม `branch_id`, `listStaffIds()` คืนสาขาของแต่ละคน, `recipientsFor` กรองด้วย `staffForBranch`
- seed: สาขา "สำนักงานใหญ่" และ "สาขา 2" ผู้แจ้ง seed อยู่สำนักงานใหญ่ ส่วน admin และช่างไม่มีสาขา (ทีมกลาง)

**Files:**
- Create: `supabase/migrations/0013_branches.sql`, `supabase/tests/branches.sql`
- Modify: `supabase/seed.sql`, `packages/core/src/{admin.ts,notify.ts,ticket.ts}` (+ tests), `supabase/functions/notify-ticket-event/{process.ts,process.test.ts,index.ts}`, `supabase/functions/admin-users/handler.ts` (+test), `packages/api/src/{lookups.ts,admin.ts,rows.ts,tickets.ts,database.types.ts}`, `apps/web` (`/admin/lists` แท็บสาขา, ฟอร์มผู้ใช้, `TicketForm`, หน้ารายละเอียด), `apps/mobile/app/tickets/{new,[id]}.tsx`

- [x] **Step 1: เทสต์ที่ล้มเหลว** pgTAP: ใบไม่ระบุสาขาได้สาขาผู้แจ้ง, ผู้แจ้งปิดสาขาไม่ได้, ปิดสาขาที่มีผู้ใช้ไม่ได้; core: `recipientsFor('new')` ได้เฉพาะช่างสาขาเดียวกันและทีมกลาง; process: payload ที่มี `branch_id`
- [x] **Step 2: migration, core, function, api** `listBranches(db, { includeInactive })`, `saveBranch(db, input)`
- [x] **Step 3: เว็บและแอป** แท็บ "สาขา" ใน `/admin/lists`, ช่องสาขาในฟอร์มผู้ใช้และฟอร์มแจ้งซ่อม (ค่าเริ่มต้นสาขาของผู้แจ้ง), แสดงสาขาในรายละเอียดใบ
- [x] **Step 4: รัน** `corepack pnpm test`, `corepack pnpm test:db`, `corepack pnpm typecheck`
- [x] **Step 5: Commit** `feat: branches`

---

### Task 17: รหัสผ่านและกฎการปิดบัญชี

- `/account` มีฟอร์ม "เปลี่ยนรหัสผ่าน": รหัสเดิม, รหัสใหม่ (ตาม `PASSWORD_RULES`), ยืนยัน ตรวจรหัสเดิมด้วย `signInWithPassword` ของอีเมลตัวเองก่อน แล้ว `updateUser` และ `signOut({ scope: 'others' })` ให้อุปกรณ์อื่นออกจากระบบ (`changeMyPassword` ใน `@repair/api`, schema `changePasswordSchema` ใน core) รหัสเดิมผิดแสดง "รหัสผ่านเดิมไม่ถูกต้อง"
- `admin-users` action `sendPasswordReset` ส่งอีเมลตั้งรหัสใหม่ (`resetPasswordForEmail` ไปที่ `/auth/confirm` → `/set-password`); ปุ่ม "ส่งลิงก์ตั้งรหัสผ่านใหม่" ในแถวผู้ใช้
- `admin-users` ปฏิเสธ (409) การปิดบัญชีที่ยังเป็นผู้รับผิดชอบใบ `assigned`/`in_progress` หรือแผน PM ที่ใช้งานอยู่ (`ผู้ใช้นี้ยังรับผิดชอบงาน RQ-… และแผน PM N แผน กรุณาส่งต่อก่อนปิดบัญชี`; นับแผนเมื่อ Task 25 เสร็จ) กฎ "admin คนสุดท้าย" ของระบบเดิมไม่ต้องเพิ่ม เพราะผู้เรียกเป็น admin ที่ active เสมอและลดบทบาทหรือปิดบัญชีตัวเองไม่ได้อยู่แล้ว จึงยังเหลือ admin อย่างน้อยหนึ่งคนเสมอ

**Files:** Modify `packages/core/src/{admin.ts,password.ts}` (+tests), `supabase/functions/admin-users/{handler.ts,handler.test.ts,index.ts}`, `packages/api/src/{account.ts,admin.ts}`, `apps/web/app/(app)/account/page.tsx`, Create `apps/web/components/ChangePasswordForm.tsx` (+test), Modify `apps/web/components/UserRow.tsx`

- [x] **Step 1: เทสต์ที่ล้มเหลว** handler: งานค้าง, reset; core schema; component: รหัสเดิมผิด, สำเร็จแล้วล้างฟอร์ม
- [x] **Step 2: ทำให้ผ่าน** และ api test ของ `changeMyPassword`
- [x] **Step 3: รัน และ Commit** `feat: change own password and safer account deactivation`

---

### Task 18: ป้ายเกินกำหนดและเรียงงานค้าง

`packages/core/src/overdue.ts`: `OVERDUE_RULES` ตารางเดียว (`new` เกิน 24 ชั่วโมง → "รอรับงานเกิน 1 วัน"), `overdueLabel(ticket, now)`, `compareOpenFirst(a, b, now)` (เปิดอยู่ก่อน → เกินกำหนดก่อน → ด่วนก่อน → เก่าก่อน) api `listTickets` รับ `overdue: true` (สถานะ `new` และ `created_at < now() - 1 day`)

- เว็บ: ป้ายใน `TicketTable` และหน้ารายละเอียด, ตัวกรองสถานะของ admin มี "เกินกำหนด", แท็บ "งานของฉัน" และ "คิวใบใหม่" ของช่างเรียงตาม `compareOpenFirst` ภายในหน้าที่โหลด (การแบ่งหน้ายังเรียงใบล่าสุดก่อน)
- แอป: ป้ายในรายการและรายละเอียด, ชิป "เกินกำหนด" ของ admin

- [x] **Step 1: เทสต์** core (ขอบ 24 ชั่วโมงพอดี, ใบปิดแล้วไม่มีป้าย, ลำดับ), api (`overdue`), component เว็บและแอป
- [x] **Step 2: ทำให้ผ่าน** **Step 3: รัน และ Commit** `feat: overdue badge and open-first ordering`

---

### Task 19: เปิดงานแทนผู้แจ้ง (admin)

**Data shape:** `tickets.intake_channel` enum `self` (default), `phone`, `walk_in`, `email` RPC `create_ticket_on_behalf(p_reporter_id, p_channel, p_input jsonb)` เฉพาะ admin ที่ active, ผู้แจ้งต้อง active, channel ห้ามเป็น `self`; ใบเป็นของผู้แจ้ง (ผู้แจ้งเห็นใน "ใบของฉัน"), สาขาเริ่มต้นตามผู้แจ้ง, event `created` ของใบเก็บ `actor_id` = admin และ `detail` = `เปิดงานแทนโดย <ชื่อ> (<ช่องทาง>)` ผู้แจ้งได้รับแจ้งเตือน "เปิดงานแจ้งซ่อมให้คุณแล้ว" (ผู้รับของ `new` เพิ่มผู้แจ้งเมื่อ actor ไม่ใช่ผู้แจ้ง; `messageFor`/`buildEmail` รับ audience `reporter`) event `created` เก็บรหัสช่องทางใน `detail` และ timeline แสดงด้วย `intakeNote` หน้า `/tickets/new` ของ admin จึงเป็น "เปิดงานแทนผู้แจ้ง" เสมอ รูปอัปโหลดโดย admin ได้ (นโยบาย storage ให้ admin อัปโหลดใบใดก็ได้อยู่แล้ว — ตรวจ)

- core: `INTAKE_CHANNEL_LABELS`, `onBehalfSchema`; เว็บ `/tickets/new` ของ admin มีขั้นแรก "ผู้แจ้ง" (ค้นจากรายชื่อผู้ใช้ที่ active) และ "ช่องทางที่รับแจ้ง"; แอปเหมือนกันด้วยชิป

- [x] **Step 1: เทสต์** pgTAP (ไม่ใช่ admin ถูกปฏิเสธ, ผู้แจ้งปิดใช้งาน, ผู้แจ้งเห็นใบ, event detail), notify recipients, api `createTicketOnBehalf`, component
- [x] **Step 2–3: ทำให้ผ่าน รัน Commit** `feat: open a ticket on behalf of a reporter`

---

### Task 20: ค่าใช้จ่ายและรูปหลังซ่อม

**Data shape:** `tickets.repair_cost numeric(12,2) check (>= 0)` ตั้งตอน `in_progress → done` ผ่าน `transition_ticket(..., p_cost)` (ไม่บังคับ); `ticket_attachments.kind` `before` (default) | `after` ช่างผู้รับผิดชอบหรือ admin แนบรูป `after` ได้ขณะใบเป็น `in_progress`/`done` ไม่เกิน 5 รูป (นับแยกจาก `before`) ประวัติใบแสดง "ค่าใช้จ่าย 1,250.00 บาท"

- core: `costSchema` (ตัวเลข ≥ 0 ทศนิยม 2 ตำแหน่ง ข้อความไทย), `formatBaht`
- เว็บและแอป: ช่อง "ค่าใช้จ่ายจริง (บาท)" และ "รูปหลังซ่อม" ในแผง "เสร็จงาน", หน้ารายละเอียดแยก "รูปก่อนซ่อม" / "รูปหลังซ่อม"

- [x] **Step 1: เทสต์** pgTAP (cost ติดลบถูกปฏิเสธ, ผู้แจ้งแนบ after ไม่ได้, นับ 5 รูปแยกชนิด), core, api, component
- [x] **Step 2–3: ทำให้ผ่าน รัน Commit** `feat: repair cost and after-repair photos`

---

### Task 21: กรอบยืนยันผล 7 วัน

ผู้แจ้งมีปุ่ม "ปิดงาน" และ "ขอแก้ไขใหม่" อยู่แล้ว (Task 4/7) งานนี้เพิ่ม: ใบ `done` ที่ไม่มีใครกดภายใน 7 วัน (`CONFIRM_DAYS` ใน core) ถูกปิดอัตโนมัติด้วย pg_cron `auto-close-done` ทุกชั่วโมง เรียก `auto_close_done_tickets()` (service role เท่านั้น) ซึ่งเขียน event `closed` ที่ `actor_id` null และ `detail` "ปิดอัตโนมัติ: ผู้แจ้งไม่ยืนยันผลภายใน 7 วัน"; "ขอแก้ไขใหม่" ต้องมีเหตุผล (ยังไม่มี จึงเพิ่ม: `transition_ticket` ปฏิเสธ `reason_required` เมื่อไม่ส่ง `p_resolution` ตอน `done → in_progress` และเก็บเหตุผลใน detail ของ event; ช่อง "อาการที่ยังพบ"); หน้า `/tickets` ของผู้แจ้งมีแถบ "มี N ใบรอยืนยันผลการซ่อม" พร้อมเวลาที่เหลือ (`confirmDeadline(doneAt)`) ทั้งเว็บและแอป

- [x] **Step 1: เทสต์** pgTAP (ใบ done 8 วันถูกปิด, 6 วันไม่ถูก, client เรียกไม่ได้, `sync_equipment_status` ถูกเรียก), core deadline, component
- [x] **Step 2–3: ทำให้ผ่าน รัน Commit** `feat: auto-close tickets not confirmed within 7 days`

---

### Task 22: Dashboard (เว็บ)

`/dashboard` (ทุกบทบาท, เมนูแรกใน `SideNav`): 4 การ์ด ทั้งหมด / รอรับงาน (`new`+`assigned`) / กำลังซ่อม / เสร็จสิ้น (`done`+`closed`), จำนวนตามหมวดพร้อมสีหมวด, จำนวนใบรายเดือน 6 เดือนล่าสุด (เวลาไทย) เป็นแท่ง CSS (ไม่มีไลบรารีกราฟ ตารางยังเป็นข้อมูลสำหรับ screen reader เหมือน `CountTable`) ข้อมูลจาก RPC `dashboard_summary()` ที่นับเฉพาะใบที่ผู้เรียกเห็น (`can_see_ticket`) `categories.color` (`#RRGGBB`, ค่าเริ่มต้นต่อหมวด) แก้ได้ใน `/admin/lists`

- [x] **Step 1: เทสต์** pgTAP (ผู้แจ้งนับเฉพาะใบตัวเอง, เดือนตามเวลาไทย), api schema, component
- [x] **Step 2–3: ทำให้ผ่าน รัน Commit** `feat: dashboard`

---

### Task 23: ทะเบียนทรัพย์สิน (เว็บ)

**Data shape:** `equipment_types(id, name unique, is_active)` seed 5 ประเภท (Desktop PC, Notebook, Monitor, Printer / Scanner, อุปกรณ์เครือข่าย); `equipment` เพิ่ม `type_id`, `brand`, `host_name`, `purchase_date date`, `warranty_expires_on date`, `note`, `branch_id` (Task 16), `updated_at`; enum `equipment_status` เพิ่ม `defect` (ชำรุด ไม่ถูก sync เปลี่ยนอัตโนมัติเหมือน `retired`) `serial_no` ห้ามซ้ำแบบไม่สนตัวพิมพ์ (unique index บน `lower(serial_no)` ที่ไม่ว่าง → `DuplicateSerialError`) รหัสทรัพย์สินออกอัตโนมัติ `AST-00001` เมื่อไม่กรอก (sequence)

- สิทธิ์: admin เพิ่ม/แก้ทุกช่อง; ช่างเพิ่มได้ และแก้ได้เฉพาะ `install_location`, `user_name`, `department_id`, `note` (trigger `equipment_technician_columns` ปฏิเสธช่องอื่นด้วย `forbidden`); ผู้แจ้งไม่เห็นเมนู (แต่ยังอ่านแถวได้สำหรับ picker เหมือนเดิม)
- `/equipment` (admin, ช่าง): ค้นหา, กรองประเภท/สถานะ/สาขา, ฟอร์มเพิ่ม/แก้ตามสิทธิ์, หน้า `/equipment/[id]` แสดงข้อมูลและประวัติการซ่อมทั้งหมดพร้อมค่าใช้จ่ายรวม (`getEquipmentHistory`) `/admin/equipment` เดิมย้ายมาที่นี่ (redirect)
- picker ในฟอร์มแจ้งซ่อมค้นหา `brand`, `host_name` ด้วย และเติมสถานที่/สาขาของอุปกรณ์ให้

- [x] **Step 1: เทสต์** pgTAP (ช่างแก้ช่องที่ห้าม, S/N ซ้ำ, รหัสอัตโนมัติ, defect ไม่ถูก sync), core schema, api, component
- [x] **Step 2–3: ทำให้ผ่าน รัน Commit** `feat: full equipment register`

---

### Task 24: นำเข้าทรัพย์สินจาก CSV (เว็บ)

`packages/core/src/equipmentCsv.ts`: `EQUIPMENT_CSV_COLUMNS` (หัวคอลัมน์ภาษาไทยคงที่), `equipmentCsvTemplate()` (UTF-8 BOM), `parseEquipmentCsv(text)` → `{ rows, errors: [{ line, message }] }` (รองรับเครื่องหมายคำพูดและขึ้นบรรทัดในช่อง, วันที่ `yyyy-MM-dd` ค.ศ.) RPC `import_equipment(p_rows jsonb)` (admin) เพิ่มทีละแถวใน transaction เดียว ข้ามแถวที่ S/N มีแล้ว หรือไม่มี S/N แต่ชื่อและประเภทตรงกับที่มีแล้ว คืน `{ inserted, skipped: [{ line, reason }] }` นำเข้าไฟล์เดิมซ้ำจึงไม่เพิ่ม ปุ่ม "ดาวน์โหลดแบบฟอร์มนำเข้า" และ "นำเข้า CSV" ใน `/equipment` แสดงผลเป็นรายการเลขบรรทัด

- [x] **Step 1: เทสต์** core (คำพูด, BOM, วันที่ผิด, ประเภทไม่มี), pgTAP (ซ้ำ, ไม่ใช่ admin), component
- [x] **Step 2–3: ทำให้ผ่าน รัน Commit** `feat: import equipment from CSV`

---

### Task 25: แผนบำรุงรักษา (PM) (เว็บ)

**Data shape:** `check_types(id, name unique, items text[] (1–30 ข้อ), is_active)` seed 2 ประเภท; `maintenance_plans(id, equipment_id, check_type_id, assignee_id → profiles (ช่างหรือ admin ที่ active), unit enum day|week|month, every int 1–365, start_date date, note, is_active, created_at, updated_at)` unique บางส่วน `(equipment_id, check_type_id) where is_active` ไม่มีการลบ (พักแผนแทน) ปิดประเภทการตรวจที่ยังมีแผนที่ใช้งานไม่ได้ RLS: admin อ่าน/เขียนทั้งหมด, ช่างอ่านเฉพาะแผนของตน, ผู้แจ้งไม่เห็น

`packages/core/src/pm.ts`: `pmOccurrence(start, unit, every, k)` (รายเดือนยึดวันที่ของวันเริ่ม เดือนที่ไม่มีวันนั้นใช้วันสุดท้าย: 31 ม.ค. → 28/29 ก.พ. → 31 มี.ค.), `pmOccurrencesBetween(plan, from, to, limit)`, `pmNextDue(plan, today)`; ฟังก์ชัน SQL `pm_due_dates(start, unit, every, from, to)` คำนวณแบบเดียวกัน และ `packages/core/test/pm.parity.db.test.ts` เทียบผล core กับ SQL

`/maintenance` แท็บ "ประเภทการตรวจเช็ค" และ "แผน PM" (คอลัมน์ "รอบถัดไป") Task 17 เพิ่มกฎปิดบัญชีที่ยังมีแผน PM

- [x] **Step 1: เทสต์** core (ปลายเดือน, ปีอธิกสุรทิน, สัปดาห์), pgTAP (แผนซ้ำ, ช่างเห็นเฉพาะของตน, ปิดประเภทที่มีแผน), parity, component
- [x] **Step 2–3: ทำให้ผ่าน รัน Commit** `feat: preventive maintenance plans`

---

### Task 26: บันทึกผลตรวจ PM (เว็บ)

**Data shape:** `inspections(id, plan_id, due_date date, results jsonb [{item, ok}], result enum pass|fail, note ≤500, inspected_by, inspected_at, ticket_id null)` unique `(plan_id, due_date)` RPC `record_inspection(p_plan_id, p_due_date, p_results bool[], p_note, p_ticket jsonb null)`: ผู้รับผิดชอบแผนหรือ admin, `due_date` ต้องตรงรอบของแผน, ล่วงหน้าไม่เกิน 7 วัน (`PM_EARLY_DAYS`), ผลครบทุกข้อ, รอบละครั้ง (`already_recorded`), ถ้า fail และส่ง `p_ticket` (หัวข้อ, หมวด) สร้างใบแจ้งซ่อมผูกอุปกรณ์ สถานที่และสาขาตามอุปกรณ์ รายละเอียดคือ "ผลตรวจ PM <ประเภท> รอบ <วันที่> ไม่ผ่าน:" ตามด้วยรายการที่ไม่ผ่านและหมายเหตุ (ผู้แจ้งคือผู้บันทึกผล) ข้อความ error ทุกตัวเพิ่มใน `errors.ts`

หน้า `/maintenance/inspect?plan=&due=` (เปิดจากปฏิทิน Task 27 และจากตารางแผน) ติ๊กผลรายข้อ, ถ้ามีข้อไม่ผ่านมีตัวเลือก "เปิดใบแจ้งซ่อม" รอบที่บันทึกแล้วแสดงผลรายข้อ ผู้บันทึก และเลขใบ

- [x] **Step 1: เทสต์** pgTAP (วันไม่ตรงรอบ, ล่วงหน้า 8 วัน, ซ้ำ, ช่างคนอื่น, fail+ticket), api, component
- [x] **Step 2–3: ทำให้ผ่าน รัน Commit** `feat: record PM inspections`

---

### Task 27: ปฏิทินงาน (เว็บ)

`/calendar` (admin, ช่าง) RPC `calendar_data(p_from, p_to)` (ไม่เกิน 100 วัน) คืน 3 ชั้น: ใบแจ้งซ่อมตามวันที่แจ้ง (สถานะ, เกินกำหนด), รอบ PM ตามวันครบกำหนด (`due`/`overdue`/`done` พร้อมผล; ช่างเห็นเฉพาะแผนของตน), วันหมดประกันของอุปกรณ์ มุมมอง เดือน / สัปดาห์ / กำหนดการ เขียนเอง (grid CSS, ไม่ใช้ไลบรารี) เปิดปิดแต่ละชั้น ค้นหาข้อความ กรองสาขา สถานะ และผู้รับผิดชอบ PM คลิกใบไปหน้าใบ คลิก PM ไปหน้าบันทึกผล `packages/core/src/calendar.ts` จัดวันเป็นสัปดาห์ (เริ่มวันอาทิตย์ เวลาไทย) และสีของแต่ละชนิด

- [x] **Step 1: เทสต์** pgTAP (ช่วงเกิน 100 วัน, ช่างเห็น PM ของตน), core (grid เดือนข้ามปี) หน้าเป็น server component จึงตรวจด้วยการเปิดจริงในเบราว์เซอร์แทน component test; ช่องหนึ่งแสดงไม่เกิน 4 รายการ ที่เหลือเป็นลิงก์ "+N รายการ" ไปมุมมองกำหนดการ
- [x] **Step 2–3: ทำให้ผ่าน รัน Commit** `feat: work calendar`

---

### Task 28: อีเมลเตือน PM ทุกเช้า

pg_cron `pm-reminders` 00:07 UTC (07:07 เวลาไทย) เรียก `request_pm_reminders()` post ไป Vault `pm_reminders_function_url` ด้วย header `x-webhook-secret` (ไม่มี secret ไม่ทำอะไร) Edge Function `pm-reminders` (`verify_jwt = false`, `handler.ts` ไม่มี Deno import) อ่านรอบ PM ที่ครบกำหนดวันนี้หรือเกินกำหนดไม่เกิน 30 วันที่ยังไม่บันทึกผล (`pm_due_for_reminder()` service role) รวมเป็นอีเมลเดียวต่อผู้รับผิดชอบ (`buildPmReminderEmail` ใน core, escape HTML, หัวเรื่อง `[แจ้งซ่อม] งานตรวจเช็ค PM ที่ต้องทำ N รายการ`) idempotency key `pm:<วันที่>:<userId>` อีเมลปิดอยู่จนกว่าจะตั้ง `RESEND_API_KEY` และ `EMAIL_FROM` เหมือนเดิม

- [x] **Step 1: เทสต์** core builder, handler (401, จัดกลุ่ม, ส่งล้มเหลวไม่ขวางคนอื่น), pgTAP (`pm_due_for_reminder` ไม่รวมรอบที่บันทึกแล้วและแผนที่พัก)
- [x] **Step 2–3: ทำให้ผ่าน รัน Commit** `feat: daily PM reminder email`
- [x] **ขึ้น cloud** `supabase db push --remote`, `supabase functions deploy pm-reminders --remote`, สร้าง Vault secret `pm_reminders_function_url` (ผู้ใช้อนุมัติก่อน)

---

### Task 29: รายงานขยาย, ส่งออก CSV และพิมพ์ (เว็บ)

`/admin/reports` เป็น 3 แท็บ ใช้ช่วงวันที่และสาขาเดียวกัน (`?tab=&from=&to=&branch=`):
- **งานซ่อม**: ตารางเดิม + ตามสาขา (จำนวน, งานค้าง, เกินกำหนด, ค่าใช้จ่ายรวม) และค่าใช้จ่ายรวมทั้งหมด (ขยาย `ticket_summary(p_from, p_to, p_branch_id)`)
- **PM ตามแผน**: `pm_report(from, to, today)` (ไม่เกิน 366 วัน; `today` ไม่บังคับ ใช้ในเทสต์) รอบที่ครบกำหนดจนถึงวันนี้ แยกตามผู้รับผิดชอบ: ทั้งหมด, ตรวจแล้ว, ตรงเวลา, ผ่าน, ไม่ผ่าน, ค้าง, ร้อยละตามแผน รอบของแผนที่พักนับเฉพาะที่บันทึกแล้ว
- **ทรัพย์สิน**: `equipment_report(from, to, branch)` ต่ออุปกรณ์: จำนวนงานซ่อม (ไม่นับยกเลิก), ค่าใช้จ่าย, ผล PM ผ่าน/ไม่ผ่าน เรียงจากซ่อมบ่อยที่สุด
- ปุ่ม "ส่งออก CSV (สรุป)" และ "ส่งออก CSV (รายการ)" ต่อแท็บ (`packages/core/src/csv.ts` `toCsv(rows)` UTF-8 BOM, escape `" , \n`, กันสูตร: ข้อความขึ้นต้นด้วย `= + - @` ใส่ `'` นำหน้า) ปุ่ม "พิมพ์" กับ `@media print` ที่ซ่อนเมนูและปุ่ม

- [x] **Step 1: เทสต์** core csv, pgTAP (สาขา, ค่าใช้จ่าย, PM ตรงเวลา, ไม่ใช่ admin), api, component
- [x] **Step 2–3: ทำให้ผ่าน รัน Commit** `feat: report tabs, CSV export and print`

### Task 30: แก้ช่องโหว่จาก Security Audit กลุ่มที่ 1 (Medium)

จากรายงานตรวจความปลอดภัย 2026-11-30 แก้เฉพาะสองข้อที่ไม่แตะ schema, ข้อมูล หรือ flow การ login:
- **M-1 SSRF ผ่าน Web Push endpoint**: `notify-ticket-event` ส่ง Web Push เฉพาะ endpoint `https://` ที่โฮสต์เป็น push service ของเบราว์เซอร์ (`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `web.push.apple.com`, `*.notify.windows.com`) ไม่มี port หรือ user/password ใน URL; endpoint อื่นถูกข้ามและ log ไว้ (`process.ts` `isPushServiceEndpoint`)
- **M-2 Security headers**: `next.config.ts` `headers()` ใส่ `Content-Security-Policy: frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()` ทุกหน้า

- [x] **Step 1: เทสต์** `process.test.ts` endpoint ที่ไม่ใช่ push service ไม่ถูก fetch
- [x] **Step 2: ทำให้ผ่าน** แล้วตรวจ header จาก `next build` + `next start`
- [x] **Step 3: รัน Commit** `fix: allowlist web push endpoints and add security headers`

ข้อที่เหลือ (ต้องถามก่อนเพราะแตะ DB, auth หรือ dependency): ตรวจ endpoint ใน `save_web_push_subscription` ด้วย, `enable_signup = false`, `secure_password_change = true`, revoke `pm_due_dates` จาก anon, ลบไฟล์ลอยใน Storage, audit log ของแอดมิน, อัปเดต `next`, CSP เต็มรูปแบบ

### Task 31: แก้ช่องโหว่จาก Security Audit กลุ่มที่ 2 (งานเล็ก)

- **M-1 ชั้นที่ 2**: `save_web_push_subscription` (`0025_security_hardening.sql`) รับเฉพาะ endpoint ตามกฎเดียวกับ `isPushServiceEndpoint` อื่น ๆ raise `invalid_endpoint`; แถวเดิมในตารางไม่ถูกแตะ
- **L-5**: revoke `pm_due_dates` จาก `public, anon` (ผู้ใช้ที่ login แล้วยังเรียกได้)
- **L-1**: `supabase/config.toml` `enable_signup = false` (ระบบเชิญผู้ใช้เท่านั้น; ต้องปิด "Allow new users to sign up" บน cloud dashboard ด้วย)

- [x] **Step 1: เทสต์** pgTAP `web_push.sql` (endpoint ที่ไม่ใช่ push service ถูกปฏิเสธ) และ anon เรียก `pm_due_dates` ไม่ได้
- [x] **Step 2–3: ทำให้ผ่าน รัน Commit** `fix: check push endpoints in the database, close sign-up and pm_due_dates to anon`

### Task 32: แก้ช่องโหว่จาก Security Audit กลุ่มที่ 3 (ที่เหลือ)

- **L-2**: `secure_password_change = true` ตั้งรหัสผ่านใหม่ได้เฉพาะ session ที่ login ไม่เกิน 24 ชั่วโมง (เชิญ, รีเซ็ต และ `changeMyPassword` login ใหม่ก่อนเสมอ จึงไม่กระทบ) ต้องเปิด "Secure password change" บน cloud dashboard ด้วย
- **L-3**: storage policy `ticket_photos_insert` (`0026_security_hardening_2.sql`) รับไฟล์ในโฟลเดอร์ของใบงานได้ไม่เกิน 12 ไฟล์ (รูปก่อน 5 + หลัง 5 + เผื่อการอัปโหลดพร้อมกัน 2) นับด้วย `ticket_photo_object_count()`
- **L-4**: ตาราง `admin_audit_log` (`created_at`, `actor_id`, `action`, `target_id`, `detail jsonb`) อ่านได้เฉพาะ admin เขียนได้เฉพาะ `delete_ticket` (`ticket.delete` พร้อมเลขใบงาน หัวข้อ สถานะ ผู้แจ้ง) และ `admin-users` (`user.create`, `user.update`, `user.password_reset`) ผ่าน service role การบันทึกล้มเหลวไม่ทำให้การกระทำล้มเหลว แค่ log
- **CSP**: `middleware.ts` สร้าง nonce ต่อ request และส่ง `Content-Security-Policy` (`script-src 'nonce-…' 'strict-dynamic'`, `connect-src` เฉพาะ Supabase, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`)
- **L-6**: ไม่แก้ `postcss` ใน `next` อ่านเฉพาะ CSS ของเราเองตอน build จึงโจมตีไม่ได้ การ override เวอร์ชันเสี่ยงทำ build พังมากกว่า

- [x] **Step 1: เทสต์** pgTAP (ไฟล์ที่ 13 ในโฟลเดอร์ถูกปฏิเสธ, audit log ของการลบ, ไม่ใช่ admin อ่านไม่ได้), `handler.test.ts` (บันทึกแต่ละ action)
- [x] **Step 2: ทำให้ผ่าน** แล้วตรวจ CSP ในเบราว์เซอร์ทุกหน้า
- [x] **Step 3: รัน Commit**

### Task 33: Phase 1 จากการตรวจโปรเจกต์ 2026-12-01 (งานค้างของช่าง, หน้า error, เอกสารขึ้นระบบและ backup)

- **งานค้างของช่างตกหน้า**: "งานของฉัน" (เว็บ `?tab=mine` และแอป) แสดงเฉพาะใบที่ยังเปิด (`OPEN_STATUSES` ใน core: `new`, `assigned`, `in_progress`) แท็บใหม่ "ประวัติงาน" (`?tab=history`) แสดงใบที่ช่างคนนั้นเป็นผู้รับผิดชอบซึ่งจบแล้ว (`done`, `closed`, `cancelled`) `listTickets` รับ `statuses` (หลายสถานะ)
- **หน้า error ภาษาไทย**: `app/error.tsx` และ `app/(app)/error.tsx` (ข้อความไทย ปุ่ม "ลองใหม่"), `app/global-error.tsx`, `app/not-found.tsx`
- **README**: ขั้นขึ้นระบบจริงครบทุกฟังก์ชัน (`pm-reminders` และ Vault `pm_reminders_function_url`) และหัวข้อสำรองและกู้ข้อมูล (`supabase db dump` ฐานข้อมูล, `supabase storage cp` รูป, ทดลองกู้ลงฐานในเครื่อง)

- [x] **Step 1: เทสต์** mobile `tickets.test.tsx` (งานของฉันส่ง `statuses` ที่ยังเปิด, ประวัติงาน), web `error`/`not-found`, api `listTickets({ statuses })`
- [x] **Step 2: ทำให้ผ่าน** แล้วตรวจในเบราว์เซอร์ (`e2e/smoke.spec.ts`: ใบที่เสร็จแล้วออกจากงานของฉันไปอยู่ประวัติงาน, หน้า 404 ภาษาไทย)
- [x] **Step 3: Commit**

### Task 34: แจ้งเตือนเมื่อมีความเห็นใหม่

ความเห็นใหม่ไม่เคยแจ้งใคร ผู้แจ้งถามแล้วช่างไม่รู้ ทำให้ความเห็นเป็นเหตุการณ์แจ้งเตือนชนิดหนึ่งในตารางเดิม ไม่สร้างระบบใหม่
- `0027_comment_notify.sql`: trigger บน `ticket_comments` เพิ่มแถว `ticket_events` (`action = 'comment'`, ผู้เขียนเป็น actor) และ trigger `notify_ticket_event` ส่งทั้งแถวที่มี `to_status` และแถว `comment`
- core `notify.ts`: `NotifyKind = TicketStatus | 'comment'` (`notifyKind(action, toStatus)`) เป็น key ของ `RECIPIENTS` และ `MESSAGES`; `comment` ไปถึงผู้แจ้งและช่างผู้รับผิดชอบ หรือ admin ทุกคนเมื่อยังไม่มีช่าง (ตัดผู้เขียนออก) ข้อความ "ความเห็นใหม่ RQ-…" ไม่มีเนื้อความเห็น (อีเมลก็ไม่มี และไม่มีบรรทัดสถานะ)
- `notify-ticket-event` อ่าน `action` จาก payload; `Notification.kind` แทน `toStatus`; timeline ของใบงานไม่แสดงแถว `comment` เพราะความเห็นแสดงในส่วนความเห็นอยู่แล้ว

- [x] **Step 1: เทสต์** core `notify.test.ts`/`email.test.ts`, `process.test.ts`, `NotificationList.test.tsx`, pgTAP `notify.sql`, api `notifications.test.ts`
- [x] **Step 2: ทำให้ผ่าน รัน Commit**


### Task 35: แก้ไขรายละเอียดใบงาน

เลือกหมวดผิดแล้วแก้ไม่ได้ รายงานรายหมวดผิดถาวร
- `0028_edit_ticket.sql`: enum `ticket_event_action` เพิ่ม `edited`; RPC `update_ticket_details(p_ticket_id, p_expected_version, p_title, p_description, p_category_id, p_priority, p_location)` แก้ `title`, `description`, `category_id`, `priority`, `location` ได้โดย admin (ใบที่ยังไม่ปิดหรือยกเลิก) หรือผู้แจ้งเจ้าของใบขณะสถานะ `new`; อื่น ๆ `forbidden_edit`, version ไม่ตรง `version_conflict`; บันทึก event `edited` ที่ `detail` เป็นชื่อช่องที่เปลี่ยน (คั่นด้วย `,`) ไม่มีอะไรเปลี่ยนก็ไม่บันทึกและ version ไม่ขยับ; การเปลี่ยนอุปกรณ์ยังไม่ทำ (ต้องแยกช่องค้นหาอุปกรณ์ออกจาก `TicketForm` ก่อน)
- core `canEditTicket` (สิทธิ์เดียวกัน ใช้ซ่อนปุ่ม), `editTicketSchema` (เลือกช่องจาก `createTicketSchema`), `editedNote` แปลงชื่อช่องใน timeline (เว็บและแอป); api `updateTicketDetails` (`ForbiddenEditError`); เว็บ `EditTicketForm` ในหน้าใบงาน

- [x] **Step 1: เทสต์** pgTAP `edit_ticket.sql`, api, core `actions.test.ts`, web `EditTicketForm.test.tsx`
- [x] **Step 2: ทำให้ผ่าน รัน Commit**


### Task 36: ค้นหาและกรองใบงาน (เว็บ)

admin กรองได้แค่สถานะ หาใบเก่าไม่ได้
- `listTickets` รับ `q` (เลขใบหรือหัวข้อ ไม่สนตัวพิมพ์), `from`/`to` (วันที่แจ้งตามเวลาไทย ทั้งสองวันรวม), `categoryId`, `branchId`; `q` ค้นแบบ `imatch` ที่ escape อักขระพิเศษทุกตัว เหมือน `listEquipment` (`escapeRegex` ย้ายไป `postgrest.ts`); core `bangkokDayBounds`
- หน้า `/tickets` มีฟอร์ม GET ค้นหาทุกบทบาท และตัวกรองหมวด สาขา ช่วงวันที่สำหรับ admin; ลิงก์แบ่งหน้าเก็บค่าทั้งหมด; core `ticketSearchSchema` ตรวจค่า (วันที่ผิดแสดงข้อความไทยแล้วไม่กรอง)
- migration `0029_ticket_list_index.sql`: index `tickets (created_at desc, id desc)` ที่ทุกรายการและ cursor ใช้

- [x] **Step 1: เทสต์** api `listTickets` แต่ละตัวกรอง, core `ticketSearchSchema`, e2e ค้นหาด้วยหัวข้อ
- [x] **Step 2: ทำให้ผ่าน รัน Commit**


### Task 37: เบอร์โทรและแก้ชื่อตัวเอง

ช่างติดต่อผู้แจ้งไม่ได้ และผู้ใช้แก้ชื่อตัวเองไม่ได้
- `0030_profile_phone.sql`: `profiles.phone` (ตัวเลข ขีด ช่องว่าง วงเล็บ หรือ +, 9–20 ตัว) และ grant update (`display_name`, `phone`) ให้เจ้าของแถว (RLS `profiles_update` เดิม); `ticket_people` คืน `phone` ด้วย
- core `myProfileSchema`; api `updateMyProfile`, `Account.phone`, `TicketDetail.phones`; เว็บ `/account` ฟอร์มแก้ชื่อและเบอร์; หน้าใบงาน (เว็บและแอป) แสดงเบอร์ของผู้แจ้งและช่างเป็นลิงก์ `tel:`

- [x] **Step 1: เทสต์** pgTAP (แก้ role ตัวเองไม่ได้, แก้แถวคนอื่นไม่ได้), api, core, web `ProfileForm.test.tsx`
- [x] **Step 2: ทำให้ผ่าน รัน Commit**


### Task 38: พักงานรออะไหล่ คืนงานเข้าคิว และยกเลิกระหว่างซ่อม

งานที่รออะไหล่ค้างเป็น "กำลังดำเนินการ" ทำให้สถิติเพี้ยน ช่างรับงานผิดแล้วคืนไม่ได้ และใบที่เริ่มซ่อมแล้วยกเลิกไม่ได้
- สถานะใหม่ `on_hold` (รออะไหล่) อยู่ระหว่าง `in_progress` กับ `done` และนับเป็นงานเปิด (`OPEN_STATUSES`); `0031_on_hold_status.sql` เพิ่มค่า enum อย่างเดียว เพราะค่าใหม่ใช้ใน transaction เดียวกันไม่ได้
- `0032_hold_release_cancel.sql`: แถวใหม่ใน `status_transitions` (และ `TRANSITIONS` ใน core ให้ตรงกัน): `in_progress → on_hold` และ `on_hold → in_progress` (ช่างผู้รับผิดชอบ, admin), `on_hold → cancelled` และ `in_progress → cancelled` (admin), `assigned → new` (คืนงานเข้าคิว: ช่างผู้รับผิดชอบ, admin; ล้างช่างออก); `transition_ticket` ต้องมีเหตุผลสำหรับพักงานและคืนงาน (`reason_required`) และเก็บเป็น detail ของ event; `reassign_ticket` ส่งต่อจาก `on_hold` ได้; `sync_equipment_status` ถืออุปกรณ์ของใบ `on_hold` เป็น `under_repair`; dashboard นับ `on_hold` ใน "กำลังซ่อม", รายงานสาขานับเป็นงานค้าง, `admin-users` นับเป็นงานค้างเมื่อปิดบัญชีช่าง
- core: ตาราง `REASON_PROMPTS` (key `from>to`) เป็นที่เดียวที่บอกว่าการเปลี่ยนไหนต้องมีเหตุผลและชื่อช่องภาษาไทย ใช้ทั้งปุ่ม (`ticketActions`), ฟอร์ม (เว็บและแอป แทนแผง reopen เดิม) และบันทึกใน timeline (`reasonNote`); `eventLabel` เรียก `assigned → new` ว่า "คืนงานเข้าคิว"; แจ้งเตือนชนิดใหม่ `released` (ใบกลับเข้าคิว ไปถึงช่างและ admin แบบเดียวกับใบใหม่ ผู้แจ้ง และช่างที่ถือใบอยู่ ซึ่ง `transition_ticket` บันทึก event ก่อนล้างช่าง) และ `on_hold` (ผู้แจ้ง ช่าง และ admin); ยกเลิกแจ้งผู้แจ้งด้วย; ใบที่คืนเข้าคิวนับเกินกำหนดจากเวลาแจ้งเดิมตามกฎเดิม
- สีของ `.status-on_hold` (เว็บ ทั้งสองธีม) และ `statusColor` (แอป) ผ่าน 4.5:1

- [x] **Step 1: เทสต์** pgTAP `hold_release.sql`, parity, core `actions`/`notify`/`display`/`overdue`, web/mobile `StatusActions`, api
- [x] **Step 2: ทำให้ผ่าน รัน Commit**


### Task 39: หน้าการแจ้งเตือนในแอปมือถือ

แอปมีแค่แท็บใบงานและตั้งค่า ถ้าพลาด push ไปก็ไม่มีที่ดูย้อนหลัง
- แท็บใหม่ "แจ้งเตือน" (`app/(tabs)/notifications.tsx`) ใช้ `listNotifications`, `countUnread`, `markNotificationsRead` เหมือนเว็บ: แตะแล้วทำเครื่องหมายว่าอ่านและเปิดใบงาน, "อ่านทั้งหมด", ดึงลงเพื่อรีเฟรช, โหลดใหม่เมื่อกลับมาที่แท็บ; ตัวเลขยังไม่อ่านบนไอคอนแท็บ (`tabBarBadge`, อ่านใหม่ทุกครั้งที่เปลี่ยนหน้า); ข้อความจาก core `messageFor`

- [x] **Step 1: เทสต์** `test/notifications.test.tsx`
- [x] **Step 2: ทำให้ผ่าน รัน Commit**


### Task 40: บันทึกผลตรวจ PM ในแอปมือถือ

ช่างตรวจ PM ที่หน้างาน แต่บันทึกผลได้เฉพาะบนเว็บ
- แท็บ "งาน PM" (ช่างและ admin) แสดงรอบที่ยังไม่บันทึกผลจาก `getCalendar` (เกินกำหนดย้อนหลัง 30 วันเท่ากับอีเมลเตือน ถึงล่วงหน้า `PM_EARLY_DAYS`; `listPlans` ให้แค่รอบถัดไปจึงไม่เห็นรอบที่เลยมาแล้ว) เรียงตามวันครบกำหนด ป้ายเกินกำหนด/ครบกำหนด; แตะแล้วไปหน้า `pm/[plan].tsx` บันทึกผลรอบนั้น: แต่ละรายการตรวจเลือกผ่าน/ไม่ผ่าน, หมายเหตุ, เมื่อมีข้อไม่ผ่านเปิดใบแจ้งซ่อมได้ (หัวข้อ หมวด) แล้วเรียก `recordInspection`; ข้อผิดพลาดใช้ `INSPECTION_ERROR_MESSAGES` เหมือนเว็บ
- กฎเดิมทั้งหมดอยู่ใน `record_inspection()` อยู่แล้ว ไม่มี migration

- [x] **Step 1: เทสต์** `test/pm.test.tsx`
- [x] **Step 2: ทำให้ผ่าน รัน Commit**


### Task 41: ชื่อคนในใบงานแบบไม่ scan ทั้งตาราง และ index ของ tickets

view `ticket_people` (`0002`, `0030`) ไล่ tickets, events และ comments ทั้งหมดแล้วเรียก `can_see_ticket()` ทีละแถว ทุกครั้งที่เปิดหน้าใบงาน (ดู `explain` แล้ว: seq scan ทั้งสี่ตาราง) จึงช้าลงตามข้อมูลสะสม
- `0033_ticket_people_rpc.sql`: ลบ view แล้วสร้าง RPC `ticket_people(p_ticket_id uuid)` (security definer) คืน `id, display_name, phone` เฉพาะผู้แจ้ง ช่าง ผู้ทำ event และผู้เขียนความเห็นของใบนั้น เบอร์เฉพาะผู้แจ้งกับช่าง (กฎเดิมของ `0030`) และคืนว่างเมื่อผู้เรียกมองไม่เห็นใบ; `getTicket` เรียก RPC นี้แทน
- index `tickets(equipment_id)` และ `tickets(category_id)` (ประวัติอุปกรณ์, sync สถานะอุปกรณ์, รายงาน, ตัวกรองหมวด); `tickets(created_at desc, id desc)` มีแล้วใน `0029`

- [x] **Step 1: เทสต์** pgTAP `rls.sql`, `profile_phone.sql` (ใบที่มองไม่เห็นคืนว่าง), api `getTicket`
- [x] **Step 2: ทำให้ผ่าน รัน Commit**


### Task 42: CORS ของ admin-users และ CSP ที่ส่งซ้ำ

- `admin-users` ตอบ `Access-Control-Allow-Origin: *`: ให้ตอบเฉพาะ origin ของ `WEB_BASE_URL` (และ `localhost`/`127.0.0.1` พอร์ตใดก็ได้เมื่อ `WEB_BASE_URL` เป็น localhost เพื่อให้ dev 3000/3001/3100 และ e2e 3200 ใช้ได้โดยไม่ต้องตั้ง env เพิ่ม) พร้อม `Vary: Origin`; origin อื่นไม่ได้ header นี้ (Vercel preview หรือโดเมนใหม่ใน 12.4 ต้องแก้ secret `WEB_BASE_URL` ก่อน ฟอร์ม admin บนเบราว์เซอร์จึงจะใช้ได้; local Kong ใส่ `*` ทับเอง จึงเห็นผลเฉพาะบน cloud) กฎอยู่ใน `handler.ts` (`corsHeaders`) เพื่อให้ Vitest ทดสอบได้
- `next.config.ts` ส่ง `Content-Security-Policy: frame-ancestors 'none'` ซ้ำกับ CSP เต็มของ middleware: ลบออก header อื่นคงไว้ (`X-Frame-Options: DENY` ยังกันการ frame ไฟล์ static ที่ middleware ไม่ผ่าน)

- [x] **Step 1: เทสต์** `admin-users/handler.test.ts` (`corsHeaders`)
- [x] **Step 2: ทำให้ผ่าน รัน Commit**


### Task 43: CI บน GitHub Actions

ตอนนี้เทสต์รันแค่ในเครื่อง PR ที่ทำให้เทสต์พังจึงเข้า main ได้ และ PR #47 ที่ merge เข้าผิด branch ไม่มีอะไรเตือน
- `.github/workflows/ci.yml` รันทุก PR และทุก push เข้า main สองงานขนานกัน:
  - `check`: `corepack pnpm install --frozen-lockfile`, `typecheck`, `test` (core, web, mobile, Edge Functions), `--filter web build` (ค่า `NEXT_PUBLIC_*` ของ local stack ไม่ใช่ความลับ)
  - `db`: ตั้ง local Supabase บน runner (Docker มีอยู่แล้ว; ข้าม studio, imgproxy, logflare, vector, supavisor), คัดลอก `supabase/functions/.env.example`, แล้ว `test:db` และ `test:e2e` (ติดตั้ง Chromium); ล้มเหลวเก็บ Playwright trace เป็น artifact
- ไม่มีความลับใน CI: ทุกอย่างรันกับ local stack บน runner
- การบังคับให้ผ่าน CI ก่อน merge (branch protection) ผู้ใช้ตั้งเองใน GitHub

- [x] **Step 1:** เขียน workflow แล้วเปิด PR ดูให้เขียวทั้งสองงาน
- [x] **Step 2: Commit**

### Task 44: ป้าย QR ของอุปกรณ์

ผู้แจ้งมักไม่รู้รหัสทรัพย์สินของเครื่องตัวเอง จึงค้นอุปกรณ์ในฟอร์มไม่เจอหรือข้ามไป
- `/equipment/[id]` (admin และช่าง) แสดงป้าย QR ของลิงก์ `<origin>/tickets/new?equipment=<id>` พร้อมรหัสทรัพย์สิน ชื่อ และ "สแกนเพื่อแจ้งซ่อม"; ปุ่มพิมพ์พิมพ์เฉพาะป้าย (QR สร้างบน server เป็น SVG ด้วย `qrcode`)
- `/tickets/new?equipment=<id>` เลือกอุปกรณ์นั้นไว้ให้ (สถานที่และสาขาตามอุปกรณ์ เหมือนเลือกเอง); id ที่ไม่มีหรือเครื่องที่ปลดระวางแล้วไม่เลือกอะไร
- ยังไม่ได้เข้าระบบ: middleware ส่งไป `/login?next=<path>` และหลังเข้าสู่ระบบกลับไปที่เดิม; `next` ต้องเป็น path ในเว็บนี้ (ขึ้นต้น `/` ไม่ใช่ `//` หรือ `/\`) ไม่อย่างนั้นไป `/tickets`

- [x] **Step 1: เทสต์** `TicketForm.test.tsx` (อุปกรณ์ที่ส่งมา), `LoginForm.test.tsx` และ `lib/returnPath.test.ts`
- [x] **Step 2: ทำให้ผ่าน รัน Commit**


### Task 45: หน้าต่างแจ้งเตือนที่รับรายการจำนวนมากได้

`RECIPIENTS.new` ส่งใบใหม่ทุกใบไปหา admin และช่างทุกคน และใบหนึ่งมีราว 5 เหตุการณ์ บวกความเห็น ถ้ามีวันละ 15 ใบ admin จะได้วันละ 30–50 รายการ (ประมาณการ) `/notifications` แสดง 30 การ์ดเรียงต่อกัน การ์ดละราว 95px รวมเป็นราว 2,900px บนคอมพิวเตอร์ และไม่พอแม้แต่วันเดียว ป้ายใน `SideNav` นับรายการยังไม่อ่านทั้งหมด (`countUnread`) แต่รายการที่เก่ากว่า 30 อันล่าสุดเปิดดูไม่ได้เลย และตาราง `notifications` ไม่มีการลบของเก่า

**Data shape:** core `groupNotifications(items: Notification[]): NotificationGroup[]` โดย `NotificationGroup = { latest: Notification, count: number, unread: boolean }` (เลขใบและชื่อใบอ่านจาก `latest`) ใช้อันล่าสุดของใบเป็นหัวข้อ เรียงตาม `latest.id` จากใหม่ไปเก่า รวมกลุ่มเฉพาะรายการในหน้าที่โหลดมาแล้ว ใบเดียวกันจึงขึ้นซ้ำข้ามหน้าได้ ซึ่งยอมรับได้ การแบ่งวันใช้ `notificationSections(items, now)` (`bangkokToday` และข้อความวันนี้ / เมื่อวาน / `formatThaiDate`, จัดกลุ่มตามวันและเรียงวันใหม่ก่อน เพราะ event ที่ส่งช้าได้ id ใหม่กว่า event หลังจากมัน)

- api `listNotifications(db, { limit = 30, before?: number, unreadOnly?: boolean })` คืน `{ items, nextCursor }` เป็น keyset บน `id < before` (`id` เป็น identity จึงเรียงตามเวลา) แล้วย้ายผู้เรียกเดิมให้ครบ
- เว็บ `/notifications?filter=unread|all&before=` ใช้ค่าเริ่มต้น `unread` เมื่อมีรายการยังไม่อ่าน แถวละใบงาน 2 บรรทัด ตัดข้อความยาวเป็น "…": บรรทัดแรกเป็น `messageFor` ของรายการล่าสุด บรรทัดที่สองเป็นชื่อใบและ "และอีก N ความเคลื่อนไหว" เวลาอยู่ทางขวา หัวข้อแบ่งตามวัน และลิงก์ "โหลดเพิ่ม" เป็น GET ที่มี `before` ส่วน "อ่านทั้งหมด" ยังทำงานเหมือนเดิม คลิกแถวแล้วเปิดใบงาน การเปิดหน้าใบทำเครื่องหมายอ่านทั้งกลุ่มอยู่แล้วผ่าน `markNotificationsRead({ ticketId })`
- เว็บ: ปุ่มกระดิ่งใน `Topbar` (`aria-expanded`, ป้ายจำนวนยังไม่อ่าน) เปิดแผงลอยที่มีความสูงคงที่ (ราว 480px) แสดงสูงสุด 8 กลุ่มล่าสุด ปุ่ม "อ่านทั้งหมด" และลิงก์ "ดูทั้งหมด (N ยังไม่อ่าน)" ไป `/notifications` แผงโหลดรายการตอนเปิด ปิดเมื่อกด Escape คลิกนอกแผง หรือเปลี่ยนหน้า ที่ 760px ลงมา `Topbar` ถูกซ่อนอยู่แล้ว จึงใช้ลิงก์ในเมนูแทน ป้ายตัวเลขแสดงสูงสุด `99+` ทั้งเว็บ (`SideNav`, `SidebarMenu`) และมือถือ (`tabBarBadge`) ส่วน `aria-label` ยังบอกจำนวนจริง
- มือถือ `(tabs)/notifications.tsx` ใช้ `groupNotifications` เหมือนกัน มีชิป ยังไม่อ่าน / ทั้งหมด และโหลดเพิ่มเมื่อเลื่อนถึงท้าย (`onEndReached` กับ `nextCursor`) โดยทิ้งหน้าที่มาถึงหลังผู้ใช้เปลี่ยนชิปแล้ว เหมือน `(tabs)/tickets.tsx`
- `0034_notification_retention.sql`: pg_cron job `purge-read-notifications` รันทุกวัน ลบแถวที่ `read_at` เก่ากว่า 90 วัน ส่วนที่ยังไม่อ่านไม่ลบ ฟังก์ชันเรียกได้เฉพาะ service role

- [x] **Step 1: เทสต์** core `notifications.test.ts` (`groupNotifications`: รวมตามใบ นับ ยังไม่อ่านถ้ามีสักรายการ ลำดับ), api `notifications.test.ts` (`before`, `unreadOnly`, `nextCursor`), web `NotificationList.test.tsx` (แถวกลุ่ม หัวข้อวัน ลิงก์โหลดเพิ่ม), แผงกระดิ่ง (เปิด ปิดด้วย Escape สูงสุด 8 กลุ่ม), `SideNav.test.tsx` (`99+`), mobile `test/notifications.test.tsx` (ชิป โหลดเพิ่ม), pgTAP `notifications.sql` (purge ลบเฉพาะที่อ่านแล้วและเกิน 90 วัน)
- [x] **Step 2: ทำให้ผ่าน** แล้ว `gen:types`, รัน `test`, `test:db`, `test:e2e` และแก้ `AGENTS.md` ส่วน Notifications
- [x] **Step 3: Commit** `git commit -m "feat: grouped, paged notification list"`

### Task 46: ลบอุปกรณ์ในทะเบียนทรัพย์สิน

admin ลงทะเบียนอุปกรณ์ผิด (ซ้ำ หรือนำเข้า CSV ผิดแถว) แล้วเอาออกไม่ได้ ทำได้แค่เปลี่ยนเป็นปลดระวาง ซึ่งยังค้างอยู่ในรายการและตัวกรอง
- `0035_delete_equipment.sql`: RPC `delete_equipment(p_equipment_id int)` เฉพาะ admin (`forbidden`) ลบเฉพาะอุปกรณ์ที่ยังไม่มีใบแจ้งซ่อมหรือแผน PM เลย ไม่อย่างนั้น `equipment_in_use` (→ `EquipmentInUseError`) เพื่อไม่ให้ประวัติซ่อมหาย อุปกรณ์แบบนั้นให้ปลดระวางแทนเหมือนเดิม; ไม่มี id นั้น `not_found`; บันทึก `admin_audit_log` action `equipment.delete` พร้อมรหัสทรัพย์สินและชื่อ
- api `deleteEquipment(db, id)`; เว็บ `/equipment` แถวของ admin มีปุ่ม "ลบ" ที่ต้องกดยืนยันอีกครั้ง ("ยืนยันลบ <รหัส>" / "ยกเลิก") สำเร็จแล้วแสดง toast และ refresh; ถ้าใช้งานอยู่ แสดงว่าลบไม่ได้และให้ปลดระวางแทน ช่างไม่เห็นปุ่ม

- [x] **Step 1: เทสต์** pgTAP `delete_equipment.sql` (admin ลบได้และมี audit, ช่างไม่ได้, มีใบหรือแผนแล้วลบไม่ได้), api `equipment.test.ts`, web `admin.test.tsx` (ยืนยันก่อนลบ, ข้อความเมื่อใช้งานอยู่, ช่างไม่เห็นปุ่ม)
- [x] **Step 2: ทำให้ผ่าน** แล้ว `gen:types`, รัน `test`, `test:db`, `typecheck` และแก้ `AGENTS.md`
- [x] **Step 3: Commit** `git commit -m "feat: delete unused equipment from the register"`

### Task 47: ค้นหาผู้ใช้และทะเบียนทรัพย์สินได้ง่าย (เว็บ)

หน้าผู้ใช้ไม่มีการค้นหา ต้องไล่ตารางทั้งหน้า ส่วนทะเบียนทรัพย์สินมีช่องค้นหาแต่อยู่ใต้ฟอร์มเพิ่มและนำเข้า
- `apps/web/lib/directory.ts`: `filterUsers` (คำค้นในชื่อหรืออีเมล, บทบาท, แผนก, สาขา โดย `none` = ทีมกลาง, สถานะ `active`|`inactive`) และ `filterEquipment` (ย้ายตัวกรองเดิมออกจากหน้า เพิ่มแผนกและ SN จอ) เป็นฟังก์ชันล้วน ไม่แตะฐานข้อมูล
- `/admin/users`: ฟอร์ม GET ค้นหาอยู่บนสุด ฟอร์มเชิญผู้ใช้พับใน `<details>` แบบเดียวกับ "เพิ่มอุปกรณ์" มี "พบ N จาก M คน", ลิงก์ล้างตัวกรอง และแถวว่างเมื่อไม่พบ
- `/equipment`: ย้ายฟอร์มค้นหาขึ้นบนสุด พับการนำเข้า CSV ใน `<details>` เพิ่มตัวกรองแผนก ลิงก์ล้างตัวกรอง และแถวว่างเมื่อไม่พบ

- [x] **Step 1: เทสต์** `lib/directory.test.ts`
- [x] **Step 2: ทำให้ผ่าน รัน Commit**

### Task 48: หน้าสาขา แผนก หมวด ไม่ต้องเลื่อนยาว (เว็บ)

`/admin/lists` วางสาขา แผนก หมวด และประเภทอุปกรณ์ต่อกันเป็นหน้าเดียว แต่ละส่วนมีฟอร์มเพิ่มและตาราง ต้องเลื่อนนานกว่าจะเจอส่วนที่ต้องการ
- แท็บ `admin-tabs` แบบหน้ารายงาน (`?tab=branch|department|category|equipmentType`, ค่าเริ่มต้นสาขา) ชื่อแท็บมีจำนวนรายการ แสดงทีละส่วน
- ในแต่ละแท็บ ฟอร์มเพิ่มอยู่บนตาราง รายการที่ปิดใช้งานพับใน `<details className="panel fold">` ใต้ตาราง แบบหน้าผู้ใช้

- [x] **Step 1: ทำ ตรวจในเบราว์เซอร์ Commit** `feat(web): tabs for branches, departments and categories`

### Task 49: ช่างนัดวันเข้าซ่อม และขึ้นในปฏิทินงาน

ช่างอยากเลือกวันที่จะเข้าไปซ่อมแล้วเห็นในปฏิทิน แต่ปฏิทินวางใบงานตามวันที่แจ้ง ถ้าเพิ่มวันนัดเป็นอีกรายการ ใบเดียวจะขึ้นสองวัน
- `0036_scheduled_event.sql` เพิ่มค่า enum `scheduled` ใน `ticket_event_action` อย่างเดียว (ค่าใหม่ใช้ใน transaction เดียวกันไม่ได้)
- `0037_schedule_visit.sql`: `tickets.scheduled_on date` (วันนัดเข้าซ่อม วันเดียวต่อใบ); RPC `schedule_ticket(p_ticket_id, p_expected_version, p_date)` เป็นทางเดียวที่เปลี่ยนค่า: ช่างผู้รับผิดชอบหรือ admin ขณะใบเป็น `assigned`/`in_progress`/`on_hold` (ไม่งั้น `forbidden_schedule`), version ไม่ตรง `version_conflict`, วันก่อนวันนี้ (Bangkok) `invalid_date`, `null` = ยกเลิกนัด; ค่าเดิมไม่บันทึกซ้ำ; ไม่งั้น version + 1 และ event `scheduled` detail = วัน `yyyy-MM-dd` (ว่างเมื่อยกเลิก); trigger ล้างวันนัดเมื่อช่างผู้รับผิดชอบเปลี่ยน (ส่งต่อหรือคืนคิว คนใหม่นัดเอง); trigger แจ้งเตือนรับ action `scheduled` ด้วย; `calendar_data()` วางใบที่นัดแล้วบนวันนัด ใบที่ยังไม่นัดบนวันที่แจ้ง (ใบจึงขึ้นวันเดียว) และส่ง `scheduled_on`
- core: `NotifyKind` `scheduled` (ถึงผู้แจ้งและช่าง ตัดผู้ทำออก) ข้อความ "นัดเข้าซ่อม"; `eventLabel`/`scheduleNote` บน timeline; `canScheduleVisit`; `scheduleVisitSchema`
- api `scheduleTicket`, `Ticket.scheduledOn`, calendar `scheduledOn`
- เว็บ: แผง "นัดวันเข้าซ่อม" ในหน้าใบงาน แสดง "วันนัดเข้าซ่อม" ในรายละเอียด; ปฏิทินแสดงใบที่นัดแล้วเป็น "นัดซ่อม" สีของตัวเอง
- แอป: หน้าใบงานแสดงวันนัดและให้ช่างนัดได้

- [x] **Step 1: เทสต์** pgTAP `schedule_visit.sql`, core `notify`/`display`/`actions`/`ticket`, api, web/mobile component
- [x] **Step 2: ทำให้ผ่าน** แล้ว `gen:types`, รัน `test`, `test:db`, `typecheck` และแก้ `AGENTS.md`
- [x] **Step 3: Commit** `feat: technicians schedule a visit day shown on the calendar`

### Task 50: ย่อรูปบนเว็บก่อนอัปโหลด

รูปจากกล้องมือถือรุ่นใหม่มักเกิน 5 MB ฟอร์มเว็บจึงปฏิเสธทั้งชุด ทั้งที่แอปมือถือย่อรูปให้อยู่แล้ว (`apps/mobile/lib/photos.ts`)
- `apps/web/lib/photos.ts` `shrinkPhoto(file)`: อ่านรูปด้วย `createImageBitmap` (หมุนตาม EXIF) ถ้าด้านยาวเกิน 1600 px หรือไฟล์เกิน `MAX_PHOTO_BYTES` หรือชนิดไม่ใช่ JPEG/PNG/WebP วาดลง canvas ด้านยาว 1600 px แล้วบันทึกเป็น JPEG คุณภาพ 0.7 ชื่อไฟล์ลงท้าย `.jpg`; รูปที่เล็กและชนิดถูกอยู่แล้วคืนไฟล์เดิม (ภาพหน้าจอ PNG ยังคมเหมือนเดิม); อ่านรูปไม่ได้คืนไฟล์เดิม แล้วการตรวจเดิมแสดงข้อความไทย
- `TicketForm` (รูป) และ `StatusActions` (รูปหลังซ่อม) ย่อรูปทันทีที่เลือก ระหว่างย่อแสดง "กำลังย่อรูป…" และปิดปุ่มส่ง; คำอธิบายใต้ช่องบอกว่ารูปใหญ่จะถูกย่อให้อัตโนมัติ

- [x] **Step 1: เทสต์** web `lib/photos.test.ts` (รูปใหญ่ได้ JPEG ด้านยาว 1600, รูปเล็กคืนไฟล์เดิม, อ่านไม่ได้คืนไฟล์เดิม) และ component (ไฟล์ที่ส่งไป `attachPhoto` คือไฟล์ที่ย่อแล้ว)
- [x] **Step 2: ทำให้ผ่าน** รัน `test`, `typecheck` และลองในเบราว์เซอร์ด้วยรูปเกิน 5 MB
- [x] **Step 3: Commit** `feat(web): shrink photos before upload`

### Task 51: ลิงก์ที่พิมพ์ผิดเปิดหน้าไม่พบ ไม่ใช่หน้า error

ลิงก์ที่คัดลอกมาไม่ครบหรือพิมพ์ผิดส่งค่าแปลกไปถึงฐานข้อมูล Postgres ปฏิเสธ (`22P02` uuid ผิดรูป, `22003` ตัวเลขเกินขนาดคอลัมน์, เวลาอ่านไม่ได้) แล้วผู้ใช้เห็นหน้า "เกิดข้อผิดพลาด"
- core `ids.ts`: `parseRowId(raw)` (เลขจำนวนเต็มบวกไม่เกิน int ของ Postgres) คืน `null` เมื่อใช้ไม่ได้; `/equipment/[id]` และ `/tickets/new?equipment=` ใช้มัน (`/tickets/[id]` ที่ id ไม่ใช่ uuid เปิดหน้าไม่พบอยู่แล้ว เพราะ `getTicket` ถือ `22P02` เป็นไม่พบ e2e ล็อกไว้)
- core `encodeTicketCursor`/`decodeTicketCursor` ย้ายมาจาก `@repair/api`; `listTickets` cursor ที่อ่านไม่ได้ (ไม่ใช่ base64 JSON, เวลาอ่านไม่ได้, id ไม่ใช่ guid) ถูกทิ้ง ได้หน้าแรก
- `/notifications?before=` รับเฉพาะเลขที่ JavaScript เก็บได้ตรง (`Number.isSafeInteger`)

- [x] **Step 1: เทสต์** core `ids.test.ts`, e2e `smoke.spec.ts` (เปิดลิงก์ผิดแต่ละแบบแล้วเห็นหน้าไม่พบหรือหน้าแรก)
- [x] **Step 2: ทำให้ผ่าน** รัน `test`, `typecheck`, `test:e2e`
- [x] **Step 3: Commit** `fix(web): mistyped links open not-found pages`

### Task 52: ป้ายเกินกำหนดของงานที่รับแล้ว

งานที่ช่างรับแล้วแต่ค้างนานไม่มีป้ายเตือน มีแค่ใบใหม่ที่รอรับเกิน 1 วัน
- คอลัมน์ `tickets.stage_started_at` (`0038_stage_started_at.sql`) เวลาที่ใบงานเข้าสถานะปัจจุบันหรือได้ช่างคนปัจจุบัน trigger ตั้งเป็น `now()` เมื่อ `status` หรือ `assignee_id` เปลี่ยน ใบเก่าเติมจากเหตุการณ์สถานะหรือการส่งต่อล่าสุดใน `ticket_events`
- core `OVERDUE_RULES` แต่ละแถวบอก `since` (`createdAt` หรือ `stageStartedAt`): `new` เกิน 24 ชม. นับจากเวลาแจ้ง (เหมือนเดิม ใบที่คืนคิวก็นับจากเวลาแจ้ง), `assigned` เกิน 24 ชม. "รับงานแล้วยังไม่เริ่มเกิน 1 วัน", `in_progress` เกิน 72 ชม. "ซ่อมนานเกิน 3 วัน"; `on_hold` (รออะไหล่) ไม่มีกฎ เพราะหยุดรอโดยตั้งใจ
- `listTickets({ overdue })` (ตัวกรองเกินกำหนด, ภาพรวม) ใช้ทุกแถวของ `OVERDUE_RULES`; รายงานสาขา `ticket_summary` นับเกินกำหนดด้วยกฎเดียวกัน

- [x] **Step 1: เทสต์** core `overdue.test.ts`, pgTAP trigger และรายงาน, api `listTickets({ overdue })`
- [x] **Step 2: ทำให้ผ่าน** รัน `test`, `typecheck`, `test:db`, `test:e2e`
- [x] **Step 3: Commit** `feat: overdue labels for accepted work`

### Task 53: แถบชวนเปิดแจ้งเตือนบนเว็บ

ไม่มีแอปมือถือและไม่มีอีเมลแล้ว (Task 12.3, 12.4) ผู้ใช้จะรู้ความเคลื่อนไหวนอกเว็บได้ทาง Web Push เท่านั้น แต่ปุ่มเปิดอยู่ลึกในหน้าตั้งค่า บน cloud มีผู้ใช้เปิดไว้คนเดียว
- `components/PushPrompt.tsx` ในเลย์เอาต์หลังเข้าระบบ เหนือเนื้อหาของทุกหน้า ยกเว้น `/settings` ที่มี `PushToggle` อยู่แล้ว: อ่าน `readPushState`; สถานะ `off` แสดงปุ่ม "เปิดการแจ้งเตือน" (`enablePush`), `home-screen` บอกให้เพิ่มไปยังหน้าจอโฮมพร้อมลิงก์ไปหน้าตั้งค่า, สถานะอื่นไม่แสดงอะไร
- ปุ่ม "ไว้ทีหลัง" ซ่อนแถบ 7 วัน (localStorage `push_prompt_dismissed_at`); เปิดสำเร็จแล้วแถบหายและขึ้น toast; เบราว์เซอร์ปฏิเสธสิทธิ์แล้วแถบหาย (หน้าตั้งค่าอธิบายวิธีเปิดสิทธิ์)

- [x] **Step 1: เทสต์** `PushPrompt.test.tsx`
- [x] **Step 2: ทำให้ผ่าน** รัน `test`, `typecheck` และดูในเบราว์เซอร์
- [x] **Step 3: Commit** `feat(web): prompt to turn on notifications`

---

### Task 54: งานของช่างเรียงลำดับข้ามหน้า

แท็บงานของฉันและคิวใบใหม่ของช่างดึงทีละ 20 ใบตามเวลาแจ้งล่าสุด แล้วจึงเรียงเกินกำหนด ด่วน เก่าสุดเฉพาะในหน้านั้น ใบที่เกินกำหนดแต่แจ้งไว้นานจึงตกไปอยู่หน้าหลัง ๆ
- สองแท็บนี้เป็นงานที่ยังเปิดอยู่ จำนวนมีขอบเขต: ดึงทั้งชุด (สูงสุด `OPEN_WORK_LIMIT` 500 ใบ) เรียงด้วย `compareOpenFirst` ทีเดียว แล้วแบ่งหน้าละ 20 ด้วย `?page=` (core `openWorkPage`; เลขหน้าผิดหรือเกินหน้าสุดท้ายได้หน้าที่ใกล้ที่สุด)
- แท็บประวัติงานและหน้าของแอดมินกับผู้แจ้งยังแบ่งหน้าด้วย cursor เรียงใหม่สุดก่อนเหมือนเดิม; แอปมือถือไม่เปลี่ยน (ยกเลิกการปล่อยแล้ว Task 12.3)

- [x] **Step 1: เทสต์** core `overdue.test.ts` (`openWorkPage`)
- [x] **Step 2: ทำให้ผ่าน** รัน `test`, `typecheck`, `test:e2e` และดูหน้าที่สองในเบราว์เซอร์
- [x] **Step 3: Commit** `feat(web): order technician open work across pages`

### Task 55: แก้ข้อที่พบจากการตรวจโค้ดทั้งระบบ (2026-12-08)

- `returnPath` รับเฉพาะ path ที่เมื่อแปลงเป็น URL แล้วยังอยู่บนเว็บนี้ (`/\t/evil.com` เคยพาไปเว็บอื่น)
- `admin-users` ห้ามเปลี่ยนบทบาทช่างหรือแอดมินเป็นผู้แจ้งขณะยังถืองานค้างหรือแผน PM (409 เหมือนตอนปิดบัญชี)
- รูปก่อนซ่อม: ผู้แจ้ง แอดมิน หรือช่างที่รับงาน แนบได้เฉพาะใบที่ยังไม่ปิดหรือยกเลิก (ทั้งตารางและ Storage)
- สร้างใบงานด้วยหมวดที่ปิด สาขาที่ปิด หรืออุปกรณ์ที่ปลดระวางไม่ได้
- `record_inspection` ล็อกแผนก่อนตรวจ `already_recorded` และไม่รับแผนที่พักไว้ (`plan_inactive`)
- `toCsv` กันสูตรที่ขึ้นต้นด้วย tab และ CR ด้วย

- [x] **Step 1: เทสต์** ทุกข้อด้านบน (web, handler, pgTAP, core)
- [x] **Step 2: ทำให้ผ่าน** รัน `test`, `test:db`, `typecheck`, `test:e2e`
- [x] **Step 3: Commit** ทีละข้อ

### Task 56: แก้ข้อที่พบจากการตรวจโค้ดรอบสอง (2026-12-08)

- กฎ "ห้ามสร้างใบงานด้วยหมวดที่ปิด สาขาที่ปิด หรืออุปกรณ์ที่ปลดระวาง" ย้ายจาก policy ไปเป็น trigger `before insert` บน `tickets` จึงครอบ `create_ticket_on_behalf` และใบงานจาก `record_inspection` ด้วย (`invalid_category`, `invalid_branch`, `retired_equipment`)
- `admin-users` เปลี่ยนสถานะใน Auth (แบน/ปลดแบน) ก่อนเขียนโปรไฟล์ และย้อน Auth กลับเมื่อเขียนโปรไฟล์ไม่สำเร็จ; หลังปิดบัญชีหรือเปลี่ยนเป็นผู้แจ้งจะตรวจงานค้างซ้ำ ถ้ามีงานเข้ามาระหว่างนั้นให้ย้อนกลับและตอบ 409
- รายการที่ดึงทั้งตาราง (`listEquipment` ไม่มี `q`, `listPlans`, รายชื่อผู้ใช้ใน `admin-users`) ดึงทีละหน้าจนครบ ไม่ถูกตัดที่ `max_rows` 1000; หน้าตรวจ PM ใช้ `getPlan` ดึงแผนเดียว
- `import_equipment` ข้ามแถวที่ระบุสาขา แผนก หรือประเภทที่ปิดแล้ว (`inactive_branch`, `inactive_department`, `inactive_type`)
- `secretMatches` ของ Edge Functions อยู่ที่ `supabase/functions/_shared/secret.ts` ที่เดียว; `sw.js` ไม่ล้มเมื่อข้อมูล push ไม่ใช่ JSON
- รูปของใบงานที่ยกเลิกถูกลบเมื่อยกเลิกครบ 30 วัน เหมือนใบที่ปิด (`0044`, ตัดสินใจ 2026-12-08) และหน้าใบงานบอกไว้

- [x] **Step 1: เทสต์** ทุกข้อด้านบน (handler, pgTAP, api, core)
- [x] **Step 2: ทำให้ผ่าน** รัน `test`, `test:db`, `typecheck`, `test:e2e`
- [x] **Step 3: Commit** ทีละข้อ

### Task 57: แก้ข้อที่พบจากการตรวจโปรเจกต์รอบสาม (2026-12-08)

ตรวจบน cloud แล้ว (Supabase MCP): migration `0001`–`0044` และ function ทั้งสี่ตัวขึ้นครบ งานที่เหลือ:

- `getTicket` ข้ามรูปที่สร้าง signed URL ไม่ได้ (ไฟล์หาย เช่น purge ล้มหลังลบไฟล์แต่ก่อนลบแถว) แทนการ throw ทั้งหน้า และสร้าง signed URL พร้อมกับเรียก `ticket_people`
- `/auth/confirm` เป็นหน้าที่ต้องกด "ดำเนินการต่อ" ก่อน `verifyOtp` (ตัดสินใจ 2026-12-08) เพราะระบบอีเมลที่เปิดลิงก์ล่วงหน้า เช่น Outlook Safe Links จะใช้ token ไปก่อนผู้ใช้; รับ `type` เฉพาะ `invite` และ `recovery`
- งานอัตโนมัติบันทึกเวลาที่สำเร็จล่าสุดใน `job_runs` (`0045_job_runs.sql`, `record_job_run` service role, `job_health()` admin) กฎรอบอยู่ใน core `JOBS`; หน้าภาพรวมของ admin เตือนเมื่องานใดไม่สำเร็จเกินรอบ (ไม่ใช้บริการภายนอก ตัดสินใจ 2026-12-08)
- `scripts/backup.ps1` รวมคำสั่งสำรองใน README และ README บอกวิธีตั้ง Task Scheduler

- [x] **Step 1: getTicket** เทสต์ใน `photos.test.ts` แล้วแก้
- [x] **Step 2: /auth/confirm** เทสต์แล้วแก้ ลองลิงก์เชิญและรีเซ็ตจริงในเครื่อง
- [x] **Step 3: job_runs** pgTAP, core, api, handler แล้วแก้ รัน `test`, `test:db`, `typecheck`
- [x] **Step 4: backup.ps1** และ README
- [x] **Step 5: Commit** ทีละข้อ แล้ว deploy `0045`, `purge-photos`, `pm-reminders`

### Task 58: ล็อกอินด้วย username และตั้ง username กับเบอร์โทรตอนรับคำเชิญ (ตัดสินใจ 2026-12-10)

Supabase Auth ล็อกอินได้แค่อีเมลกับรหัสผ่าน จึงแปลง username เป็นอีเมลก่อนด้วย RPC ที่คนยังไม่ล็อกอินเรียกได้ (ทางเลือก A) ใครรู้ username จะรู้อีเมลของคนนั้นได้ ยอมรับเพราะเป็นระบบในองค์กร ส่วนการให้ Edge Function ล็อกอินแทนตัดทิ้ง เพราะ Auth จำกัด 30 ครั้งต่อ 5 นาทีต่อ IP (`sign_in_sign_ups`) และทุกคนจะมาจาก IP ของ function เดียว ล็อกอินด้วยอีเมลยังใช้ได้เหมือนเดิม username รับเฉพาะ a-z 0-9 . _ - ไม่รับภาษาไทย admin เชิญด้วยฟอร์มเดิม ผู้ใช้กรอก username และเบอร์เองที่ `/set-password`

- `0046_username.sql`: `profiles.username` unique, check `^[a-z0-9._-]{3,30}$` (ตัวเล็กเสมอ จึงไม่ต้อง index `lower()`); client แก้ตรงไม่ได้; เติมผู้ใช้เดิมจากส่วนหน้า @ ของอีเมลเฉพาะที่ผ่าน check และไม่ซ้ำ
- `complete_profile(p_username, p_phone)` (signed-in, security definer): ตั้ง username และเบอร์ของตัวเองเมื่อ username ยังว่าง ส่งชื่อเดิมซ้ำถือว่าสำเร็จ (ฟอร์มที่ตั้งรหัสล้มแล้วกดใหม่ต้องผ่าน) ชื่ออื่นเมื่อมีแล้ว `username_set`, ชื่อซ้ำ `username_taken`
- `login_email(p_username)` (anon และ authenticated): คืนอีเมล หรือ null เมื่อไม่พบหรือบัญชีปิด
- core `usernameSchema`, กฎเบอร์โทรใช้ร่วมกับ `myProfileSchema`, `completeProfileSchema` (username, phone บังคับ, password, confirm)
- api `completeProfile` (`UsernameTakenError`), `signIn(db, identifier, password)` (มี `@` ใช้เป็นอีเมล ไม่มีถาม `login_email` ไม่พบตอบเหมือนรหัสผิด), `getAccount` และ `adminListUsers` คืน `username`
- `admin-users` `update` แก้ `username` ได้ (ซ้ำ 409 `ชื่อผู้ใช้นี้มีคนใช้แล้ว`, audit log)
- เว็บ: `/set-password` ถามชื่อผู้ใช้และเบอร์เมื่อ username ว่าง ส่ง `completeProfile` ก่อน `updateUser` (ตั้งรหัสก่อนแล้วชื่อซ้ำ การส่งรหัสเดิมรอบสองจะโดน Auth ปฏิเสธว่ารหัสซ้ำ); `(app)/layout.tsx` เด้งไป `/set-password` เมื่อ username ว่าง (ข้ามหน้าตั้งรหัสไม่ได้); `LoginForm` ช่อง "ชื่อผู้ใช้หรืออีเมล"; `/account` แสดง username; `UserRow` แสดง "ยังไม่ตั้ง" และให้ admin แก้
- seed ใส่ username ทุกบัญชี; e2e ให้บัญชี seed หนึ่งบัญชีล็อกอินด้วย username (เส้นทางเชิญครอบด้วย pgTAP, api และเทสฟอร์ม เพราะ e2e ยังอ่านอีเมลไม่ได้); แอปมือถือไม่แก้ (ยกเลิกแล้ว)

- [x] **Step 1: ฐานข้อมูล** pgTAP (ชื่อซ้ำ, ส่งชื่อเดิมซ้ำผ่าน, ส่งชื่อใหม่ทับไม่ได้, update ตรงไม่ได้, `login_email` ของบัญชีปิดได้ null, เติมจากอีเมล) แล้วเขียน `0046` รัน `test:db` และ `gen:types`
- [x] **Step 2: core และ api** เทสต์ schema, `completeProfile`, `signIn` ทั้งสองแบบ แล้วทำให้ผ่าน
- [x] **Step 3: admin-users** เทสต์ `handler.test.ts` แล้วแก้
- [x] **Step 4: เว็บ** เทสต์ `SetPasswordForm`, `LoginForm`, `UserRow`, layout แล้วแก้ ลองเชิญจริงในเครื่อง (mail server 54324)
- [x] **Step 5: seed, e2e, `AGENTS.md`** รัน `test`, `test:db`, `typecheck`, `test:e2e`
- [x] **Step 6: Commit** ทีละ step; ก่อน deploy นับผู้ใช้บน cloud ที่ username ยังว่างให้ admin ตั้งให้ครบ แล้ว deploy `0046` และ `admin-users`

### Task 59: username ใช้ตัวพิมพ์ใหญ่ได้ (ตัดสินใจ 2026-12-10)

username เก็บตามที่พิมพ์ (`Somchai.K` แสดงเป็น `Somchai.K`) แต่ตัวเล็กตัวใหญ่ไม่ทำให้เป็นคนละชื่อ: ห้ามซ้ำโดยไม่สนตัวพิมพ์ (กันชื่อเลียนแบบ) และล็อกอินพิมพ์ตัวไหนก็ได้

- `0047_username_case.sql`: check เป็น `^[A-Za-z0-9._-]{3,30}$`, unique constraint เปลี่ยนเป็น unique index `profiles_username_key` บน `lower(username)` (ชื่อเดิม `admin-users` จึงจับ 23505 ได้เหมือนเดิม), `login_email` เทียบ `lower()` ทั้งสองข้าง, `complete_profile` ส่งชื่อเดิมต่างตัวพิมพ์ถือเป็นชื่อเดิม
- core `usernameSchema` ไม่แปลงเป็นตัวเล็ก รับ A-Z; `UserRow` ส่ง username เมื่อต่างจากเดิมแม้แค่ตัวพิมพ์ (admin แก้ตัวพิมพ์ได้)

- [x] **Step 1: ฐานข้อมูล** pgTAP (ตัวใหญ่ผ่าน, ซ้ำต่างตัวพิมพ์ `username_taken`, `login_email` ตัวพิมพ์ไหนก็ได้) แล้วเขียน `0047` รัน `test:db`
- [x] **Step 2: core, admin-users, เว็บ** แก้เทสต์ที่คาดว่าแปลงเป็นตัวเล็ก แล้วแก้โค้ด รัน `test`, `typecheck`, `test:e2e`, อัปเดต `AGENTS.md`
- [x] **Step 3: deploy** `db push` `0047` และ `functions deploy admin-users` ก่อน merge (เว็บเดิมส่งตัวเล็กอยู่แล้ว จึงใช้กับฐานข้อมูลใหม่ได้)

### Task 60: ปิดสองช่องจากการตรวจ username (ตัดสินใจ 2026-12-10)

- `complete_profile` ไม่เปลี่ยน username ที่ตั้งแล้ว แม้แค่ตัวพิมพ์ (ส่งชื่อเดิมต่างตัวพิมพ์ยังผ่านเพื่อให้ฟอร์ม retry ได้ แต่เก็บค่าเดิม) เปลี่ยนได้เฉพาะ admin ผ่าน `admin-users` ซึ่งมี audit log
- `login_email` คืน null ให้บัญชี admin: admin ล็อกอินด้วยอีเมลเท่านั้น เพื่อไม่ให้ใครเดาชื่อแล้วได้อีเมลของ admin ไปส่งอีเมลหลอก ผู้ใช้อื่นยังใช้ username ได้

- [x] **Step 1: เทสต์** pgTAP ใน `username.sql` (ส่งชื่อเดิมต่างตัวพิมพ์ผ่านแต่ค่าไม่เปลี่ยน, `login_email` ของ admin ได้ null)
- [x] **Step 2: ทำให้ผ่าน** `0048_username_lockdown.sql`; e2e ให้ admin ล็อกอินด้วยอีเมลและผู้แจ้งด้วย username; `AGENTS.md`; รัน `test:db`, `test:e2e`
- [x] **Step 3: deploy** `db push` `0048` ก่อน merge

### Task 61: backup ที่กู้คืนแล้วระบบทำงานครบ (ตัดสินใจ 2026-12-11)

ลองกู้ backup ชุดแรกลงฐานในเครื่องแล้ว ข้อมูลกลับมาครบ แต่ระบบที่ได้ทำงานไม่ครบ:

- `db dump` ไม่เก็บงาน pg_cron (ปิดใบงานอัตโนมัติ, ลบรูป, เตือน PM, ลบแจ้งเตือนเก่า) และกฎสิทธิ์บน `storage.objects` (เปิดและแนบรูป): `scripts/backup-extras.sql` สร้างคำสั่งทั้งสองอย่างจากฐานที่กำลังใช้อยู่ (`pg_policies`, `cron.job`) ไม่คัดลอกจาก migration จึงตรงกับของจริงเสมอ `backup.ps1` บันทึกเป็น `extras.sql` และขั้นกู้คืนรันไฟล์นี้ต่อจาก `data.sql`; รันซ้ำได้ (drop ก่อน create, `cron.schedule` ทับตามชื่อ)
- คำสั่งคัดลอกรูปกลับใน README ใส่ไฟล์ลึกเกินหนึ่งชั้น (`ticket-photos/ticket-photos/...`): ปลายทางต้องเป็น `ss:///`
- รัน `backup.ps1` ซ้ำในวันเดียวกัน รูปชุดใหม่ไปซ้อนอยู่ในโฟลเดอร์ `ticket-photos` เดิม: ลบโฟลเดอร์รูปของวันนั้นก่อนคัดลอก (เจอระหว่างลองจริง)

- [x] **Step 1: extras** เขียน `backup-extras.sql` และเพิ่มขั้น `extras` ใน `backup.ps1`
- [x] **Step 2: README** แก้ขั้นกู้คืน (รัน `extras.sql`, คัดลอกรูปไป `ss:///`)
- [x] **Step 3: ลองจริง** backup จาก cloud แล้วกู้ลงฐานในเครื่องที่ล้างให้ว่าง ตรวจว่ามีงาน cron และกฎรูปครบ และรูปขึ้นในหน้าใบงาน แล้ว `db:reset`

### Task 62: กดเมนูแล้วเห็นผลทันที (ตัดสินใจ 2026-12-11)

วัดบนเว็บจริง: เซิร์ฟเวอร์ตอบแต่ละหน้าใน 0.3–0.6 วินาที แต่หลังกดเมนู หน้าจอนิ่ง 0.3–1 วินาทีก่อน "กำลังโหลด…" ขึ้น Next.js โหลดหน้ากำลังโหลดของแต่ละลิงก์ล่วงหน้าเฉพาะตอนลิงก์โผล่ในจอ ลิงก์ในแถบเมนูไม่เคยออกจากจอ จึงไม่ถูกโหลดซ้ำหลังข้อมูลหมดอายุ และบนมือถือเมนูพับอยู่ตอนโหลดหน้า จึงไม่ถูกโหลดล่วงหน้าเลย

- ลิงก์ใน `SideNav` แสดงวงหมุนตั้งแต่กดจนหน้าใหม่ขึ้น (`useLinkStatus` ของ `next/link`) ไม่ขึ้นกับการโหลดล่วงหน้า วงหมุนรอ 0.1 วินาทีก่อนปรากฏ เพื่อไม่กะพริบเมื่อหน้าใหม่มาเร็ว

- [x] **Step 1: เทสต์** `SideNav.test.tsx`: ลิงก์ที่กำลังไปแสดงวงหมุน ลิงก์อื่นไม่แสดง
- [x] **Step 2: ทำให้ผ่าน** `SideNav.tsx`, `.nav-pending` ใน `globals.css`
- [x] **Step 3: ลองจริง** production build ในเครื่อง กดเมนูแล้ววัดเวลาจนวงหมุนขึ้น

### Task 63: อัปเดต Next.js และข้อความเกินกำหนด (ตัดสินใจ 2026-12-19)

- Next.js 15.5.29 → 15.5.31 (ออก 2026-12-15) แก้ช่องโหว่ 8 ข้อ รวมถึงการข้ามการตรวจสิทธิ์ใน middleware (GHSA-v3w4-h9c5-whmh) Next.js 15 ได้แพตช์ความปลอดภัยถึง 2027-01-31 การย้ายไป 16 แยกเป็นงานต่างหาก
- "เกินกำหนด" รวมงานที่รับแล้วไม่เริ่มและงานที่ซ่อมนานตั้งแต่ Task 52 แต่ข้อความหน้ารายการว่างและคำอธิบายสีในปฏิทินยังเขียนว่า "รอรับงานเกิน 1 วัน"

- [x] **Step 1: ข้อความ** "ไม่มีงานเกินกำหนด" ใน `/tickets?status=overdue` และ "งานเกินกำหนด" ในคำอธิบายสีของ `/calendar`
- [x] **Step 2: Next.js** 15.5.31 ใน `apps/web/package.json` และ `pnpm-lock.yaml`
- [x] **Step 3: ตรวจ** typecheck, test, build, `test:e2e` และเปิดดูสองหน้านี้จริง

### Task 64: ย้ายเว็บไป Next.js 16 (ตัดสินใจ 2026-12-19)

Next.js 15 ได้แพตช์ความปลอดภัยถึง 2027-01-31 จึงย้ายไป 16.5.3 โดยพฤติกรรมของเว็บต้องเหมือนเดิม แก้เฉพาะที่รุ่นใหม่บังคับหรือเลิกใช้:

- `middleware.ts` เปลี่ยนชื่อเป็น `proxy.ts` และฟังก์ชันเป็น `proxy` (ชื่อเดิมเลิกใช้แล้ว) ทำงานบน Node.js แทน Edge กฎและ CSP ข้างในเหมือนเดิม
- `next dev` และ `next build` ใช้ Turbopack เป็นค่าเริ่มต้น
- ปิด `agentRules` และ `experimental.agentUpgrade` ไม่อย่างนั้น `next dev` จะสร้าง `apps/web/AGENTS.md` เองทุกครั้ง
- ไม่เปิดของใหม่ที่เป็นตัวเลือก (Cache Components, React Compiler)

- [x] **Step 1: เก็บพฤติกรรมเดิม** production build ของ 15.5.31 กับ Supabase ในเครื่อง: header และปลายทางของทุกหน้าเมื่อไม่ล็อกอิน, ข้อความทุกหน้าและเมนูของทั้งสามบทบาท, style ของหน้าล็อกอิน
- [x] **Step 2: ย้าย** `next` 16.5.3, `proxy.ts`, `next.config.ts`, `README.md`, `AGENTS.md`, `docs/web-guide.md`
- [x] **Step 3: ตรวจ** เทียบกับ Step 1 แล้วต้องไม่ต่าง, typecheck, test, build, `test:e2e`

---

## Self-Review

1. **Spec coverage:** แจ้งซ่อม+รูป (T5, 6, 10), มอบหมาย/อัปเดตสถานะ + วิธีแก้ไข (T4, 7, 11), สิทธิ์ตามบทบาทและบัญชีที่ปิดใช้งาน (T3, 4, 7.5), แผนก/หมวด/อุปกรณ์ตาม ER (T3, 5, 7.5), รับงานเอง/ส่งต่อช่างตาม flow chart (T1, 3, 4, 7), รายงานสรุป (T7.6), แจ้งเตือน push (T8, 11) และอีเมล (T9), เว็บ (T6–7.5), แอป (T10–11), seed จากโปรเจกต์เดิม + ปล่อยใช้งาน (T12) — ครบตาม Assumptions และ ER
2. **Step scan:** แต่ละ step ระบุไฟล์ ลายเซ็น หรือค่าที่ spec กำหนดครบ ไม่มีเนื้อฟังก์ชันที่ลายเซ็นกับเทสต์ตัดสินไปแล้ว
3. **Type consistency:** ใช้ `Ticket`, `CreateTicketInput`, `TicketStatus`, `Role`, `Db`, `transitionTicket`, `VersionConflictError` ชื่อเดียวกันทุก task; กฎสถานะมีที่มาเดียว (`TRANSITIONS` ↔ `status_transitions`) และมี parity test บังคับให้ตรงกัน
4. **Review Focus:** ทั้งห้าข้อมีเทสต์ใน task ที่ระบุไว้
5. **Proportion:** โค้ดในแผนเป็นเทสต์และลายเซ็นเท่านั้น ส่วนเนื้อฟังก์ชันให้ผู้ลงมือเขียนเอง
