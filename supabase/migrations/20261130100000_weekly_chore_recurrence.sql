-- Add secure week-to-week recurrence for family chores.
alter table public.chores
  add column if not exists repeat_weekly boolean not null default false,
  add column if not exists repeat_key uuid;

create unique index if not exists chores_plan_repeat_key_uidx
  on public.chores(plan_id, repeat_key)
  where repeat_key is not null;

create or replace function public.copy_weekly_chore_recurrences(p_plan_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_plan public.weekly_plans%rowtype;
  v_previous_plan_id uuid;
  v_source public.chores%rowtype;
  v_new_chore_id uuid;
  v_count integer := 0;
begin
  select * into v_plan
  from public.weekly_plans
  where id = p_plan_id
  for update;
  if not found or v_plan.status <> 'open' then return 0; end if;

  select id into v_previous_plan_id
  from public.weekly_plans
  where family_id = v_plan.family_id
    and week_start = v_plan.week_start - 7;
  if v_previous_plan_id is null then return 0; end if;

  for v_source in
    select * from public.chores
    where plan_id = v_previous_plan_id
      and family_id = v_plan.family_id
      and kind = 'weekly'
      and is_active
      and repeat_weekly
      and repeat_key is not null
    order by created_at, id
  loop
    insert into public.chores(
      family_id, plan_id, kind, title, description, difficulty,
      xp_reward, token_reward, created_by, is_active,
      repeat_weekly, repeat_key
    ) values (
      v_source.family_id, v_plan.id, 'weekly', v_source.title,
      v_source.description, v_source.difficulty,
      v_source.xp_reward, v_source.token_reward,
      v_source.created_by, true, true, v_source.repeat_key
    )
    on conflict (plan_id, repeat_key) where repeat_key is not null do nothing
    returning id into v_new_chore_id;

    if v_new_chore_id is not null then
      insert into public.chore_assignments(
        family_id, chore_id, user_id, assigned_by, scheduled_for
      )
      select
        assignment.family_id,
        v_new_chore_id,
        assignment.user_id,
        assignment.assigned_by,
        case when assignment.scheduled_for is null then null
          else assignment.scheduled_for + 7
        end
      from public.chore_assignments assignment
      join public.family_members member
        on member.family_id = assignment.family_id
       and member.user_id = assignment.user_id
       and member.is_active
      where assignment.chore_id = v_source.id;
      v_count := v_count + 1;
    end if;
    v_new_chore_id := null;
  end loop;
  return v_count;
end;
$$;

create or replace function public.seed_weekly_chore_recurrences()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.copy_weekly_chore_recurrences(new.id);
  return new;
end;
$$;

drop trigger if exists weekly_plans_seed_chore_recurrences on public.weekly_plans;
create trigger weekly_plans_seed_chore_recurrences
after insert on public.weekly_plans
for each row execute function public.seed_weekly_chore_recurrences();

create or replace function public.admin_set_weekly_chore_recurrence(
  p_chore_ids uuid[],
  p_repeat boolean
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_anchor public.chores%rowtype;
  v_plan public.weekly_plans%rowtype;
  v_distinct_count integer;
  v_changed_count integer;
  v_repeat_key uuid;
begin
  if auth.uid() is null then raise exception 'Logga in för att fortsätta.'; end if;
  if coalesce(cardinality(p_chore_ids), 0) < 1
     or p_repeat is null
     or cardinality(p_chore_ids) <> (select count(distinct ids.id)::integer from unnest(p_chore_ids) ids(id)) then
    raise exception 'Välj minst en giltig syssla.';
  end if;

  select chore.* into v_anchor
  from public.chores chore
  where chore.id = p_chore_ids[1]
    and chore.kind = 'weekly'
    and chore.is_active
  for update;
  if not found or not public.app_is_family_admin(v_anchor.family_id) then
    raise exception 'Sysslan hittades inte eller så saknas administratörsbehörighet.';
  end if;

  select * into v_plan
  from public.weekly_plans
  where id = v_anchor.plan_id and family_id = v_anchor.family_id
  for update;
  if not found or v_plan.status <> 'open'
     or v_plan.week_start not in (
       date_trunc('week', now() at time zone 'Europe/Stockholm')::date,
       date_trunc('week', now() at time zone 'Europe/Stockholm')::date + 7
     ) then
    raise exception 'Bara sysslor i denna vecka eller nästa vecka kan upprepas.';
  end if;

  select count(distinct chore.id)::integer into v_distinct_count
  from public.chores chore
  where chore.id = any(p_chore_ids)
    and chore.family_id = v_anchor.family_id
    and chore.plan_id = v_anchor.plan_id
    and chore.kind = 'weekly'
    and chore.is_active;
  if v_distinct_count <> cardinality(p_chore_ids) then
    raise exception 'Alla valda sysslor måste tillhöra samma familj och vecka.';
  end if;
  if exists(select 1 from public.quest_submissions where chore_id = any(p_chore_ids)) then
    raise exception 'En syssla som skickats in kan inte ändras till återkommande.';
  end if;

  if p_repeat then
    update public.chores chore
    set repeat_weekly = true,
        repeat_key = coalesce(chore.repeat_key, chore.id)
    where chore.id = any(p_chore_ids);
  else
    for v_repeat_key in
      select distinct coalesce(chore.repeat_key, chore.id)
      from public.chores chore
      where chore.id = any(p_chore_ids)
    loop
      update public.chores
      set repeat_weekly = false
      where family_id = v_anchor.family_id
        and (repeat_key = v_repeat_key or id = v_repeat_key);
    end loop;
  end if;

  v_changed_count := cardinality(p_chore_ids);
  if p_repeat then
    perform public.copy_weekly_chore_recurrences(
      (select plan.id from public.weekly_plans plan
       where plan.family_id = v_plan.family_id
         and plan.week_start = v_plan.week_start + 7
         and plan.status = 'open')
    );
  end if;
  return v_changed_count;
end;
$$;

revoke all on function public.copy_weekly_chore_recurrences(uuid) from public, anon, authenticated;
revoke all on function public.seed_weekly_chore_recurrences() from public, anon, authenticated;
revoke all on function public.admin_set_weekly_chore_recurrence(uuid[], boolean) from public, anon;
grant execute on function public.admin_set_weekly_chore_recurrence(uuid[], boolean) to authenticated;
notify pgrst, 'reload schema';
