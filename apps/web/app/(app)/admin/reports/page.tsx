import { InvalidRangeError, getEquipmentReport, getPmReport, getTicketRows, getTicketSummary, listBranches, type Branch } from '@repair/api';
import {
  PRIORITY_LABELS,
  STATUS_LABELS,
  bangkokMonthRange,
  dateRangeSchema,
  formatBaht,
  formatThaiDate,
  formatThaiDateTime,
  summarizePm,
  type Priority,
  type TicketStatus,
} from '@repair/core';
import Link from 'next/link';
import { CountTable } from '../../../../components/CountTable';
import { CsvButton, PrintButton } from '../../../../components/ReportTools';
import { getSession } from '../../../../lib/session';

type Search = { from?: string; to?: string; tab?: string; branch?: string };

const TABS = [
  { tab: 'repairs', label: 'งานซ่อม' },
  { tab: 'pm', label: 'PM ตามแผน' },
  { tab: 'equipment', label: 'ทรัพย์สิน' },
] as const;
type Tab = (typeof TABS)[number]['tab'];

const money = (n: number) => Math.round(n * 100) / 100;

export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { from, to, tab: rawTab, branch: rawBranch } = await searchParams;
  const { db } = await getSession();
  const tab: Tab = TABS.some((t) => t.tab === rawTab) ? (rawTab as Tab) : 'repairs';

  const asked = from !== undefined || to !== undefined ? dateRangeSchema.safeParse({ from, to }) : null;
  const rangeError = asked && !asked.success ? asked.error.issues[0]?.message : undefined;
  const branches = await listBranches(db, { includeInactive: true });
  const branchId = branches.some((b) => b.id === Number(rawBranch)) ? Number(rawBranch) : null;
  const range = { ...(asked?.success ? asked.data : bangkokMonthRange(new Date())), branchId };
  const branchName = branchId ? branches.find((b) => b.id === branchId)?.name : null;
  const suffix = `${range.from}_${range.to}${branchName ? `_${branchName}` : ''}`;
  const href = (t: Tab) => `/admin/reports?${new URLSearchParams({ tab: t, from: range.from, to: range.to, ...(branchId && { branch: String(branchId) }) })}`;

  return (
    <div className="stack report">
      <header className="page-head">
        <div className="eyebrow">ผู้ดูแลระบบ</div>
        <h1>รายงาน</h1>
        <p>
          ช่วง {formatThaiDate(range.from)} ถึง {formatThaiDate(range.to)} (เวลาไทย รวมวันแรกและวันสุดท้าย){branchName ? ` สาขา ${branchName}` : ' ทุกสาขา'}
        </p>
      </header>

      <nav className="admin-tabs no-print" aria-label="ประเภทรายงาน">
        {TABS.map((t) => (
          <Link key={t.tab} href={href(t.tab)} aria-current={t.tab === tab ? 'page' : undefined}>
            {t.label}
          </Link>
        ))}
      </nav>

      <form method="get" className="panel no-print" aria-label="ช่วงของรายงาน">
        <input type="hidden" name="tab" value={tab} />
        <div className="row">
          <div className="field">
            <label htmlFor="from">ตั้งแต่วันที่</label>
            <input id="from" name="from" type="date" defaultValue={range.from} required />
          </div>
          <div className="field">
            <label htmlFor="to">ถึงวันที่</label>
            <input id="to" name="to" type="date" defaultValue={range.to} required />
          </div>
          {branches.length > 0 && (
            <div className="field">
              <label htmlFor="branch">สาขา</label>
              <select id="branch" name="branch" defaultValue={branchId ?? ''}>
                <option value="">ทุกสาขา</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        {rangeError && (
          <p role="alert" className="alert alert-error">
            {rangeError} แสดงเดือนปัจจุบันแทน
          </p>
        )}
        <div className="actions">
          <button type="submit" className="button">
            แสดงรายงาน
          </button>
          <PrintButton />
        </div>
      </form>

      {tab === 'repairs' && <RepairsTab db={db} range={range} branches={branches} suffix={suffix} />}
      {tab === 'pm' && <PmTab db={db} range={range} suffix={suffix} />}
      {tab === 'equipment' && <EquipmentTab db={db} range={range} suffix={suffix} />}
    </div>
  );
}

type TabProps = { db: Awaited<ReturnType<typeof getSession>>['db']; range: { from: string; to: string; branchId: number | null }; suffix: string };

async function RepairsTab({ db, range, branches, suffix }: TabProps & { branches: Branch[] }) {
  const [summary, rows] = await Promise.all([getTicketSummary(db, range), getTicketRows(db, range)]);
  const branchLabel = (id: number | null, name: string | null) => name ?? (id === null ? 'ไม่ระบุสาขา' : (branches.find((b) => b.id === id)?.name ?? '-'));
  return (
    <>
      <div className="actions no-print">
        <CsvButton
          label="ส่งออก CSV (สรุป)"
          filename={`รายงานงานซ่อม-สรุป_${suffix}.csv`}
          rows={[
            ['สาขา', 'จำนวนงาน', 'งานค้าง', 'เกินกำหนด', 'ค่าใช้จ่าย (บาท)'],
            ...summary.byBranch.map((b) => [branchLabel(b.branchId, b.name), b.count, b.open, b.overdue, money(b.cost)]),
            ['รวม', summary.total, null, null, money(summary.totalCost)],
          ]}
        />
        <CsvButton
          label="ส่งออก CSV (รายการ)"
          filename={`รายงานงานซ่อม-รายการ_${suffix}.csv`}
          rows={[
            ['เลขที่', 'วันที่แจ้ง', 'หัวข้อ', 'หมวด', 'สาขา', 'สถานที่', 'ความเร่งด่วน', 'สถานะ', 'ผู้แจ้ง', 'ช่าง', 'อุปกรณ์', 'วันที่แก้เสร็จ', 'ค่าใช้จ่าย (บาท)'],
            ...rows.map((r) => [
              r.ticket_no,
              formatThaiDateTime(r.created_at),
              r.title,
              r.category,
              r.branch,
              r.location,
              PRIORITY_LABELS[r.priority as Priority] ?? r.priority,
              STATUS_LABELS[r.status as TicketStatus] ?? r.status,
              r.reporter,
              r.assignee,
              r.equipment,
              r.resolved_at ? formatThaiDateTime(r.resolved_at) : null,
              r.repair_cost,
            ]),
          ]}
        />
      </div>

      {summary.total === 0 && <p className="panel empty">ไม่มีใบแจ้งซ่อมในช่วงนี้</p>}

      <dl className="detail-grid summary">
        <div>
          <dt>จำนวนใบแจ้งซ่อมทั้งหมด</dt>
          <dd>{summary.total}</dd>
        </div>
        <div>
          <dt>ค่าใช้จ่ายรวม (ไม่นับใบที่ยกเลิก)</dt>
          <dd>{formatBaht(summary.totalCost)}</dd>
        </div>
        <div>
          <dt>เวลาเฉลี่ยจากแจ้งถึงแก้เสร็จ</dt>
          <dd>{summary.avgResolveHours === null ? '-' : `${summary.avgResolveHours} ชั่วโมง`}</dd>
        </div>
      </dl>

      {summary.byBranch.length > 0 && (
        <div className="table-wrap">
          <table>
            <caption>ตามสาขา</caption>
            <thead>
              <tr>
                <th scope="col">สาขา</th>
                <th scope="col">จำนวนงาน</th>
                <th scope="col">งานค้าง</th>
                <th scope="col">เกินกำหนด</th>
                <th scope="col">ค่าใช้จ่าย</th>
              </tr>
            </thead>
            <tbody>
              {summary.byBranch.map((b) => (
                <tr key={b.branchId ?? 'none'}>
                  <th scope="row">{branchLabel(b.branchId, b.name)}</th>
                  <td>{b.count}</td>
                  <td>{b.open}</td>
                  <td>{b.overdue}</td>
                  <td className="nowrap">{formatBaht(b.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <CountTable
        caption="ตามสถานะ"
        heading="สถานะ"
        total={summary.total}
        rows={summary.byStatus.map((s) => ({ key: s.status, label: STATUS_LABELS[s.status], count: s.count, tone: s.status }))}
      />
      <CountTable
        caption="ตามหมวด"
        heading="หมวด"
        total={summary.total}
        sorted
        rows={summary.byCategory.map((c) => ({ key: String(c.categoryId), label: c.name, count: c.count }))}
      />
      <CountTable
        caption="ตามช่าง"
        heading="ช่าง"
        total={summary.total}
        sorted
        rows={summary.byAssignee.map((a) => ({ key: a.assigneeId ?? 'none', label: a.name ?? 'ยังไม่มอบหมาย', count: a.count }))}
      />
    </>
  );
}

async function PmTab({ db, range, suffix }: TabProps) {
  let rounds;
  try {
    rounds = await getPmReport(db, range);
  } catch (e) {
    if (e instanceof InvalidRangeError) return <p className="alert alert-error">รายงาน PM เลือกช่วงได้ไม่เกิน 1 ปี</p>;
    throw e;
  }
  const summary = summarizePm(rounds);
  const yesNo = (b: boolean) => (b ? 'ใช่' : 'ไม่');
  return (
    <>
      <p className="muted">นับรอบที่ครบกำหนดในช่วงที่เลือกจนถึงวันนี้ รอบที่ยังไม่ถึงกำหนดไม่นับ ตรงเวลาคือบันทึกผลไม่เกินวันครบกำหนด</p>
      <div className="actions no-print">
        <CsvButton
          label="ส่งออก CSV (สรุป)"
          filename={`รายงานPM-สรุป_${suffix}.csv`}
          rows={[
            ['ผู้รับผิดชอบ', 'รอบทั้งหมด', 'ตรวจแล้ว', 'ตรงเวลา', 'ผ่าน', 'ไม่ผ่าน', 'ค้าง', 'ร้อยละตามแผน'],
            ...summary.map((s) => [s.assignee, s.total, s.done, s.onTime, s.pass, s.fail, s.pending, s.percent]),
          ]}
        />
        <CsvButton
          label="ส่งออก CSV (รายการ)"
          filename={`รายงานPM-รายการ_${suffix}.csv`}
          rows={[
            ['วันครบกำหนด', 'อุปกรณ์', 'ประเภทการตรวจ', 'ผู้รับผิดชอบ', 'สถานะ', 'ผล', 'วันที่บันทึก', 'ผู้บันทึก', 'ตรงเวลา', 'ใบแจ้งซ่อม'],
            ...rounds.map((r) => [
              formatThaiDate(r.dueDate),
              r.equipment,
              r.checkType,
              r.assignee,
              r.status === 'done' ? 'ตรวจแล้ว' : 'ค้าง',
              r.result === null ? null : r.result === 'pass' ? 'ผ่าน' : 'ไม่ผ่าน',
              r.inspectedAt ? formatThaiDateTime(r.inspectedAt) : null,
              r.inspector,
              r.status === 'done' ? yesNo(r.onTime) : null,
              r.ticketNo,
            ]),
          ]}
        />
      </div>
      {summary.length === 0 ? (
        <p className="panel empty">ไม่มีรอบตรวจที่ครบกำหนดในช่วงนี้</p>
      ) : (
        <div className="table-wrap">
          <table>
            <caption>PM ตามผู้รับผิดชอบ</caption>
            <thead>
              <tr>
                <th scope="col">ผู้รับผิดชอบ</th>
                <th scope="col">รอบทั้งหมด</th>
                <th scope="col">ตรวจแล้ว</th>
                <th scope="col">ตรงเวลา</th>
                <th scope="col">ผ่าน</th>
                <th scope="col">ไม่ผ่าน</th>
                <th scope="col">ค้าง</th>
                <th scope="col">ร้อยละตามแผน</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((s) => (
                <tr key={s.assigneeId}>
                  <th scope="row">{s.assignee}</th>
                  <td>{s.total}</td>
                  <td>{s.done}</td>
                  <td>{s.onTime}</td>
                  <td>{s.pass}</td>
                  <td>{s.fail}</td>
                  <td>{s.pending}</td>
                  <td>
                    <div className="bar-cell">
                      <span className="bar-track" aria-hidden="true">
                        {s.percent > 0 && <span className="bar" style={{ width: `${s.percent}%` }} />}
                      </span>
                      <span className="bar-value">{s.percent}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

async function EquipmentTab({ db, range, suffix }: TabProps) {
  const rows = await getEquipmentReport(db, range);
  return (
    <>
      <p className="muted">งานซ่อมนับตามวันที่แจ้ง ไม่นับใบที่ยกเลิก ผล PM นับรอบที่ครบกำหนดในช่วงนี้ เรียงจากซ่อมบ่อยที่สุด</p>
      <div className="actions no-print">
        <CsvButton
          label="ส่งออก CSV"
          filename={`รายงานทรัพย์สิน_${suffix}.csv`}
          rows={[
            ['รหัสทรัพย์สิน', 'ชื่อ', 'สาขา', 'งานซ่อม', 'ค่าใช้จ่าย (บาท)', 'PM ผ่าน', 'PM ไม่ผ่าน'],
            ...rows.map((r) => [r.assetTag, r.name, r.branch, r.repairs, money(r.cost), r.pmPass, r.pmFail]),
          ]}
        />
      </div>
      {rows.length === 0 ? (
        <p className="panel empty">ไม่มีงานซ่อมหรือผลตรวจ PM ของอุปกรณ์ในช่วงนี้</p>
      ) : (
        <div className="table-wrap">
          <table>
            <caption>ทรัพย์สิน</caption>
            <thead>
              <tr>
                <th scope="col">อุปกรณ์</th>
                <th scope="col">สาขา</th>
                <th scope="col">งานซ่อม</th>
                <th scope="col">ค่าใช้จ่าย</th>
                <th scope="col">PM ผ่าน</th>
                <th scope="col">PM ไม่ผ่าน</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.equipmentId}>
                  <th scope="row">
                    <Link href={`/equipment/${r.equipmentId}`}>
                      {r.assetTag} {r.name}
                    </Link>
                  </th>
                  <td>{r.branch ?? '-'}</td>
                  <td>{r.repairs}</td>
                  <td className="nowrap">{formatBaht(r.cost)}</td>
                  <td>{r.pmPass}</td>
                  <td>{r.pmFail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
