-- 0037_schedule_visit.sql uses this value; a new enum value cannot be used in the transaction that adds it.
alter type public.ticket_event_action add value 'scheduled';
