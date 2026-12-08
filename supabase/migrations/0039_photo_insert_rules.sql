-- Who may add a photo: before photos come from the reporter, the assignee or an admin; after photos from the
-- assignee or an admin while the repair is in progress or done. Nobody adds photos to a closed or cancelled ticket.
create function public.can_add_photo(p_ticket_id uuid, p_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tickets t
    where t.id = p_ticket_id
      and t.status not in ('closed', 'cancelled')
      and public.current_app_role() is not null
      and case p_kind
        when 'before' then public.current_app_role() = 'admin' or t.reporter_id = auth.uid() or t.assignee_id is not distinct from auth.uid()
        when 'after' then t.status in ('in_progress', 'done') and (public.current_app_role() = 'admin' or t.assignee_id is not distinct from auth.uid())
        else false
      end
  )
$$;
revoke all on function public.can_add_photo(uuid, text) from public, anon;
grant execute on function public.can_add_photo(uuid, text) to authenticated;

drop policy ticket_attachments_insert on public.ticket_attachments;
create policy ticket_attachments_insert on public.ticket_attachments for insert to authenticated
  with check (uploader_id = auth.uid() and public.can_add_photo(ticket_id, kind));

-- the file goes up before its row, and the bucket cannot tell the kind; every after uploader may also add before photos
drop policy ticket_photos_insert on storage.objects;
create policy ticket_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'ticket-photos'
    and case when split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_add_photo(split_part(name, '/', 1)::uuid, 'before')
        and public.ticket_photo_object_count(split_part(name, '/', 1)) < 12
      else false end
  );
