-- 048: Staff access only for @42modelmanagement.com accounts (owner, 2026-12-30).
--
-- * current_agency_role() is what every staff permission goes through
--   (has_permission, has_role, is_active_agency_member, current_permissions and
--   all RLS policies). It now answers only when the signed-in Auth account itself
--   has a confirmed @42modelmanagement.com email. The address is read from
--   auth.users, not from agency_members or the token, so changing an account's
--   email away from the domain ends its access at once.
-- * agency_members refuses any other address for a staff role, whoever writes it.
--   A suspended row may keep its old address, so history is not lost.
-- * Talent logins (role 'talent') use their own email and /portal; they hold no
--   staff permissions and are not affected.
--
-- Aborts, changing nothing, unless an active owner on the domain can already
-- sign in. Move the owner first: docs/operations.md, "Owner on the agency domain".

create or replace function public.is_staff_email(p_email text)
returns boolean language sql immutable set search_path = public as $$
  -- The whole address: one @, and exactly this domain (no subdomain or suffix).
  select coalesce(lower(p_email) ~ '^[^@[:space:]]+@42modelmanagement[.]com$', false);
$$;
revoke execute on function public.is_staff_email(text) from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from public.agency_members am join auth.users u on u.id = am.user_id
    where am.role = 'owner' and am.status = 'active'
      and u.email_confirmed_at is not null and public.is_staff_email(u.email)
  ) then
    raise exception '048_staff_email_domain: no active owner with a confirmed @42modelmanagement.com account; aborting to avoid lockout';
  end if;
end;
$$;

create or replace function public.current_agency_role()
returns text language sql stable security definer set search_path = public as $$
  select am.role
  from public.agency_members am
  join auth.users u on u.id = am.user_id
  where am.user_id = auth.uid()
    and am.status = 'active'
    and (am.role = 'talent' or (u.email_confirmed_at is not null and public.is_staff_email(u.email)))
  limit 1;
$$;
revoke execute on function public.current_agency_role() from public, anon;
grant execute on function public.current_agency_role() to authenticated;

create or replace function public.agency_members_check_email()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role <> 'talent' and new.status <> 'suspended' and not public.is_staff_email(new.email) then
    raise exception 'Staff accounts must use a @42modelmanagement.com email' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.agency_members_check_email() from public, anon, authenticated;

drop trigger if exists agency_members_check_email on public.agency_members;
create trigger agency_members_check_email before insert or update on public.agency_members
  for each row execute function public.agency_members_check_email();

-- Any staff row still on another address is suspended, not deleted.
update public.agency_members set status = 'suspended', updated_at = now()
where role <> 'talent' and status <> 'suspended' and not public.is_staff_email(email);
