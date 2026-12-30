-- 049: a picture of their own for each board a talent is on (owner, 2026-12-31).
--
-- A talent on Women and on Fitness can show a different photo on each board. The
-- choice sits on the board assignment; without one, or while the chosen photo is not
-- on the website, that board shows the talent's profile picture as before.
--
-- Additive and idempotent. No data is changed, so every board looks the same until
-- staff choose a photo.

alter table public.talent_board_assignments
  add column if not exists photo_id uuid references public.talent_photos(id) on delete set null;
create index if not exists talent_board_assignments_photo_idx
  on public.talent_board_assignments (photo_id) where photo_id is not null;

-- Whoever writes the row: only media managers choose photos, and only the talent's own.
create or replace function public.check_board_photo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.photo_id is not distinct from old.photo_id and new.talent_id = old.talent_id then
    return new;
  end if;
  if tg_op = 'INSERT' and new.photo_id is null then
    return new;
  end if;
  if auth.uid() is not null and not public.has_permission('media.manage') then
    raise exception 'Not allowed to choose photos' using errcode = '42501';
  end if;
  if new.photo_id is not null and not exists (
    select 1 from public.talent_photos p where p.id = new.photo_id and p.talent_id = new.talent_id
  ) then
    raise exception 'The photo belongs to another talent' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_board_photo() from public, anon, authenticated;

drop trigger if exists check_board_photo on public.talent_board_assignments;
create trigger check_board_photo before insert or update on public.talent_board_assignments
  for each row execute procedure public.check_board_photo();

-- Media managers may not be allowed to assign boards (creative), so this changes the
-- photo and nothing else. Returns false if the talent is not on that board.
create or replace function public.set_board_photo(target_talent uuid, target_board uuid, photo uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.has_permission('media.manage') then
    raise exception 'Not allowed to choose photos' using errcode = '42501';
  end if;
  update public.talent_board_assignments
  set photo_id = photo
  where talent_id = target_talent and board_id = target_board;
  return found;
end;
$$;
revoke execute on function public.set_board_photo(uuid, uuid, uuid) from public, anon;
grant execute on function public.set_board_photo(uuid, uuid, uuid) to authenticated;

grant select (photo_id) on public.talent_board_assignments to anon;

-- The same view as 045, with each board's own photo (image_path, image_alt) in boards.
create or replace view public.public_talents_view with (security_invoker = true) as
select
  t.id,
  t.slug,
  t.display_name,
  -- Location is not shown on the website (045). The column stays, always empty, so
  -- the view keeps its shape.
  null::text as location,
  t.gender,
  public.talent_public_age(t.id) as age,
  t.featured,
  t.show_in_search,
  t.public_bio,
  t.show_measurements,
  t.show_portfolio,
  t.show_videos,
  img.public_storage_path as primary_image_path,
  img.alt_text as primary_image_alt,
  case when t.show_measurements then m.height_cm end as height_cm,
  case when t.show_measurements then m.bust_chest_cm end as bust_cm,
  case when t.show_measurements then m.waist_cm end as waist_cm,
  case when t.show_measurements then m.hips_cm end as hips_cm,
  case when t.show_measurements then m.shoe_size_us::text end as shoe_size,
  case when t.show_measurements then m.suit_size end as suit_size,
  case when t.show_measurements then m.inseam_cm end as inseam_cm,
  case when t.show_measurements then m.eye_color end as eye_color,
  case when t.show_measurements then m.hair_color end as hair_color,
  coalesce(bb.boards, '[]'::jsonb) as boards,
  coalesce(bb.paths, '{}'::text[]) as board_paths,
  t.updated_at
from public.talent t
left join lateral (
  select p.public_storage_path, p.alt_text from public.talent_photos p
  where p.talent_id = t.id and p."public" and p.public_storage_path is not null and p.archived_at is null
  order by p.featured desc, p.display_order asc, p.created_at asc
  limit 1
) img on true
left join lateral (
  select tm.height_cm, tm.bust_chest_cm, tm.waist_cm, tm.hips_cm, tm.shoe_size_us, tm.suit_size, tm.inseam_cm, tm.eye_color, tm.hair_color
  from public.talent_measurements tm
  where tm.talent_id = t.id
  order by tm.is_official desc, tm.measured_on desc, tm.created_at desc
  limit 1
) m on true
left join lateral (
  select jsonb_agg(jsonb_build_object('id', pb.id, 'name', pb.name, 'slug', pb.slug, 'path', pb.path, 'sort_order', tba.sort_order,
                                      'image_path', bp.public_storage_path, 'image_alt', bp.alt_text)
                   order by pb.depth, pb.sort_order, pb.name) as boards,
         array_agg(pb.path order by pb.path) as paths
  from public.talent_board_assignments tba
  join public.public_boards_view pb on pb.id = tba.board_id
  -- Staff can read every photo, so the website's conditions are repeated here.
  left join public.talent_photos bp on bp.id = tba.photo_id and bp.talent_id = t.id
    and bp."public" and bp.public_storage_path is not null and bp.archived_at is null
  where tba.talent_id = t.id
) bb on true
where t.publication_status = 'published'
  and t.show_on_website
  and t.archived_at is null
  -- No photo on the website, no place on the website.
  and img.public_storage_path is not null;

revoke all on public.public_talents_view from anon, authenticated;
grant select on public.public_talents_view to anon, authenticated;
