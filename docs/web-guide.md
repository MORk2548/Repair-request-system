# คู่มือไฟล์ของเว็บ

อธิบายว่าไฟล์ไหนคือไฟล์หลักของเว็บ (`apps/web`) และแต่ละส่วนของ repo ทำหน้าที่อะไร รายละเอียดเชิงเทคนิคทั้งหมดอยู่ใน `AGENTS.md` และแผนงานอยู่ใน `docs/plan.md`

ใน Next.js ชื่อโฟลเดอร์ใต้ `app/` คือ URL ของหน้าเว็บ ถ้าย้ายหรือเปลี่ยนชื่อโฟลเดอร์ URL จะเปลี่ยนตาม

## ภาพรวม repo

| โฟลเดอร์ | หน้าที่ |
|---|---|
| `apps/web` | เว็บหลัก (Next.js) |
| `apps/mobile` | แอปมือถือ (Expo) |
| `packages/core` | กฎของระบบที่ไม่ต้องต่อเน็ต เช่น สถานะใบแจ้งซ่อม ป้ายภาษาไทย การตรวจฟอร์ม เว็บและแอปใช้ร่วมกัน |
| `packages/api` | ทุกคำสั่งที่คุยกับ Supabase (อ่านหรือเขียนตาราง อัปโหลดรูป) |
| `supabase/` | ฐานข้อมูล: `migrations/` สร้างตารางและสิทธิ์, `tests/` เทสต์ฐานข้อมูล, `functions/` โค้ดฝั่งเซิร์ฟเวอร์ (ส่งอีเมล แจ้งเตือน) |
| `e2e/` | เทสต์ที่คลิกหน้าเว็บจริงครบทั้งรอบของใบแจ้งซ่อม |
| `docs/plan.md` | แผนงาน ใช้เป็นหลักอ้างอิง |

## ไฟล์ที่ทุกหน้าผ่าน

- `apps/web/middleware.ts` เป็นด่านแรกของทุกคำขอ ต่ออายุการล็อกอิน และส่งคนที่ยังไม่ล็อกอินไปหน้า `/login`
- `apps/web/app/layout.tsx` เป็นโครงชั้นนอกสุดของ HTML ตั้งธีมสว่างหรือมืดและขนาดตัวอักษรจาก cookie
- `apps/web/app/(app)/layout.tsx` เป็นโครงของหน้าที่ต้องล็อกอิน คือแถบเมนูซ้าย แถบบน และจำนวนแจ้งเตือน วงเล็บ `(app)` ใช้จัดกลุ่มเท่านั้น ไม่ไปโผล่ใน URL
- `apps/web/app/globals.css` คือหน้าตาทั้งเว็บ (สี ฟอนต์ ปุ่ม ตาราง) อยู่ไฟล์เดียว

## หน้าเว็บ (`apps/web/app/`)

แต่ละ `page.tsx` คือ 1 หน้า

- `login/` หน้าล็อกอิน, `set-password/` ตั้งรหัสผ่านเมื่อถูกเชิญ, `auth/confirm/route.ts` ตรวจลิงก์ที่ส่งไปทางอีเมล
- `(app)/dashboard` ภาพรวมและสถิติ
- `(app)/tickets` รายการใบแจ้งซ่อม แต่ละบทบาทเห็นไม่เหมือนกัน, `tickets/new` แจ้งซ่อมใหม่, `tickets/[id]` รายละเอียดของใบนั้น (`[id]` คือเลขใบใน URL)
- `(app)/equipment` ทะเบียนอุปกรณ์, `(app)/maintenance` แผนบำรุงรักษา (PM) และการตรวจเช็ค, `(app)/calendar` ปฏิทินงาน
- `(app)/notifications` การแจ้งเตือน, `(app)/account` บัญชีของฉัน, `(app)/settings` ตั้งค่าธีมและการแจ้งเตือน
- `(app)/admin/*` หน้าสำหรับแอดมิน: ผู้ใช้ รายการพื้นฐาน (แผนก หมวด สาขา) และรายงาน `admin/layout.tsx` กันคนที่ไม่ใช่แอดมินไม่ให้เข้า
- `(app)/loading.tsx` แสดง "กำลังโหลด…" ระหว่างเปลี่ยนหน้า

## ชิ้นส่วนหน้าจอ (`apps/web/components/`)

แต่ละไฟล์มีเทสต์ `.test.tsx` วางคู่กันไว้

- เมนูและโครงหน้า: `SideNav`, `SidebarMenu` (เมนูบนมือถือ), `Topbar`, `SignOutButton`, `AuthShell`
- ใบแจ้งซ่อม: `TicketForm` (ฟอร์มแจ้ง), `TicketTable` (ตาราง), `StatusActions` (ปุ่มรับงาน เสร็จงาน ปิดงาน), `CommentList`, `DeleteTicket`, `AwaitingConfirmation`
- ฟอร์มกลาง: `Field` (ช่องกรอกพร้อมข้อความ error), `useAction` (กันกดซ้ำและรีเฟรชหน้าเมื่อบันทึกสำเร็จ), `Toast` (ข้อความ "บันทึกแล้ว"), `FocusFirstError`, `PasswordInput`
- แอดมิน: `UserRow`, `InviteUserForm`, `LookupRow`, `EquipmentRow`, `EquipmentImport`, `ReportTools` (ส่งออก CSV และพิมพ์), `CountTable`
- อื่น ๆ: `NotificationBell`, `NotificationList`, `PushToggle`, `Maintenance`, `InspectionForm`, `SettingsForm`, `LoginForm`, `SetPasswordForm`, `ChangePasswordForm`

## ตัวช่วยที่ไม่ได้วาดหน้าจอ (`apps/web/lib/`)

- `supabase-server.ts` และ `supabase-browser.ts` สร้างตัวเชื่อม Supabase ไฟล์แรกใช้ฝั่งเซิร์ฟเวอร์ ไฟล์หลังใช้ในเบราว์เซอร์
- `session.ts` บอกว่าใครล็อกอินอยู่และมีบทบาทอะไร
- `preferences.ts` เก็บค่าธีมและขนาดตัวอักษร
- `webPush.ts` จัดการการแจ้งเตือนผ่านเบราว์เซอร์
- `env.ts` อ่านค่าจาก `.env.local`

## ไฟล์ตั้งค่า

- `next.config.ts` ตั้งค่า Next.js
- `vercel.json` ตั้งค่าการ deploy บน Vercel
- `public/sw.js` แสดงการแจ้งเตือนในเบราว์เซอร์
- `.env.example` ตัวอย่างตัวแปรที่ต้องตั้ง คัดลอกเป็น `.env.local` ก่อนเปิดเว็บ

## ข้อมูลไหลอย่างไร

หน้าเว็บ (`app/`) เรียก `@repair/api` ซึ่งไปคุยกับ Supabase จากนั้นฐานข้อมูลเป็นตัวตัดสินว่าใครทำอะไรได้ (RLS และ RPC ใน `supabase/migrations`) ส่วน `@repair/core` ให้ป้ายภาษาไทยกับกฎเรื่องปุ่ม เพื่อให้เว็บแสดงเฉพาะปุ่มที่ฐานข้อมูลจะยอมรับ
