begin;

alter table public.weekly_plans add column if not exists auto_close_due_at timestamptz;
alter table public.creature_chest_credits add column if not exists popup_seen_at timestamptz;

create or replace function public.weekly_cutoff_stockholm(p_week_start date)
returns timestamptz language sql immutable strict set search_path=public,pg_temp as $$
  select ((p_week_start+6)::timestamp + interval '23 hours 59 minutes') at time zone 'Europe/Stockholm'
$$;

create or replace function public.set_weekly_auto_cutoff()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  if new.week_start >= date_trunc('week',clock_timestamp() at time zone 'Europe/Stockholm')::date then
    new.auto_close_due_at := public.weekly_cutoff_stockholm(new.week_start);
  end if;
  return new;
end $$;
drop trigger if exists set_weekly_auto_cutoff on public.weekly_plans;
create trigger set_weekly_auto_cutoff before insert on public.weekly_plans
for each row execute function public.set_weekly_auto_cutoff();

-- Existing past weeks and previously closed plans are not reopened or rewarded.
update public.weekly_plans set auto_close_due_at=public.weekly_cutoff_stockholm(week_start)
where status='open' and auto_close_due_at is null
and week_start>=date_trunc('week',clock_timestamp() at time zone 'Europe/Stockholm')::date;

create index if not exists weekly_plans_auto_close_due_idx on public.weekly_plans(auto_close_due_at)
where status='open' and auto_close_due_at is not null;

create table if not exists public.weekly_close_outcomes (
  plan_id uuid primary key references public.weekly_plans(id) on delete cascade,
  cutoff timestamptz not null,
  expected_submissions uuid[] not null default '{}',
  status text not null check (status in ('waiting','not_earned','awarded'))
);
alter table public.weekly_close_outcomes enable row level security;
revoke all on public.weekly_close_outcomes from public,anon,authenticated;

-- Recompute waiting outcomes until the last on-time submission is decided.
-- The plan row lock serializes the job and any legacy admin invocation.
create or replace function public.finish_automatic_week(p_plan_id uuid)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare
  p public.weekly_plans%rowtype;
  outcome public.weekly_close_outcomes%rowtype;
  needed integer;
  on_time integer;
  issued integer;
  submission_ids uuid[];
begin
  select * into p from public.weekly_plans where id=p_plan_id for update;
  if not found or p.auto_close_due_at is null or clock_timestamp()<p.auto_close_due_at then
    return 0;
  end if;

  select * into outcome from public.weekly_close_outcomes where plan_id=p.id;
  if p.status='open' then
    with required as (
      select c.id as chore_id,a.user_id
      from public.chores c left join public.chore_assignments a on a.chore_id=c.id
      where c.plan_id=p.id and c.kind='weekly' and c.is_active and c.created_at<p.auto_close_due_at
      union all
      select c.id,a.user_id
      from public.chores c left join public.chore_assignments a on a.chore_id=c.id
      where c.family_id=p.family_id and c.kind='curse' and c.is_active
        and c.created_at<p.auto_close_due_at and (c.resolved_at is null or c.resolved_at>=p.auto_close_due_at)
    )
    select count(*),count(s.id),coalesce(array_agg(s.id) filter(where s.id is not null),'{}')
      into needed,on_time,submission_ids
    from required r left join lateral (
      select x.id from public.quest_submissions x
      where x.chore_id=r.chore_id and x.user_id=r.user_id and x.submitted_at<p.auto_close_due_at
        and x.status in ('pending_approval','approved')
      order by x.submitted_at desc,x.id limit 1
    ) s on true;

    insert into public.weekly_close_outcomes(plan_id,cutoff,expected_submissions,status)
      values(p.id,p.auto_close_due_at,submission_ids,
        case when needed>0 and needed=on_time and exists(
          select 1 from public.chores c where c.plan_id=p.id and c.kind='weekly' and c.is_active and c.created_at<p.auto_close_due_at
        ) then 'waiting' else 'not_earned' end)
      returning * into outcome;
    update public.weekly_plans set status='closed',closed_at=p.auto_close_due_at where id=p.id;
  end if;

  if outcome.status is distinct from 'waiting' then return 0; end if;
  if exists(
    select 1 from unnest(outcome.expected_submissions) e(id)
    left join public.quest_submissions s on s.id=e.id
    where s.id is null or s.status='rejected'
  ) then
    update public.weekly_close_outcomes set status='not_earned' where plan_id=p.id;
    return 0;
  end if;
  if exists(select 1 from public.quest_submissions where id=any(outcome.expected_submissions) and status<>'approved') then
    return 0;
  end if;
  insert into public.weekly_rewards(family_id,plan_id,user_id)
    select p.family_id,p.id,m.user_id from public.family_members m where m.family_id=p.family_id and m.is_active
    on conflict(plan_id,user_id,chest_type) do nothing;
  insert into public.creature_chest_credits(family_id,user_id,chest_type,source)
    select wr.family_id,wr.user_id,'diamond','weekly_reward:'||wr.id::text
    from public.weekly_rewards wr where wr.plan_id=p.id and wr.opened_at is null
    on conflict do nothing;
  get diagnostics issued=row_count;
  update public.weekly_close_outcomes set status='awarded' where plan_id=p.id;
  return issued;
