-- Let admins distribute this week's chores by number of occurrences or weekdays.
create or replace function public.add_current_weekly_chores(
  p_plan_id uuid,
  p_title text,
  p_description text,
  p_xp integer,
  p_tokens integer,
  p_difficulty text,
  p_mode text,
  p_assignees uuid[],
  p_frequency integer,
  p_schedule jsonb
)
returns uuid[]
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_plan public.weekly_plans%rowtype;
  v_item jsonb;
  v_day integer;
  v_day_name text;
  v_member uuid;
  v_chore uuid;
  v_date date;
  v_index integer := 0;
  v_total integer;
  v_title text;
  v_ids uuid[] := '{}';
begin
  if auth.uid() is null then raise exception 'Logga in för att fortsätta.'; end if;

  select * into v_plan
  from public.weekly_plans
  where id = p_plan_id
  for update;
  if not found or not public.app_is_family_admin(v_plan.family_id) then
    raise exception 'Veckoplanen hittades inte eller så saknas administratörsbehörighet.';
  end if;
  if v_plan.week_start <> date_trunc('week', now() at time zone 'Europe/Stockholm')::date then
    raise exception 'Den här funktionen gäller bara veckans aktuella plan.';
  end if;
  if v_plan.status <> 'open' then raise exception 'Veckans plan är stängd.'; end if;
  if length(trim(coalesce(p_title, ''))) not between 1 and 85 then
    raise exception 'Ange ett sysslenamn med 1 till 85 tecken.';
  end if;
  if length(coalesce(p_description, '')) > 300 then raise exception 'Beskrivningen får vara högst 300 tecken.'; end if;
  if p_difficulty not in ('Lätt', 'Mellan', 'Svår') then raise exception 'Ogiltig svårighetsgrad.'; end if;
  if p_xp is null or p_xp not between 0 and 500 or p_tokens is null or p_tokens not between 0 and 100 then
    raise exception 'Ogiltig XP- eller myntbelöning.';
  end if;
  if p_mode is null or p_mode not in ('count', 'days') then raise exception 'Välj hur sysslan ska fördelas.'; end if;

  if p_mode = 'count' then
    if p_frequency is null or p_frequency not between 1 and 7 then
      raise exception 'Välj mellan 1 och 7 tillfällen i veckan.';
    end if;
    if coalesce(cardinality(p_assignees), 0) < 1 then raise exception 'Välj minst en gemensam ansvarig person.'; end if;
    if cardinality(p_assignees) <> (
      select count(distinct selected.user_id)::integer
      from unnest(p_assignees) as selected(user_id)
    ) then raise exception 'Samma familjemedlem kan inte väljas flera gånger.'; end if;

    for v_member in select unnest(p_assignees) loop
      if not exists(
        select 1 from public.family_members
        where family_id = v_plan.family_id and user_id = v_member and is_active
      ) then raise exception 'Alla ansvariga måste vara aktiva familjemedlemmar.'; end if;
    end loop;

    v_total := p_frequency;
    for v_index in 1..v_total loop
      v_title := case when v_total = 1 then trim(p_title)
        else trim(p_title) || ' · tillfälle ' || v_index || '/' || v_total end;
      insert into public.chores(
        family_id, plan_id, kind, title, description, difficulty,
        xp_reward, token_reward, created_by
      ) values (
        v_plan.family_id, v_plan.id, 'weekly', v_title,
        coalesce(trim(p_description), ''), p_difficulty, p_xp, p_tokens, auth.uid()
      ) returning id into v_chore;

      insert into public.chore_assignments(family_id, chore_id, user_id, assigned_by)
      select v_plan.family_id, v_chore, selected.user_id, auth.uid()
      from (select distinct unnest(p_assignees) as user_id) selected;
      v_ids := array_append(v_ids, v_chore);
    end loop;
  else
    if jsonb_typeof(p_schedule) is distinct from 'array' then
      raise exception 'Välj minst en veckodag och ansvarig person.';
    end if;
    if jsonb_array_length(p_schedule) not between 1 and 7 then
      raise exception 'Välj minst en veckodag och ansvarig person.';
    end if;
    if exists(
      select 1 from jsonb_array_elements(p_schedule) as item(value)
      group by item.value->>'day' having count(*) > 1
    ) then raise exception 'Varje veckodag kan bara väljas en gång.'; end if;

    for v_item in select value from jsonb_array_elements(p_schedule) loop
      begin
        v_day := (v_item->>'day')::integer;
        v_member := (v_item->>'user_id')::uuid;
      exception when others then raise exception 'Ogiltig dag eller familjemedlem i schemat.';
      end;
      if v_day not between 1 and 7 then raise exception 'Välj en giltig veckodag.'; end if;
      if not exists(
        select 1 from public.family_members
        where family_id = v_plan.family_id and user_id = v_member and is_active
      ) then raise exception 'Varje ansvarig måste vara en aktiv familjemedlem.'; end if;

      v_day_name := case v_day
        when 1 then 'måndag' when 2 then 'tisdag' when 3 then 'onsdag'
        when 4 then 'torsdag' when 5 then 'fredag' when 6 then 'lördag'
        else 'söndag' end;
      v_date := v_plan.week_start + v_day - 1;
      insert into public.chores(
        family_id, plan_id, kind, title, description, difficulty,
        xp_reward, token_reward, created_by
      ) values (
        v_plan.family_id, v_plan.id, 'weekly', trim(p_title) || ' · ' || v_day_name,
        coalesce(trim(p_description), ''), p_difficulty, p_xp, p_tokens, auth.uid()
      ) returning id into v_chore;

      insert into public.chore_assignments(
        family_id, chore_id, user_id, assigned_by, scheduled_for
      ) values (v_plan.family_id, v_chore, v_member, auth.uid(), v_date);
      v_ids := array_append(v_ids, v_chore);
    end loop;
  end if;

  return v_ids;
end;
$$;

revoke all on function public.add_current_weekly_chores(uuid, text, text, integer, integer, text, text, uuid[], integer, jsonb) from public, anon;
grant execute on function public.add_current_weekly_chores(uuid, text, text, integer, integer, text, text, uuid[], integer, jsonb) to authenticated;
notify pgrst, 'reload schema';
