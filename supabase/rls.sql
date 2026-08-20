alter table public.profiles enable row level security;
alter table public.albums enable row level security;
alter table public.photos enable row level security;
alter table public.generations enable row level security;
alter table public.favorites enable row level security;
alter table public.preview_references enable row level security;

drop policy if exists "Profiles are viewable by owner" on public.profiles;
drop policy if exists "Profiles can be inserted by owner" on public.profiles;
drop policy if exists "Profiles can be updated by owner" on public.profiles;
drop policy if exists "Albums are viewable by owner" on public.albums;
drop policy if exists "Albums can be created by owner" on public.albums;
drop policy if exists "Albums can be updated by owner" on public.albums;
drop policy if exists "Albums can be deleted by owner" on public.albums;
drop policy if exists "Photos are viewable by owner" on public.photos;
drop policy if exists "Photos can be created by owner" on public.photos;
drop policy if exists "Photos can be deleted by owner" on public.photos;
drop policy if exists "Generations are viewable by owner" on public.generations;
drop policy if exists "Generations can be created by owner" on public.generations;
drop policy if exists "Generations can be updated by owner" on public.generations;
drop policy if exists "Generations can be deleted by owner" on public.generations;
drop policy if exists "Favorites are viewable by owner" on public.favorites;
drop policy if exists "Favorites can be created by owner" on public.favorites;
drop policy if exists "Favorites can be deleted by owner" on public.favorites;
drop policy if exists "Reference previews are publicly viewable" on public.preview_references;
drop policy if exists "Users can view own media" on storage.objects;
drop policy if exists "Users can upload own media" on storage.objects;
drop policy if exists "Users can update own media" on storage.objects;
drop policy if exists "Users can delete own media" on storage.objects;

create policy "Profiles are viewable by owner"
on public.profiles
for select
using (auth.uid() = id);

create policy "Profiles can be inserted by owner"
on public.profiles
for insert
with check (auth.uid() = id);

create policy "Profiles can be updated by owner"
on public.profiles
for update
using (auth.uid() = id)
with check (auth.uid() = id);

create policy "Albums are viewable by owner"
on public.albums
for select
using (auth.uid() = user_id);

create policy "Albums can be created by owner"
on public.albums
for insert
with check (auth.uid() = user_id);

create policy "Albums can be updated by owner"
on public.albums
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Albums can be deleted by owner"
on public.albums
for delete
using (auth.uid() = user_id);

create policy "Photos are viewable by owner"
on public.photos
for select
using (auth.uid() = user_id);

create policy "Photos can be created by owner"
on public.photos
for insert
with check (auth.uid() = user_id);

create policy "Photos can be deleted by owner"
on public.photos
for delete
using (auth.uid() = user_id);

create policy "Generations are viewable by owner"
on public.generations
for select
using (auth.uid() = user_id);

create policy "Generations can be created by owner"
on public.generations
for insert
with check (auth.uid() = user_id);

create policy "Generations can be updated by owner"
on public.generations
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Generations can be deleted by owner"
on public.generations
for delete
using (auth.uid() = user_id);

create policy "Favorites are viewable by owner"
on public.favorites
for select
using (auth.uid() = user_id);

create policy "Favorites can be created by owner"
on public.favorites
for insert
with check (auth.uid() = user_id);

create policy "Favorites can be deleted by owner"
on public.favorites
for delete
using (auth.uid() = user_id);

create policy "Reference previews are publicly viewable"
on public.preview_references
for select
using (true);
