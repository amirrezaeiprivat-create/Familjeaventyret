-- Dated listings remain single rounds; an allocated bank chore retains its original weekly plan.
alter table public.chore_bank_items
  add column if not exists round_version uuid not null default gen_random_uuid(),
  add column if not exists scheduled_for date,
  add column if not exists estimated_minutes integer check (estimated_minutes between 1 and 600),
  add column if not exists manual_republish boolean not null default false,
  add column if not exists round_closed_at timestamptz;
alter table public.chores add column if not exists bank_round_id uuid;
create unique index if not exists chores_bank_round_unique
  on public.chores(bank_round_id) where bank_round_id is not null;

create or replace function public.admin_create_chore_bank_listing(
  p_family_id uuid, p_title text, p_description text, p_xp integer, p_tokens integer,
  p_difficulty text, p_required_people integer, p_cooldown_days integer,
  p_scheduled_for date, p_estimated_minutes integer, p_manual boolean
) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare v_id uuid;
begin
  if p_required_people > 1 and p_scheduled_for is null then raise exception 'Välj ett datum för en gemensam syssla.'; end if;
  if p_scheduled_for < (clock_timestamp() at time zone 'Europe/Stockholm')::date then raise exception 'Datumet har redan passerat.'; end if;
  if p_estimated_minutes is null or p_estimated_minutes not between 1 and 600 then raise exception 'Ange uppskattad tid mellan 1 och 600 minuter.'; end if;
  v_id := public.admin_create_chore_bank_item_configured(p_family_id,p_title,p_description,p_xp,p_tokens,p_difficulty,p_required_people,p_cooldown_days);
  update public.chore_bank_items set scheduled_for=p_scheduled_for, estimated_minutes=p_estimated_minutes,
    manual_republish=coalesce(p_manual,false) or p_scheduled_for is not null where id=v_id;
  return v_id;
end $$;

