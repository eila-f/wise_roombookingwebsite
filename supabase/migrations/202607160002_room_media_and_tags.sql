create table if not exists public.room_photos (
  id uuid primary key default gen_random_uuid(),
  room_code text not null,
  kind text not null check (kind in ('external', 'upload')),
  url text not null,
  storage_path text,
  alt_text text not null,
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.room_tags (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  color text not null default '#7043AE',
  created_at timestamptz not null default now()
);

alter table public.room_tags
  add column if not exists color text not null default '#7043AE';

create table if not exists public.room_tag_assignments (
  room_code text not null,
  tag_id uuid not null references public.room_tags(id) on delete cascade,
  primary key (room_code, tag_id)
);

create index if not exists room_photos_room_code_sort_order_idx
  on public.room_photos (room_code, sort_order, created_at);

create index if not exists room_tag_assignments_tag_id_idx
  on public.room_tag_assignments (tag_id);

alter table public.room_photos enable row level security;
alter table public.room_tags enable row level security;
alter table public.room_tag_assignments enable row level security;

insert into public.room_tags (name, color)
values
  ('Meeting', '#7043AE'),
  ('Workshop', '#2D7D73'),
  ('Presentation', '#3567A8'),
  ('Panel / conference', '#A63B72'),
  ('Networking / social', '#C46628'),
  ('Food / catering', '#7A6B20'),
  ('Performance / creative', '#8A4FB0')
on conflict (name) do nothing;

insert into storage.buckets (id, name, public)
values ('room-photos', 'room-photos', true)
on conflict (id) do update set public = excluded.public;
