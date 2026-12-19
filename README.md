# ระบบแจ้งซ่อม

ระบบแจ้งซ่อมภายในองค์กร ผู้แจ้งส่งใบแจ้งซ่อมพร้อมรูปผ่านเว็บหรือแอปมือถือ ช่างรับงาน บันทึกวิธีแก้ไข และส่งต่องานได้ ผู้ดูแลระบบจัดการผู้ใช้ แผนก หมวด อุปกรณ์ และดูรายงานสรุป

- เว็บ: Next.js 16 (`apps/web`)
- แอปมือถือ: Expo (`apps/mobile`) ใช้ได้ทั้ง Android และ iPhone
- ฐานข้อมูล ล็อกอิน เก็บรูป และฟังก์ชันฝั่งเซิร์ฟเวอร์: Supabase (`supabase/`)

แผนงานทั้งหมดอยู่ที่ `docs/plan.md` รายละเอียดสำหรับนักพัฒนาอยู่ที่ `AGENTS.md`

คู่มือสำหรับผู้แจ้งและช่างอยู่ใน `docs/guides` เป็น PDF พร้อมพิมพ์ ถ้าจะแก้ ให้แก้ `reporter.html` หรือ `technician.html` เปิดใน Chrome แล้วสั่งพิมพ์เป็น PDF โดยเปิดตัวเลือกกราฟิกพื้นหลัง

## เปิดใช้ในเครื่อง (PowerShell)

ต้องมี Node 20 ขึ้นไป และเปิด Docker Desktop ไว้

```powershell
corepack pnpm install
corepack pnpm db:start
corepack pnpm db:reset
Copy-Item apps\web\.env.example apps\web\.env.local
```

ใส่ `ANON_KEY` จาก `corepack pnpm exec supabase status -o env` ลงใน `apps\web\.env.local` แล้วเปิดเว็บ

```powershell
corepack pnpm web:dev
```

เข้า http://localhost:3000 ด้วยบัญชีทดสอบใน `supabase/seed.sql` (รหัสผ่านอยู่หัวไฟล์) บัญชีทดสอบมีเฉพาะในเครื่อง ห้ามนำขึ้นระบบจริง เพราะรหัสผ่านอยู่ใน repo

## ขึ้นระบบจริง

### 1. Supabase (ฐานข้อมูลบน cloud)

สร้าง project ใหม่ที่ supabase.com แล้ว

```powershell
corepack pnpm exec supabase login
corepack pnpm exec supabase link --project-ref <project-ref>
corepack pnpm exec supabase db push --remote
corepack pnpm exec supabase functions deploy admin-users notify-ticket-event purge-photos pm-reminders --remote
corepack pnpm exec supabase secrets set NOTIFY_WEBHOOK_SECRET=<ค่าสุ่มยาว> WEB_BASE_URL=<ที่อยู่เว็บจริง> --remote
```

แจ้งเตือนขึ้นหน้าจอ (Web Push) ฟรีและไม่ต้องมีโดเมน สร้างกุญแจครั้งเดียวด้วย `npx web-push@3.6.7 generate-vapid-keys` แล้วตั้งค่า (ห้ามเอา private key ไปไว้ที่ Vercel หรือใน repo)

```powershell
corepack pnpm exec supabase secrets set VAPID_SUBJECT=<ที่อยู่เว็บจริง> VAPID_PUBLIC_KEY=<public key> VAPID_PRIVATE_KEY=<private key> --remote
```

คำสั่งของ Supabase CLI ต้องมี `--remote` ไม่งั้นจะทำกับฐานข้อมูลในเครื่อง

จากนั้นรันใน SQL editor ของ project (ค่า secret ต้องตรงกับ `NOTIFY_WEBHOOK_SECRET`)

```sql
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/notify-ticket-event', 'notify_function_url');
select vault.create_secret('<ค่าเดียวกับ NOTIFY_WEBHOOK_SECRET>', 'notify_webhook_secret');
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/purge-photos', 'purge_function_url');
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/pm-reminders', 'pm_reminders_function_url');
```