create or replace function public.cancel_chore_bank_reservation(p_item_id uuid,p_expected_round uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_item public.chore_bank_items%rowtype;
begin
  select * into v_item from public.chore_bank_items where id=p_item_id for update;
  if not found or auth.uid() is null or not public.app_is_family_member(v_item.family_id) then raise exception 'Reservationen hittades inte.'; end if;
  if v_item.round_version is distinct from p_expected_round then raise exception 'Omgången har ändrats. Ladda om listan.'; end if;
  delete from public.chore_bank_reservations where item_id=p_item_id and cycle_id=v_item.active_cycle_id and user_id=auth.uid();
end $$;

create or replace function public.expire_chore_bank_rounds(p_family_id uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_item public.chore_bank_items%rowtype;
begin
  if auth.uid() is null or not public.app_is_family_member(p_family_id) then raise exception 'Familjen hittades inte.'; end if;
  for v_item in select * from public.chore_bank_items where family_id=p_family_id
    and round_closed_at is null and scheduled_for < (clock_timestamp() at time zone 'Europe/Stockholm')::date
    order by id for update loop
    delete from public.chore_bank_reservations where item_id=v_item.id;
    update public.chore_bank_items set active_cycle_id=null,round_closed_at=clock_timestamp() where id=v_item.id;
  end loop;
end $$;

create or replace function public.admin_republish_chore_bank_item(p_item_id uuid,p_date date,p_expected_round uuid)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_item public.chore_bank_items%rowtype; v_today date;
begin
  select * into v_item from public.chore_bank_items where id=p_item_id for update;
  if not found or auth.uid() is null or not public.app_is_family_admin(v_item.family_id) then raise exception 'Sysslan hittades inte.'; end if;
  v_today := (clock_timestamp() at time zone 'Europe/Stockholm')::date;
  if v_item.round_version is distinct from p_expected_round then raise exception 'Omgången har ändrats. Ladda om listan.'; end if;
  if not v_item.is_active or not v_item.manual_republish or (v_item.round_closed_at is null and (v_item.scheduled_for is null or v_item.scheduled_for>=v_today)) then
    raise exception 'Det finns redan en öppen omgång.'; end if;
  if v_item.required_people>1 and p_date is null then raise exception 'Välj ett datum för en gemensam syssla.'; end if;
  if p_date<v_today then raise exception 'Datumet har redan passerat.'; end if;
  delete from public.chore_bank_reservations where item_id=p_item_id;
  update public.chore_bank_items set active_cycle_id=null,round_version=gen_random_uuid(),round_closed_at=null,cooldown_until=null,scheduled_for=p_date where id=p_item_id;
end $$;

create or replace function public.claim_chore_bank_item(p_item_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_item public.chore_bank_items%rowtype;
  v_plan public.weekly_plans%rowtype;
  v_chore_id uuid;
  v_cycle_id uuid;
  v_reserved integer;
  v_today date;
  v_week date;
begin
  if auth.uid() is null then raise exception 'Logga in för att reservera en extrasyssla.'; end if;
  select * into v_item from public.chore_bank_items where id=p_item_id for update;
  if not found or not v_item.is_active then raise exception 'Sysselbanksuppgiften finns inte längre.'; end if;
  if not public.app_is_family_member(v_item.family_id) then raise exception 'Du är inte medlem i den här familjen.'; end if;
  v_today := (clock_timestamp() at time zone 'Europe/Stockholm')::date;
  if v_item.round_closed_at is not null or v_item.scheduled_for < v_today then raise exception 'Omgången är stängd.'; end if;
  if v_item.cooldown_until is not null and v_item.cooldown_until > now() then raise exception 'Sysslan vilar fortfarande.'; end if;
  if exists(select 1 from public.chores where family_id=v_item.family_id and kind='curse' and resolved_at is null) then raise exception 'Resolve active curses first'; end if;

  -- A member who left the family must not hold a reservation slot forever.
  delete from public.chore_bank_reservations r
  where r.item_id=p_item_id and not exists(
    select 1 from public.family_members m where m.family_id=r.family_id and m.user_id=r.user_id and m.is_active
  );
  if exists(select 1 from public.chore_bank_reservations where item_id=p_item_id and user_id=auth.uid()) then raise exception 'Du har redan reserverat en plats för den här sysslan.'; end if;
  select count(*) into v_reserved from public.chore_bank_reservations where item_id=p_item_id;
  if v_reserved >= v_item.required_people then raise exception 'Alla platser är redan reserverade.'; end if;
  v_cycle_id := coalesce(v_item.active_cycle_id,gen_random_uuid());
  insert into public.chore_bank_reservations(family_id,item_id,cycle_id,user_id)
  values(v_item.family_id,p_item_id,v_cycle_id,auth.uid());
  update public.chore_bank_items set active_cycle_id=v_cycle_id where id=p_item_id;
  v_reserved := v_reserved + 1;
  if v_reserved < v_item.required_people then return null; end if;

  v_week := date_trunc('week', coalesce(v_item.scheduled_for,v_today)::timestamp)::date;
  if v_item.scheduled_for is not null then
    insert into public.weekly_plans(family_id,week_start,created_by)
    values(v_item.family_id,v_week,v_item.created_by)
    on conflict (family_id,week_start) do nothing;
  end if;
  select * into v_plan from public.weekly_plans where family_id=v_item.family_id and week_start=v_week and status='open' for update;
  if not found then raise exception 'Ingen öppen veckoplan hittades.'; end if;

  insert into public.chores(family_id,plan_id,kind,title,description,difficulty,xp_reward,token_reward,created_by,bank_round_id)
  values(v_item.family_id,v_plan.id,'weekly',v_item.title,v_item.description,v_item.difficulty,v_item.xp_reward,v_item.token_reward,auth.uid(),v_cycle_id)
  returning id into v_chore_id;
  insert into public.chore_assignments(family_id,chore_id,user_id,assigned_by,scheduled_for)
  select v_item.family_id,v_chore_id,r.user_id,auth.uid(),v_item.scheduled_for
  from public.chore_bank_reservations r
  join public.family_members m on m.family_id=r.family_id and m.user_id=r.user_id and m.is_active
  where r.item_id=p_item_id and r.cycle_id=v_cycle_id;
  insert into public.notifications(family_id,user_id,message)
  select family_id,user_id,format('Extrasysslan ”%s” har delats ut. Du hittar den under Uppdrag.',v_item.title)
  from public.chore_assignments where chore_id=v_chore_id;
  delete from public.chore_bank_reservations where item_id=p_item_id and cycle_id=v_cycle_id;
  update public.chore_bank_items
  set active_cycle_id=null,round_version=gen_random_uuid(),
      round_closed_at=case when v_item.manual_republish or v_item.scheduled_for is not null then clock_timestamp() else null end,
      cooldown_until=case when v_item.manual_republish or v_item.scheduled_for is not null or cooldown_days=0 then null else now()+make_interval(days=>cooldown_days) end,
      claimed_by=null,claimed_at=null,claimed_chore_id=null
  where id=p_item_id;
  return v_chore_id;
end;
$$;

create or replace function public.claim_chore_bank_round(p_item_id uuid,p_expected_round uuid)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare v_item public.chore_bank_items%rowtype;
begin
  select * into v_item from public.chore_bank_items where id=p_item_id for update;
  if not found or auth.uid() is null or not public.app_is_family_member(v_item.family_id) then raise exception 'Omgången hittades inte.'; end if;
  if v_item.round_version is distinct from p_expected_round then raise exception 'Omgången har ändrats. Ladda om listan.'; end if;
  return public.claim_chore_bank_item(p_item_id);
end $$;

create or replace function public.submit_chore(p_chore_id uuid)
returns uuid language plpgsql security definer set search_path=public,pg_temp
as $$
declare v_chore public.chores%rowtype; v_submission uuid; v_deadline timestamptz; v_grace public.creature_effects%rowtype;
begin
  select * into v_chore from public.chores where id=p_chore_id and is_active for update;
  if not found or not public.app_is_family_member(v_chore.family_id) then raise exception 'Chore not found or family access required'; end if;
  if not exists(select 1 from public.chore_assignments where chore_id=v_chore.id and user_id=auth.uid()) then raise exception 'This chore is not assigned to you'; end if;
  if v_chore.kind='weekly' then
    if exists(select 1 from public.chores where family_id=v_chore.family_id and kind='curse' and resolved_at is null) then raise exception 'Resolve active curses first'; end if;
    if v_chore.bank_round_id is null and not exists(select 1 from public.weekly_plans where id=v_chore.plan_id and status='open' and week_start=date_trunc('week',now() at time zone 'Europe/Stockholm')::date) then raise exception 'This weekly plan is not active yet or is closed'; end if;
    select coalesce(a.deadline_at,v_chore.deadline_at) into v_deadline from public.chore_assignments a where a.chore_id=v_chore.id and a.user_id=auth.uid();
    if v_deadline is not null and now()>v_deadline then
      select * into v_grace from public.creature_effects where family_id=v_chore.family_id and user_id=auth.uid() and effect_key='deadline_grace' and payload->>'chore_id'=v_chore.id::text and uses_remaining>0 and (expires_at is null or expires_at>now()) order by created_at limit 1 for update;
      if not found then raise exception 'This task deadline has passed'; end if;
      update public.creature_effects set uses_remaining=uses_remaining-1 where id=v_grace.id;
    end if;
  end if;
  if exists(select 1 from public.quest_submissions where chore_id=v_chore.id and user_id=auth.uid() and status in ('pending_approval','approved')) then raise exception 'This chore is already submitted'; end if;
  insert into public.quest_submissions(family_id,chore_id,user_id,xp_reward,token_reward)
  values(v_chore.family_id,v_chore.id,auth.uid(),case when v_chore.kind='curse' then 0 else v_chore.xp_reward end,case when v_chore.kind='curse' then 0 else v_chore.token_reward end)
  returning id into v_submission;
  return v_submission;
end $$;


revoke all on function public.admin_create_chore_bank_listing(uuid,text,text,integer,integer,text,integer,integer,date,integer,boolean),public.cancel_chore_bank_reservation(uuid,uuid),public.expire_chore_bank_rounds(uuid),public.admin_republish_chore_bank_item(uuid,date,uuid),public.claim_chore_bank_round(uuid,uuid) from public,anon;
grant execute on function public.admin_create_chore_bank_listing(uuid,text,text,integer,integer,text,integer,integer,date,integer,boolean),public.cancel_chore_bank_reservation(uuid,uuid),public.expire_chore_bank_rounds(uuid),public.admin_republish_chore_bank_item(uuid,date,uuid),public.claim_chore_bank_round(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
