alter table public.booking_requests
  add column if not exists primary_room_code text;

alter table public.booking_request_alternatives
  add column if not exists room_code text;

do $$
begin
  if to_regclass('public.rooms') is not null
    and exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'booking_requests'
        and column_name = 'primary_room_id'
    )
  then
    update public.booking_requests as request
    set primary_room_code = room.code
    from public.rooms as room
    where request.primary_room_id = room.id
      and request.primary_room_code is null;
  end if;

  if to_regclass('public.rooms') is not null
    and exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'booking_request_alternatives'
        and column_name = 'room_id'
    )
  then
    update public.booking_request_alternatives as alternative
    set room_code = room.code
    from public.rooms as room
    where alternative.room_id = room.id
      and alternative.room_code is null;
  end if;
end $$;

alter table public.booking_requests
  drop constraint if exists primary_choice_required;

alter table public.booking_requests
  add constraint primary_choice_required
  check (primary_room_code is not null or primary_custom_room is not null);

alter table public.booking_request_alternatives
  drop constraint if exists alternative_choice_required;

alter table public.booking_request_alternatives
  add constraint alternative_choice_required
  check (room_code is not null or custom_room is not null);

alter table public.booking_requests
  drop column if exists primary_room_id;

alter table public.booking_request_alternatives
  drop column if exists room_id;

do $$
begin
  if to_regclass('public.room_photos') is not null
    and to_regclass('public.rooms') is not null
  then
    execute 'alter table public.room_photos add column if not exists room_code text';
    execute '
      update public.room_photos as photo
      set room_code = room.code
      from public.rooms as room
      where photo.room_id = room.id
        and photo.room_code is null
    ';
    execute 'alter table public.room_photos drop constraint if exists room_photos_room_id_fkey';
    execute 'alter table public.room_photos alter column kind type text using kind::text';
    execute 'delete from public.room_photos where room_code is null';
    execute 'alter table public.room_photos alter column room_code set not null';
    execute 'alter table public.room_photos drop column if exists room_id';
  end if;

  if to_regclass('public.room_tag_assignments') is not null
    and to_regclass('public.rooms') is not null
  then
    execute 'alter table public.room_tag_assignments add column if not exists room_code text';
    execute '
      update public.room_tag_assignments as assignment
      set room_code = room.code
      from public.rooms as room
      where assignment.room_id = room.id
        and assignment.room_code is null
    ';
    execute 'alter table public.room_tag_assignments drop constraint if exists room_tag_assignments_pkey';
    execute 'alter table public.room_tag_assignments drop constraint if exists room_tag_assignments_room_id_fkey';
    execute 'delete from public.room_tag_assignments where room_code is null';
    execute 'alter table public.room_tag_assignments alter column room_code set not null';
    execute 'alter table public.room_tag_assignments drop column if exists room_id';
    execute 'alter table public.room_tag_assignments add primary key (room_code, tag_id)';
  end if;
end $$;

drop table if exists public.rooms;

drop type if exists public.photo_kind;
drop type if exists public.booking_source;
