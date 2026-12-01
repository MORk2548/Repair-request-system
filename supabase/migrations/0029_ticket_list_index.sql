-- every ticket list orders by created_at desc, id desc and pages with a cursor on the same pair
create index tickets_created_at_id_idx on public.tickets (created_at desc, id desc);
