-- Oddment: core schema
create schema if not exists private;
revoke all on schema private from public;

-- Nothing in public is reachable through the API unless it is granted explicitly.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Tables ---------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 60),
  bio text not null default '' check (char_length(bio) <= 300),
  website text check (website is null or (website ~* '^https?://[^\s]+$' and char_length(website) <= 300)),
  avatar_path text check (avatar_path is null or split_part(avatar_path, '/', 1) = id::text),
  follower_count integer not null default 0,
  following_count integer not null default 0,
  created_at timestamptz not null default now()
);

create function private.tags_text(tags text[]) returns text
language sql immutable parallel safe set search_path = ''
as $$ select pg_catalog.array_to_string(tags, ' ') $$;

create function private.tags_ok(tags text[]) returns boolean
language sql immutable parallel safe set search_path = ''
as $$
  select pg_catalog.cardinality(tags) <= 10
     and not exists (select 1 from pg_catalog.unnest(tags) t where t is null or t !~ '^[^\s,#][^,#]{0,29}$' or t <> pg_catalog.lower(t))
$$;

create table public.pins (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  description text not null default '' check (char_length(description) <= 800),
  link_url text check (link_url is null or (link_url ~* '^https?://[^\s]+$' and char_length(link_url) <= 2000)),
  media_type text not null check (media_type in ('image', 'video')),
  media_path text not null unique check (split_part(media_path, '/', 1) = author_id::text),
  poster_path text check (poster_path is null or split_part(poster_path, '/', 1) = author_id::text),
  width integer not null check (width between 1 and 20000),
  height integer not null check (height between 1 and 20000),
  color text not null default '#dfe5e1' check (color ~ '^#[0-9a-f]{6}$'),
  tags text[] not null default '{}' check (private.tags_ok(tags)),
  save_count integer not null default 0,
  like_count integer not null default 0,
  comment_count integer not null default 0,
  created_at timestamptz not null default now(),
  search tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, title), 'A') ||
    setweight(to_tsvector('english'::regconfig, private.tags_text(tags)), 'B') ||
    setweight(to_tsvector('english'::regconfig, description), 'C')
  ) stored
);

create table public.boards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  description text not null default '' check (char_length(description) <= 300),
  is_secret boolean not null default false,
  pin_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index boards_owner_name_key on public.boards (owner_id, lower(btrim(name)));

create table public.board_pins (
  board_id uuid not null references public.boards (id) on delete cascade,
  pin_id uuid not null references public.pins (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (board_id, pin_id)
);

create table public.likes (
  pin_id uuid not null references public.pins (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (pin_id, user_id)
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  pin_id uuid not null references public.pins (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);

create table public.follows (
  follower_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('like', 'save', 'comment', 'follow')),
  pin_id uuid references public.pins (id) on delete cascade,
  comment_id uuid references public.comments (id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  -- one row per like/save/follow, one per comment, however often it is toggled
  unique nulls not distinct (recipient_id, actor_id, type, pin_id, comment_id)
);

-- Indexes --------------------------------------------------------------------

create index pins_created_idx on public.pins (created_at desc, id desc);
create index pins_author_idx on public.pins (author_id, created_at desc);
create index pins_tags_idx on public.pins using gin (tags);
create index pins_search_idx on public.pins using gin (search);
create index boards_owner_idx on public.boards (owner_id, updated_at desc);
create index board_pins_pin_idx on public.board_pins (pin_id);
create index board_pins_board_idx on public.board_pins (board_id, created_at desc);
create index likes_user_idx on public.likes (user_id);
create index comments_pin_idx on public.comments (pin_id, created_at);
create index comments_author_idx on public.comments (author_id);
create index follows_followee_idx on public.follows (followee_id);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);
create index notifications_actor_idx on public.notifications (actor_id);
create index notifications_pin_idx on public.notifications (pin_id);
create index notifications_comment_idx on public.notifications (comment_id);

-- Triggers: profiles on sign-up, counters, notifications ----------------------

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  wanted text := lower(coalesce(new.raw_user_meta_data ->> 'username', ''));
  shown text := left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 60);
  base text;
  candidate text;
begin
  base := left(regexp_replace(wanted, '[^a-z0-9_]', '', 'g'), 24);
  if char_length(base) < 3 then base := 'member'; end if;
  candidate := base;
  if base = 'member' or exists (select 1 from public.profiles p where p.username = candidate) then
    candidate := left(base, 15) || '_' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;
  insert into public.profiles (id, username, display_name)
  values (new.id, candidate, coalesce(nullif(shown, ''), candidate));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function private.handle_new_user();

create function private.on_like() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.pins set like_count = like_count + 1 where id = new.pin_id;
    insert into public.notifications (recipient_id, actor_id, type, pin_id)
      select p.author_id, new.user_id, 'like', p.id from public.pins p
      where p.id = new.pin_id and p.author_id <> new.user_id
      on conflict do nothing;
  else
    update public.pins set like_count = like_count - 1 where id = old.pin_id;
  end if;
  return null;
end $$;
create trigger likes_changed after insert or delete on public.likes
for each row execute function private.on_like();

create function private.on_save() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.pins set save_count = save_count + 1 where id = new.pin_id;
    update public.boards set pin_count = pin_count + 1, updated_at = now() where id = new.board_id;
    -- saves to secret boards stay secret, so they never notify
    insert into public.notifications (recipient_id, actor_id, type, pin_id)
      select p.author_id, b.owner_id, 'save', p.id
      from public.pins p join public.boards b on b.id = new.board_id
      where p.id = new.pin_id and p.author_id <> b.owner_id and not b.is_secret
      on conflict do nothing;
  else
    update public.pins set save_count = save_count - 1 where id = old.pin_id;
    update public.boards set pin_count = pin_count - 1 where id = old.board_id;
  end if;
  return null;
end $$;
create trigger board_pins_changed after insert or delete on public.board_pins
for each row execute function private.on_save();

create function private.on_comment() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.pins set comment_count = comment_count + 1 where id = new.pin_id;
    insert into public.notifications (recipient_id, actor_id, type, pin_id, comment_id)
      select p.author_id, new.author_id, 'comment', p.id, new.id from public.pins p
      where p.id = new.pin_id and p.author_id <> new.author_id
      on conflict do nothing;
  else
    update public.pins set comment_count = comment_count - 1 where id = old.pin_id;
  end if;
  return null;
end $$;
create trigger comments_changed after insert or delete on public.comments
for each row execute function private.on_comment();

create function private.on_follow() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.profiles set following_count = following_count + 1 where id = new.follower_id;
    update public.profiles set follower_count = follower_count + 1 where id = new.followee_id;
    insert into public.notifications (recipient_id, actor_id, type)
      values (new.followee_id, new.follower_id, 'follow') on conflict do nothing;
  else
    update public.profiles set following_count = following_count - 1 where id = old.follower_id;
    update public.profiles set follower_count = follower_count - 1 where id = old.followee_id;
  end if;
  return null;
end $$;
create trigger follows_changed after insert or delete on public.follows
for each row execute function private.on_follow();

revoke execute on all functions in schema private from public;
-- check constraints and the generated column run as the writing user
grant usage on schema private to authenticated;
grant execute on function private.tags_text(text[]), private.tags_ok(text[]) to authenticated;
