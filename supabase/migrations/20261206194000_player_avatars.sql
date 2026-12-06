alter table public.family_members
  add column if not exists avatar_key text not null default 'explorer'
  check (avatar_key in ('explorer','knight','scout','captain','ninja','rider','fox','owl','cat','panda','frog','wolf','dragon','ghost','wizard','fairy','golem','slime','astronaut','robot','alien','drone','cyber','comet'));

create or replace function public.set_my_player_avatar(p_family_id uuid, p_avatar_key text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_avatar_key text;
begin
  if v_user_id is null or p_avatar_key is null
    or p_avatar_key not in ('explorer','knight','scout','captain','ninja','rider','fox','owl','cat','panda','frog','wolf','dragon','ghost','wizard','fairy','golem','slime','astronaut','robot','alien','drone','cyber','comet') then
    raise exception 'Välj en giltig avatar.';
  end if;
  update public.family_members
    set avatar_key = p_avatar_key
    where family_id = p_family_id and user_id = v_user_id and is_active
    returning avatar_key into v_avatar_key;
  if not found then
    raise exception 'Bara aktiva familjemedlemmar kan ändra sin avatar.';
  end if;
  return v_avatar_key;
end;
$$;

revoke all on function public.set_my_player_avatar(uuid,text) from public, anon, authenticated;
grant execute on function public.set_my_player_avatar(uuid,text) to authenticated;
