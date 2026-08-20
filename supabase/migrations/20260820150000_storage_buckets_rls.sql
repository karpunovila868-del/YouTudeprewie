-- The storage buckets in this project were actually created as
-- 'user-photos' / 'referens' / 'generations' (not the 'photos' /
-- 'generations' names schema.sql assumed), and never got row-level
-- security policies on storage.objects — so every upload/read/delete
-- was being rejected. This adds per-user policies for the buckets
-- that actually exist, keyed off the first path segment being the
-- uploader's own auth.uid() (matches the `${userId}/...` paths the
-- app already writes).

drop policy if exists "Users can view own media" on storage.objects;
create policy "Users can view own media"
on storage.objects
for select
using (
  bucket_id in ('user-photos', 'referens', 'generations')
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

drop policy if exists "Users can upload own media" on storage.objects;
create policy "Users can upload own media"
on storage.objects
for insert
with check (
  bucket_id in ('user-photos', 'referens', 'generations')
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

drop policy if exists "Users can update own media" on storage.objects;
create policy "Users can update own media"
on storage.objects
for update
using (
  bucket_id in ('user-photos', 'referens', 'generations')
  and (storage.foldername(name))[1] = (select auth.uid()::text)
)
with check (
  bucket_id in ('user-photos', 'referens', 'generations')
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

drop policy if exists "Users can delete own media" on storage.objects;
create policy "Users can delete own media"
on storage.objects
for delete
using (
  bucket_id in ('user-photos', 'referens', 'generations')
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);
