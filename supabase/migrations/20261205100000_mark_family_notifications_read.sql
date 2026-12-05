-- Mark only the notifications shown to the signed-in member. Never remove history.
alter table public.notifications add column if not exists read_at timestamptz;
create or replace function public.mark_family_notifications_read(p_family_id uuid, p_notification_ids uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_count integer;
begin
  if v_user_id is null or not public.app_is_family_member(p_family_id) then
    raise exception 'Active family membership required' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_notification_ids), 0) > 20 then
    raise exception 'Too many notification IDs' using errcode = '22023';
  end if;
  update public.notifications
    set read_at = now()
    where family_id = p_family_id and user_id = v_user_id
      and read_at is null and id = any(p_notification_ids);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.mark_family_notifications_read(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.mark_family_notifications_read(uuid, uuid[]) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables)
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                     and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;

notify pgrst,'reload schema';
