-- Run in the SQL editor after applying the migration. Everything is rolled back.
begin;

do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
begin
  perform set_config('workspace_test.owner_a', owner_a::text, true);
  perform set_config('workspace_test.owner_b', owner_b::text, true);
  insert into auth.users (id, aud, role) values
    (owner_a, 'authenticated', 'authenticated'),
    (owner_b, 'authenticated', 'authenticated');
  insert into public.workspace_days (user_id, day, content)
  values (owner_b, '1900-01-01', '{"focus":[{},{},{}],"bonus":[],"events":[],"blank":"B only","gratitude":""}');
end;
$$;

set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('workspace_test.owner_a'), 'role', 'authenticated')::text, true);

do $$
declare
  owner_a uuid := current_setting('workspace_test.owner_a')::uuid;
  owner_b uuid := current_setting('workspace_test.owner_b')::uuid;
  first_write uuid := gen_random_uuid();
  second_write uuid := gen_random_uuid();
  page jsonb := '{"focus":[{},{},{}],"bonus":[],"events":[],"blank":"A only","gratitude":""}';
  result jsonb;
begin
  if exists (select 1 from public.workspace_days where user_id = owner_b) then
    raise exception 'FAIL: A can read B';
  end if;
  result := public.save_workspace_day(owner_a, '1900-01-01', page, null, first_write);
  if result ->> 'revision' is distinct from first_write::text then raise exception 'FAIL: insert'; end if;
  result := public.save_workspace_day(owner_a, '1900-01-01', page, null, first_write);
  if result ->> 'revision' is distinct from first_write::text then raise exception 'FAIL: retry'; end if;
  result := public.save_workspace_day(owner_a, '1900-01-01', page, first_write, second_write);
  if result ->> 'revision' is distinct from second_write::text then raise exception 'FAIL: update'; end if;
  begin
    perform public.save_workspace_day(owner_a, '1900-01-01', page, first_write, gen_random_uuid());
    raise exception 'FAIL: stale write was accepted';
  exception when serialization_failure then null;
  end;
  begin
    perform public.save_workspace_day(owner_b, '1900-01-01', page, null, gen_random_uuid());
    raise exception 'FAIL: A can save as B';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.workspace_days (user_id, day, content) values (owner_b, '1900-01-02', page);
    raise exception 'FAIL: A can insert as B';
  exception when insufficient_privilege then null;
  end;
  update public.workspace_days set content = page where user_id = owner_b;
  if found then raise exception 'FAIL: A can update B'; end if;
  delete from public.workspace_days where user_id = owner_b;
  if found then raise exception 'FAIL: A can delete B'; end if;
end;
$$;

select set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('workspace_test.owner_b'), 'role', 'authenticated')::text, true);
do $$
begin
  if exists (select 1 from public.workspace_days where user_id = current_setting('workspace_test.owner_a')::uuid) then
    raise exception 'FAIL: B can read A';
  end if;
  if (select content ->> 'blank' from public.workspace_days where user_id = auth.uid()) is distinct from 'B only' then
    raise exception 'FAIL: B content was changed';
  end if;
end;
$$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
begin
  begin
    perform 1 from public.workspace_days;
    raise exception 'FAIL: anonymous table access';
  exception when insufficient_privilege then null;
  end;
end;
$$;

rollback;
select 'PASS: owner isolation, anonymous access, retry IDs and stale-write protection. Test data rolled back.' as result;
