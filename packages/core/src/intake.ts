import { z } from 'zod';

// how a ticket reached an admin who opened it for its reporter; 'self' (the reporter filed it) has no label
export const INTAKE_CHANNELS = ['phone', 'walk_in', 'email'] as const;
export type IntakeChannel = (typeof INTAKE_CHANNELS)[number];

export const INTAKE_CHANNEL_LABELS: Readonly<Record<IntakeChannel, string>> = {
  phone: 'โทรศัพท์',
  walk_in: 'มาแจ้งด้วยตนเอง',
  email: 'อีเมล',
};

export const onBehalfSchema = z.object({
  reporterId: z.guid('กรุณาเลือกผู้แจ้งจากรายชื่อ'),
  channel: z.enum(INTAKE_CHANNELS, 'กรุณาเลือกช่องทางที่รับแจ้ง'),
});
export type OnBehalfInput = z.output<typeof onBehalfSchema>;

// the created event of a ticket opened on behalf keeps the channel code as its detail (0014_on_behalf.sql)
export const intakeNote = (detail: string | null, actorName: string): string | null =>
  detail !== null && (INTAKE_CHANNELS as readonly string[]).includes(detail)
    ? `เปิดงานแทนโดย ${actorName} (${INTAKE_CHANNEL_LABELS[detail as IntakeChannel]})`
    : null;
