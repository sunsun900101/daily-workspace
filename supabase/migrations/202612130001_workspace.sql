-- Private daily pages. Authentication is managed by Supabase Auth.
create table public.workspace_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  content jsonb not null,
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now(),
  primary key (user_id, day),
  constraint workspace_content_object check (
    jsonb_typeof(content) = 'object'
    and jsonb_typeof(content -> 'focus') = 'array'
    and jsonb_array_length(content -> 'focus') = 3
    and jsonb_typeof(content -> 'bonus') = 'array'
    and jsonb_array_length(content -> 'bonus') <= 50
    and jsonb_typeof(content -> 'events') = 'array'
    and jsonb_typeof(content -> 'blank') = 'string'
    and jsonb_typeof(content -> 'gratitude') = 'string'
    and length(content ->> 'blank') <= 4000
    and length(content ->> 'gratitude') <= 4000
    and octet_length(content::text) <= 131072
    and content ?& array['focus', 'bonus', 'events', 'blank', 'gratitude']
  )
);

alter table public.workspace_days enable row level security;
revoke all on public.workspace_days from anon;
grant select, insert, update, delete on public.workspace_days to authenticated;

create policy "Read own pages" on public.workspace_days
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Create own pages" on public.workspace_days
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own pages" on public.workspace_days
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Delete own pages" on public.workspace_days
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Compare-and-swap prevents a stale tab from overwriting another device's changes.
-- A stable write ID makes a retry safe when a response was lost after the commit.
create function public.save_workspace_day(
  p_owner uuid, p_day date, p_content jsonb, p_expected uuid, p_revision uuid
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_page public.workspace_days;
begin
  if auth.uid() is null or auth.uid() <> p_owner then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_revision is null then
    raise exception 'A write ID is required' using errcode = '22023';
  end if;
  if p_expected is null then
    insert into public.workspace_days (user_id, day, content, revision)
    values (p_owner, p_day, p_content, p_revision)
    on conflict (user_id, day) do nothing
    returning * into current_page;
    if found then return to_jsonb(current_page); end if;
  end if;
  select * into current_page from public.workspace_days
    where user_id = p_owner and day = p_day for update;
  if found and current_page.revision = p_revision then
    return to_jsonb(current_page);
  end if;
  if not found or p_expected is null or current_page.revision <> p_expected then
    raise exception 'This day changed on another device' using errcode = '40001';
  end if;
  update public.workspace_days set content = p_content, revision = p_revision, updated_at = now()
    where user_id = p_owner and day = p_day
    returning * into current_page;
  return to_jsonb(current_page);
end;
$$;

revoke all on function public.save_workspace_day(uuid, date, jsonb, uuid, uuid) from public, anon;
grant execute on function public.save_workspace_day(uuid, date, jsonb, uuid, uuid) to authenticated;
