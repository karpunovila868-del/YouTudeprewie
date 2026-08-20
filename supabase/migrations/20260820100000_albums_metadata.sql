-- Adds description + updated_at to albums so users can attach an album
-- description that later feeds into the preview generation prompt.
alter table public.albums
  add column if not exists description text,
  add column if not exists updated_at timestamptz not null default now();
