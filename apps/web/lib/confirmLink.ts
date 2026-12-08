// the only links /auth/confirm takes: supabase/templates/invite.html and recovery.html
export const CONFIRM_TYPES = ['invite', 'recovery'] as const;
export type ConfirmType = (typeof CONFIRM_TYPES)[number];

export const isConfirmType = (v: unknown): v is ConfirmType => CONFIRM_TYPES.includes(v as ConfirmType);
