-- Extends generations to store the full-screen editor project data: chosen
-- reference, selected source photos, text overlay, extra wishes, and the
-- (up to 3) resulting preview variants.
alter table public.generations
  add column if not exists reference_image_url text,
  add column if not exists reference_source text,
  add column if not exists text_overlay text,
  add column if not exists extra_notes text,
  add column if not exists source_photo_ids uuid[] not null default '{}',
  add column if not exists result_image_urls text[] not null default '{}';
