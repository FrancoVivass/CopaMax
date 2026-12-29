-- Habilita las operaciones de copas para usuarios que figuran en public.admins.
-- Ejecutar en Supabase SQL Editor.

alter table public.postseason_cups enable row level security;
alter table public.postseason_cup_entries enable row level security;
alter table public.postseason_cup_matches enable row level security;

drop policy if exists "public can read postseason cups" on public.postseason_cups;
create policy "public can read postseason cups"
  on public.postseason_cups for select to anon, authenticated using (true);
drop policy if exists "admins manage postseason cups" on public.postseason_cups;
create policy "admins manage postseason cups"
  on public.postseason_cups for all to authenticated
  using (public.is_copamax_admin())
  with check (public.is_copamax_admin());

drop policy if exists "public can read postseason cup entries" on public.postseason_cup_entries;
create policy "public can read postseason cup entries"
  on public.postseason_cup_entries for select to anon, authenticated using (true);
drop policy if exists "admins manage postseason cup entries" on public.postseason_cup_entries;
create policy "admins manage postseason cup entries"
  on public.postseason_cup_entries for all to authenticated
  using (public.is_copamax_admin())
  with check (public.is_copamax_admin());

drop policy if exists "public can read postseason cup matches" on public.postseason_cup_matches;
create policy "public can read postseason cup matches"
  on public.postseason_cup_matches for select to anon, authenticated using (true);
drop policy if exists "admins manage postseason cup matches" on public.postseason_cup_matches;
create policy "admins manage postseason cup matches"
  on public.postseason_cup_matches for all to authenticated
  using (public.is_copamax_admin())
  with check (public.is_copamax_admin());

grant select on public.postseason_cups, public.postseason_cup_entries, public.postseason_cup_matches to anon, authenticated;
grant insert, update, delete on public.postseason_cups, public.postseason_cup_entries, public.postseason_cup_matches to authenticated;
notify pgrst, 'reload schema';
