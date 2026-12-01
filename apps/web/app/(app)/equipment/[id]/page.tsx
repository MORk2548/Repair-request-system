import { getEquipment, getEquipmentHistory, listBranches, listDepartments, listEquipmentTypes } from '@repair/api';
import { EQUIPMENT_STATUS_LABELS, STATUS_LABELS, formatBaht, formatThaiDate, formatThaiDateTime } from '@repair/core';
import { headers } from 'next/headers';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { PrintButton } from '../../../../components/ReportTools';
import { getSession } from '../../../../lib/session';

const thaiDate = (d: string | null) => (d ? formatThaiDate(d) : '-');

export default async function EquipmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { db, role } = await getSession();
  if (role === 'reporter') redirect('/tickets');
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [equipment, history, departments, branches, types] = await Promise.all([
    getEquipment(db, id),
    getEquipmentHistory(db, id),
    listDepartments(db, { includeInactive: true }),
    listBranches(db, { includeInactive: true }),
    listEquipmentTypes(db, { includeInactive: true }),
  ]);
  if (!equipment) notFound();
  const h = await headers();
  const reportUrl = `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host')}/tickets/new?equipment=${equipment.id}`;
  // our own markup from a URL we built, never user text
  const qr = await QRCode.toString(reportUrl, { type: 'svg', margin: 1 });
  const name = (list: { id: number; name: string }[], v: number | null) => list.find((x) => x.id === v)?.name ?? '-';
  const item = (label: string, value: string) => (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );

  return (
    <div className="stack print-label">
      <p>
        <Link className="button button-secondary" href="/equipment">กลับไปที่ทะเบียนทรัพย์สิน</Link>
      </p>
      <article className="panel">
        <div className="detail-head">
          <span className="ticket-code">{equipment.assetTag}</span>
          <span>{EQUIPMENT_STATUS_LABELS[equipment.status]}</span>
        </div>
        <h1>{equipment.name}</h1>
        <dl className="detail-grid">
          {item('ประเภท', name(types, equipment.typeId))}
          {item('ยี่ห้อ รุ่น', [equipment.brand, equipment.model].filter(Boolean).join(' ') || '-')}
          {item('หมายเลขเครื่อง (SN)', equipment.serialNo ?? '-')}
          {item('ชื่อเครื่อง', equipment.hostName ?? '-')}
          {item('จอ', [equipment.monitorModel, equipment.monitorSerialNo].filter(Boolean).join(' · ') || '-')}
          {item('ผู้ใช้งาน', equipment.userName ?? '-')}
          {item('แผนก', name(departments, equipment.departmentId))}
          {item('สาขา', name(branches, equipment.branchId))}
          {item('สถานที่ติดตั้ง', equipment.installLocation ?? '-')}
          {item('วันที่ซื้อ', thaiDate(equipment.purchaseDate))}
          {item('วันหมดประกัน', thaiDate(equipment.warrantyExpiresOn))}
          {item('หมายเหตุ', equipment.note ?? '-')}
        </dl>
      </article>
      <section className="panel qr-label" aria-labelledby="qr-heading">
        <h2 id="qr-heading" className="no-print">ป้าย QR สำหรับแจ้งซ่อม</h2>
        <p className="no-print">พิมพ์แล้วติดที่เครื่อง ผู้ใช้สแกนด้วยกล้องโทรศัพท์แล้วฟอร์มแจ้งซ่อมจะเลือกอุปกรณ์นี้ไว้ให้</p>
        <div className="qr-card">
          <div className="qr-code" role="img" aria-label={`QR code ลิงก์แจ้งซ่อม ${equipment.assetTag}`} dangerouslySetInnerHTML={{ __html: qr }} />
          <div>
            <strong>{equipment.assetTag}</strong>
            <div>{equipment.name}</div>
            <div>สแกนเพื่อแจ้งซ่อม</div>
          </div>
        </div>
        <p className="no-print">
          <PrintButton />
        </p>
      </section>
      <section className="stack" aria-labelledby="history">
        <h2 id="history">ประวัติการซ่อม</h2>
        <p>
          ทั้งหมด {history.tickets.length} ใบ ค่าใช้จ่ายรวม {formatBaht(history.totalCost)} (ไม่นับใบที่ยกเลิก)
        </p>
        {history.tickets.length === 0 ? (
          <div className="panel empty">
            <p>ยังไม่มีใบแจ้งซ่อมของอุปกรณ์นี้</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>เลขที่</th>
                  <th>หัวข้อ</th>
                  <th>สถานะ</th>
                  <th>ช่าง</th>
                  <th>วันที่แจ้ง</th>
                  <th>ค่าใช้จ่าย</th>
                </tr>
              </thead>
              <tbody>
                {history.tickets.map((t) => (
                  <tr key={t.id}>
                    <td className="nowrap">
                      <Link href={`/tickets/${t.id}`}>{t.ticketNo}</Link>
                    </td>
                    <td>{t.title}</td>
                    <td>
                      <span className={`status status-${t.status}`}>{STATUS_LABELS[t.status]}</span>
                    </td>
                    <td>{t.assigneeName ?? '-'}</td>
                    <td className="nowrap">{formatThaiDateTime(t.createdAt)}</td>
                    <td className="nowrap">{t.repairCost === null ? '-' : formatBaht(t.repairCost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