ตั้งค่าในหน้า project (ห้ามใช้ `supabase config push` เพราะจะเอาค่าสำหรับเครื่องพัฒนาขึ้นไปด้วย เช่น ปิดการยืนยันอีเมล)

- Authentication → URL Configuration: Site URL = ที่อยู่เว็บจริง และเพิ่ม Redirect URL `<ที่อยู่เว็บจริง>/**`
- Authentication → Emails → SMTP Settings: เปิด custom SMTP (ต้องเปิดก่อนจึงแก้เทมเพลตได้) ถ้าใช้ Gmail ต้องใช้ App Password ไม่ใช่รหัสผ่านปกติ
- Authentication → Emails → Templates → Invite user: ใช้หัวเรื่องและเนื้อหาจาก `supabase/templates/invite.html` ลิงก์ต้องเป็น `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=invite`

admin คนแรก: สร้างผู้ใช้ใน Authentication → Users → Add user แล้วเพิ่มแถวใน `profiles` ด้วย `role = 'admin'` ผู้ใช้คนอื่นให้ admin เชิญจากหน้า "ผู้ใช้" บนเว็บ

### 2. เว็บบน Vercel

1. ที่ vercel.com กด Add New → Project แล้วเลือก repo นี้จาก GitHub
2. Root Directory: `apps/web` (Framework จะขึ้นเป็น Next.js เอง)
3. Environment Variables
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://<project-ref>.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = anon key ของ project (Project Settings → API) ห้ามใช้ service role key
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY` = public key ตัวเดียวกับ `VAPID_PUBLIC_KEY` (ถ้าไม่ใส่ หน้า "ตั้งค่า" จะบอกว่าไม่รองรับการแจ้งเตือนขึ้นหน้าจอ)
4. กด Deploy
5. เอาที่อยู่ที่ได้ (เช่น `https://<ชื่อ>.vercel.app`) ไปใส่ใน Site URL และ Redirect URL ของ Supabase และตั้ง `WEB_BASE_URL` ของฟังก์ชันใหม่ด้วยคำสั่ง `secrets set` ข้างบน

`apps/web/vercel.json` ให้เซิร์ฟเวอร์ของเว็บรันที่มุมไบ (`bom1`) ข้างฐานข้อมูล Supabase (`ap-south-1`) ถ้าสร้าง project Supabase ในภูมิภาคอื่น ให้เปลี่ยนค่านี้ตาม เพราะทุกหน้าคุยกับฐานข้อมูลหลายรอบ

ถ้าขั้นติดตั้งบน Vercel ใช้ pnpm คนละรุ่นกับ `packageManager` ใน `package.json` ให้เพิ่ม Environment Variable `ENABLE_EXPERIMENTAL_COREPACK` = `1`

### 3. แอปมือถือ

ยกเลิกการปล่อยแอปมือถือแล้ว (Task 12.3 ใน `docs/plan.md`) ผู้ใช้ทุกคนใช้เว็บ โค้ดใน `apps/mobile` ยังเก็บไว้

อีเมลแจ้งเตือนผ่าน Resend ก็ยกเลิกแล้ว (Task 12.4) ไม่ต้องตั้ง `RESEND_API_KEY` หรือ `EMAIL_FROM` บน cloud แจ้งเตือนผ่านกระดิ่งในเว็บและ Web Push แทน

## สำรองและกู้ข้อมูล

ทำอย่างน้อยสัปดาห์ละครั้ง และก่อน `db push --remote` ทุกครั้ง เก็บไฟล์ไว้นอกเครื่องนี้ (เช่น ไดรฟ์ขององค์กร) เพราะไฟล์มีข้อมูลผู้ใช้และใบงานทั้งหมด ห้ามใส่ใน repo

Supabase แผนฟรีไม่มี backup ให้ดาวน์โหลด และ backup ของฐานข้อมูลไม่รวมรูปใน Storage จึงต้องสำรองทั้งสองอย่างเอง (แผน Pro มี backup รายวัน 7 วันให้กู้จากหน้า Database → Backups)

