-- 047: messages staff are still writing (owner, 2026-12-02).
--
-- What someone types in a package's message or its email is kept as they type, so it
-- is still there after they sign out, close the browser or change computer. A draft
-- belongs to the person who wrote it: nobody else can read or change it, and it is
-- never shown to whoever opens the package. Deleting the package deletes its drafts.
--
-- Additive and idempotent.

create table if not exists public.message_drafts (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- Where it was typed: message:<package>, email:<package>, or send:<agency or any>.
  key text not null check (key ~ '^(message|email|send):([0-9a-f-]{36}|any)$'),
  package_id uuid references public.packages(id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) <= 40000),
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
create index if not exists message_drafts_package_idx on public.message_drafts (package_id);

alter table public.message_drafts enable row level security;
revoke all on public.message_drafts from anon;
grant select, insert, update, delete on public.message_drafts to authenticated;

drop policy if exists "package managers keep their own drafts" on public.message_drafts;
create policy "package managers keep their own drafts" on public.message_drafts for all to authenticated
  using (user_id = (select auth.uid()) and public.has_permission('packages.manage'))
  with check (user_id = (select auth.uid()) and public.has_permission('packages.manage'));
