-- its own migration: a new enum value cannot be used in the transaction that adds it, and 0032 uses it
alter type public.ticket_status add value 'on_hold' after 'in_progress';