`scripts/backup.ps1` สำรองฐานข้อมูล (`roles.sql`, `schema.sql`, `data.sql`, และ `extras.sql` ที่ `db dump` ไม่เก็บ คืองานอัตโนมัติ pg_cron กับกฎสิทธิ์ของรูป) และรูปลงโฟลเดอร์ตามวันที่ใต้ปลายทาง หยุดทันทีถ้าขั้นใดล้ม และลบชุดที่เก่ากว่า 8 สัปดาห์ (`-KeepWeeks`) เฉพาะโฟลเดอร์ชื่อวันที่ในปลายทางนั้น ต้อง `supabase login` และ `link` ไว้แล้ว ไม่ต้องใช้รหัสผ่านฐานข้อมูล

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\backup.ps1 -Destination "D:\backup\repair"
```

ให้ Windows รันเองทุกวันจันทร์ 08:00 (รันครั้งเดียว เครื่องต้องเปิดและเข้าระบบอยู่ ดูผลได้ใน Task Scheduler → `repair-backup` → History):

```powershell
$repo = (Get-Location).Path; $action = New-ScheduledTaskAction -Execute powershell.exe -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$repo\scripts\backup.ps1`" -Destination `"D:\backup\repair`"" -WorkingDirectory $repo; Register-ScheduledTask -TaskName repair-backup -Action $action -Trigger (New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday -At 8am)
```

รูปของใบที่ปิดเกิน 30 วันถูกลบอัตโนมัติอยู่แล้ว (Task 15) ไฟล์รูปจึงไม่โตไม่สิ้นสุด

กู้ลง project ใหม่ (ทดลองทำจริงหนึ่งครั้งก่อนใช้งานจริง เพื่อรู้ว่าทำได้และใช้เวลาเท่าไร) ใช้ `psql` ผ่าน Docker จึงไม่ต้องติดตั้ง PostgreSQL เพิ่ม (`$d` คือโฟลเดอร์ของชุดที่จะกู้) `<connection string>` อยู่ที่ Project Settings → Database ของ project ใหม่

```powershell
docker run --rm -v "${d}:/backup" postgres:17 psql --single-transaction -v ON_ERROR_STOP=1 -f /backup/roles.sql -f /backup/schema.sql -c "set session_replication_role = replica" -f /backup/data.sql -f /backup/extras.sql -d "<connection string>"
```

`session_replication_role = replica` ปิด trigger ระหว่างโหลด เพื่อไม่ให้เลขใบงานถูกออกใหม่หรือแจ้งเตือนซ้ำ `extras.sql` สร้างงานอัตโนมัติและกฎสิทธิ์ของรูปกลับมา ถ้าไม่มีไฟล์นี้ (backup ก่อน 2026-12-11) ระบบจะไม่ปิดใบงานเอง ไม่ลบรูปเก่า และไม่มีใครเปิดหรือแนบรูปได้

จากนั้น `supabase link --project-ref <ref ของ project ใหม่>` แล้วคัดลอกรูปกลับ ปลายทางต้องเป็น `ss:///` (ใส่ `ss:///ticket-photos` ไฟล์จะไปอยู่ลึกเกินหนึ่งชั้นและหน้าใบงานหารูปไม่เจอ) และต้องรันจากในโฟลเดอร์ backup เพราะ CLI ไม่รับ path ที่ขึ้นต้นด้วยไดรฟ์:

```powershell
$repo = (Get-Location).Path; Push-Location $d; & "$repo\node_modules\.bin\supabase.cmd" storage cp -r ticket-photos ss:/// --remote --experimental --workdir $repo; Pop-Location
```

แล้วทำขั้นตอน "ขึ้นระบบจริง" ข้อ 1 ที่เหลือ (deploy ฟังก์ชัน, secrets, Vault) แล้วเปลี่ยน `NEXT_PUBLIC_SUPABASE_URL` และ key บน Vercel ไปที่ project ใหม่
