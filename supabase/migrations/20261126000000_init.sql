-- Think Tank: Datenbank-Grundaufbau
-- Jede Zeile gehört genau einem Benutzer (user_id). Row Level Security sorgt dafür,
-- dass man nur die eigenen Daten sieht – auch wenn jemand die öffentliche App-Adresse kennt.

create extension if not exists pgcrypto;

-- Sammlungen (wie bei Albo): von der KI angelegt oder von Hand
create table public.collections (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null,
  emoji       text,
  description text,
  created_at  timestamptz not null default now(),
  unique (user_id, name)
);

-- Einträge: Links, Instagram-Posts, Screenshots/Bilder, Notizen
create table public.items (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind           text not null default 'note' check (kind in ('link', 'instagram', 'image', 'note')),
  source_url     text,
  raw_text       text,            -- was ich selbst eingegeben/geteilt habe
  image_path     text,            -- Screenshot/Bild im Speicher (Bucket "uploads")
  thumb_path     text,            -- Vorschaubild einer Webseite / eines Posts
  site_name      text,

  status         text not null default 'pending' check (status in ('pending', 'processing', 'done', 'error')),
  error          text,

  -- von der KI aufbereitet
  title          text,
  summary        text,
  key_points     text[] not null default '{}',
  tags           text[] not null default '{}',
  category       text,
  extracted_text text,
  collection_id  uuid references public.collections (id) on delete set null,
  place_name     text,
  address        text,
  lat            double precision,
  lng            double precision,

  favorite       boolean not null default false,
  archived       boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  processed_at   timestamptz
);

create index items_user_created_idx on public.items (user_id, created_at desc);
create index items_collection_idx on public.items (collection_id);

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger items_touch before update on public.items
for each row execute function public.touch_updated_at();

-- Zugriffsschutz
alter table public.items enable row level security;
alter table public.collections enable row level security;

create policy "eigene Einträge" on public.items
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "eigene Sammlungen" on public.collections
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Live-Aktualisierung zwischen Mac und iPhone
alter publication supabase_realtime add table public.items, public.collections;

-- Dateispeicher (privat). Dateien liegen unter <user_id>/...
insert into storage.buckets (id, name, public, file_size_limit)
values ('uploads', 'uploads', false, 15728640)
on conflict (id) do nothing;

create policy "eigene Dateien lesen" on storage.objects
  for select to authenticated
  using (bucket_id = 'uploads' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "eigene Dateien hochladen" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'uploads' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "eigene Dateien ändern" on storage.objects
  for update to authenticated
  using (bucket_id = 'uploads' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "eigene Dateien löschen" on storage.objects
  for delete to authenticated
  using (bucket_id = 'uploads' and (storage.foldername(name))[1] = auth.uid()::text);