end $$;

create or replace function public.process_automatic_weeks()
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare v_plan uuid; v_total integer:=0;
begin
  for v_plan in
    select p.id from public.weekly_plans p
    where p.auto_close_due_at<=clock_timestamp()
      and (p.status='open' or exists(select 1 from public.weekly_close_outcomes o where o.plan_id=p.id and o.status='waiting'))
    order by p.auto_close_due_at,p.id for update of p skip locked
  loop
    v_total:=v_total+public.finish_automatic_week(v_plan);
  end loop;
  return v_total;
end $$;

revoke all on function public.set_weekly_auto_cutoff(),public.finish_automatic_week(uuid),public.process_automatic_weeks()
from public,anon,authenticated;

-- Keep the old RPC callable by its original admin UI, but never close early.
create or replace function public.close_weekly_plan(p_plan_id uuid)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare p public.weekly_plans%rowtype;
begin
  select * into p from public.weekly_plans where id=p_plan_id;
  if not found or not public.app_is_family_admin(p.family_id) then
    raise exception 'Veckan finns inte eller du saknar administratörsbehörighet.';
  end if;
  if p.auto_close_due_at is null or clock_timestamp()<p.auto_close_due_at then
    raise exception 'Veckan stängs automatiskt på söndag kl. 23.59.';
  end if;
  return public.finish_automatic_week(p.id);
end $$;

-- Existing credits stay in the chest shelf. Mark only a notice owned by this
-- signed-in family member; acknowledging it does not redeem the credit.
create or replace function public.ack_weekly_chest_notice(p_credit_id uuid)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
begin
  update public.creature_chest_credits c
    set popup_seen_at=coalesce(c.popup_seen_at,clock_timestamp())
    where c.id=p_credit_id and c.user_id=auth.uid() and public.app_is_family_member(c.family_id)
      and c.chest_type='diamond' and c.source like 'weekly_reward:%' and c.redeemed_at is null;
  return found;
end $$;
revoke all on function public.ack_weekly_chest_notice(uuid) from public,anon,authenticated;
grant execute on function public.ack_weekly_chest_notice(uuid) to authenticated;

create or replace function public.submit_chore(p_chore_id uuid)
returns uuid language plpgsql security definer set search_path=public,pg_temp
as $$
declare v_chore public.chores%rowtype; v_submission uuid; v_deadline timestamptz; v_week_cutoff timestamptz; v_submit_time timestamptz; v_grace public.creature_effects%rowtype;
begin
  select * into v_chore from public.chores where id=p_chore_id and is_active for update;
  if not found or not public.app_is_family_member(v_chore.family_id) then raise exception 'Chore not found or family access required'; end if;
  if not exists(select 1 from public.chore_assignments where chore_id=v_chore.id and user_id=auth.uid()) then raise exception 'This chore is not assigned to you'; end if;
  if v_chore.kind='weekly' then
    -- Serialize with the finalizer and use actual server time, not the browser.
    -- The weekly cutoff cannot be bypassed by per-chore grace.
    select auto_close_due_at into v_week_cutoff from public.weekly_plans where id=v_chore.plan_id for share;
    if v_week_cutoff is not null and clock_timestamp()>=v_week_cutoff then
      raise exception 'Veckan är stängd för nya inlämningar.';
    end if;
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
  v_submit_time:=clock_timestamp();
  if v_week_cutoff is not null and v_submit_time>=v_week_cutoff then
    raise exception 'Veckan är stängd för nya inlämningar.';
  end if;
  insert into public.quest_submissions(family_id,chore_id,user_id,xp_reward,token_reward,submitted_at)
  values(v_chore.family_id,v_chore.id,auth.uid(),case when v_chore.kind='curse' then 0 else v_chore.xp_reward end,case when v_chore.kind='curse' then 0 else v_chore.token_reward end,v_submit_time)
  returning id into v_submission;
  return v_submission;
end $$;


notify pgrst,'reload schema';
commit;
