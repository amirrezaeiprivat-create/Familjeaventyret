-- New weekly approvals count the local submission day, not the decision day.
-- Keep existing XP, coins, streaks and badges. No past submission rows are edited.
begin;
create schema if not exists family_streak_private;
revoke all on schema family_streak_private from public,anon,authenticated;
create table if not exists family_streak_private.days (
  family_id uuid not null,
  user_id uuid not null,
  day date not null,
  credit integer not null default 1 check (credit>0),
  legacy_anchor boolean not null default false,
  bridged boolean not null default false,
  primary key (family_id,user_id,day),
  foreign key (family_id,user_id) references public.family_members(family_id,user_id) on delete cascade
);
alter table family_streak_private.days enable row level security;
revoke all on family_streak_private.days from public,anon,authenticated;
alter table public.family_members add column if not exists streak_v2_best integer not null default 0;

insert into family_streak_private.days(family_id,user_id,day,credit,legacy_anchor)
  select family_id,user_id,last_streak_date,streak,true
  from public.family_members where streak>0 and last_streak_date is not null
  on conflict do nothing;

with old_days as (
  select distinct s.family_id,s.user_id,(s.decided_at at time zone 'Europe/Stockholm')::date as day
  from public.quest_submissions s join public.chores c on c.id=s.chore_id
  where s.status='approved' and c.kind='weekly' and s.decided_at is not null
), old_runs as (
  select family_id,user_id,count(*)::integer as length
  from (
    select *,day-(row_number() over(partition by family_id,user_id order by day))::integer as island
    from old_days
  ) grouped group by family_id,user_id,island
), old_bests as (
  select family_id,user_id,max(length) as best from old_runs group by family_id,user_id
)
update public.family_members m set streak_v2_best=greatest(m.streak,coalesce(
  (select best from old_bests o where o.family_id=m.family_id and o.user_id=m.user_id),0))
where m.streak_v2_best=0;

create or replace function public.decide_quest_submission(p_submission_id uuid,p_decision text,p_reason text default '')
returns void language plpgsql security definer set search_path=public,pg_temp
as $$
declare v_sub public.quest_submissions%rowtype; v_chore public.chores%rowtype; v_admin_name text; v_day date; v_head date; v_previous date; v_bridged boolean;
  v_added boolean; v_shield uuid; v_current integer; v_best integer;
begin
  if p_decision is null or p_decision not in ('approved','rejected') then raise exception 'Decision must be approved or rejected'; end if;
  select * into v_sub from public.quest_submissions where id=p_submission_id for update;
  if not found or v_sub.status<>'pending_approval' then raise exception 'Submission is no longer pending'; end if;
  if not public.app_is_family_admin(v_sub.family_id) then raise exception 'Only a family admin can decide submissions'; end if;
  select * into v_chore from public.chores where id=v_sub.chore_id for update;
  select display_name into v_admin_name from public.family_members where family_id=v_sub.family_id and user_id=auth.uid();
  if v_chore.kind='weekly' then
    -- Serialize decisions on different chores for the same player.
    perform 1 from public.family_members where family_id=v_sub.family_id and user_id=v_sub.user_id for update;
    v_day:=(v_sub.submitted_at at time zone 'Europe/Stockholm')::date;
  end if;
  update public.quest_submissions set status=p_decision,decided_by=auth.uid(),decided_at=now(),rejection_reason=case when p_decision='rejected' then left(trim(coalesce(p_reason,'')),500) else '' end,rewarded_at=case when p_decision='approved' and v_chore.kind='weekly' then now() else null end where id=v_sub.id;
  if v_chore.kind='curse' then
    if p_decision='approved' then update public.chores set resolved_at=now() where id=v_chore.id; end if;
  elsif v_chore.kind='weekly' then
    if p_decision='approved' then
      -- Legacy credit stays as recorded: never double-count a day at/before the old anchor.
      insert into family_streak_private.days(family_id,user_id,day)
        select v_sub.family_id,v_sub.user_id,v_day
        where not exists(
          select 1 from family_streak_private.days
          where family_id=v_sub.family_id and user_id=v_sub.user_id and legacy_anchor and day>=v_day
        )
        on conflict do nothing;
      v_added:=found;
    end if;
    select day,bridged into v_head,v_bridged from family_streak_private.days
      where family_id=v_sub.family_id and user_id=v_sub.user_id order by day desc limit 1;
    select max(day) into v_previous from family_streak_private.days
      where family_id=v_sub.family_id and user_id=v_sub.user_id and day<v_head;
    -- Do not spend a shield on a gap that an already-submitted chore can still fill.
    -- If that submission is rejected, revisit the gap without awarding any XP.
    if v_head>v_previous+1 and not v_bridged
      and ((v_added and v_day>=v_previous) or (p_decision='rejected' and v_day>v_previous and v_day<v_head))
      and not exists(
        select 1 from public.quest_submissions s join public.chores c on c.id=s.chore_id
        where s.family_id=v_sub.family_id and s.user_id=v_sub.user_id and s.status='pending_approval' and c.kind='weekly'
          and s.submitted_at >= ((v_previous+1)::timestamp at time zone 'Europe/Stockholm')
          and s.submitted_at < (v_head::timestamp at time zone 'Europe/Stockholm')
      ) then
      select id into v_shield from public.creature_effects
        where family_id=v_sub.family_id and user_id=v_sub.user_id
          and effect_key in ('streak_shield','streak_shield_plus') and uses_remaining>0
          and starts_at<=now() and (expires_at is null or expires_at>now())
        order by created_at,id limit 1 for update;
      if v_shield is not null then
        update public.creature_effects set uses_remaining=uses_remaining-1 where id=v_shield;
        update family_streak_private.days set bridged=true
          where family_id=v_sub.family_id and user_id=v_sub.user_id and day=v_head;
      end if;
    end if;

    -- Recompute in calendar order, so a late approval can link previously approved days.
    with ordered as (
      select day,credit,bridged,lag(day) over(order by day) as prior
      from family_streak_private.days where family_id=v_sub.family_id and user_id=v_sub.user_id
    ), grouped as (
      select day,case when bridged and day>prior+1 then 0 else credit end as increment,
        sum(case when prior is null or (day>prior+1 and not bridged) then 1 else 0 end) over(order by day) as run
      from ordered
    ), lengths as (
      select max(day) as last_day,sum(increment)::integer as duration from grouped group by run
    )
    select coalesce(max(duration) filter (where last_day=v_head),0),coalesce(max(duration),0)
      into v_current,v_best from lengths;
    update public.family_members set
      xp=xp+case when p_decision='approved' then v_sub.xp_reward else 0 end,
      tokens=tokens+case when p_decision='approved' then v_sub.token_reward else 0 end,
      streak=v_current,last_streak_date=v_head,streak_v2_best=greatest(streak_v2_best,v_best)
      where family_id=v_sub.family_id and user_id=v_sub.user_id
        and (p_decision='approved' or streak is distinct from v_current or last_streak_date is distinct from v_head);
  end if;
  insert into public.notifications(family_id,user_id,message) values(v_sub.family_id,v_sub.user_id,case when p_decision='approved' then v_chore.title||' godkändes av '||coalesce(v_admin_name,'en administratör')||'.' else v_chore.title||' nekades.'||case when trim(coalesce(p_reason,''))<>'' then ' Anledning: '||left(trim(p_reason),500) else '' end end);
end $$;
revoke all on function public.decide_quest_submission(uuid,text,text) from public,anon;
grant execute on function public.decide_quest_submission(uuid,text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
