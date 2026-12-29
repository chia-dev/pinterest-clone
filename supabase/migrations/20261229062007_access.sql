-- Oddment: row level security, API grants and storage
alter table public.profiles enable row level security;
alter table public.pins enable row level security;
alter table public.boards enable row level security;
alter table public.board_pins enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;
alter table public.follows enable row level security;
alter table public.notifications enable row level security;

revoke all on all tables in schema public from anon, authenticated;

-- Column grants keep counters and ownership out of clients' hands.
grant select on public.profiles, public.pins, public.boards, public.board_pins, public.comments, public.follows to anon, authenticated;
grant select on public.likes, public.notifications to authenticated;
grant update (username, display_name, bio, website, avatar_path) on public.profiles to authenticated;
grant insert (title, description, link_url, media_type, media_path, poster_path, width, height, color, tags) on public.pins to authenticated;
grant update (title, description, link_url, tags) on public.pins to authenticated;
grant insert (name, description, is_secret) on public.boards to authenticated;
grant update (name, description, is_secret) on public.boards to authenticated;
grant insert (board_id, pin_id) on public.board_pins to authenticated;
grant insert (pin_id) on public.likes to authenticated;
grant insert (pin_id, body) on public.comments to authenticated;
grant insert (followee_id) on public.follows to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant delete on public.pins, public.boards, public.board_pins, public.likes, public.comments, public.follows, public.notifications to authenticated;

create policy "Profiles are public" on public.profiles for select using (true);
create policy "People edit their own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "Pins are public" on public.pins for select using (true);
create policy "People add their own pins" on public.pins for insert to authenticated
  with check (author_id = (select auth.uid()));
create policy "People edit their own pins" on public.pins for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "People delete their own pins" on public.pins for delete to authenticated
  using (author_id = (select auth.uid()));

create policy "Secret boards are visible to their owner only" on public.boards for select
  using (not is_secret or owner_id = (select auth.uid()));
create policy "People add their own boards" on public.boards for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "People edit their own boards" on public.boards for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "People delete their own boards" on public.boards for delete to authenticated
  using (owner_id = (select auth.uid()));

-- The subquery is itself filtered by the boards policy above.
create policy "Board contents follow board visibility" on public.board_pins for select
  using (exists (select 1 from public.boards b where b.id = board_id));
create policy "Owners save to their boards" on public.board_pins for insert to authenticated
  with check (exists (select 1 from public.boards b where b.id = board_id and b.owner_id = (select auth.uid())));
create policy "Owners remove from their boards" on public.board_pins for delete to authenticated
  using (exists (select 1 from public.boards b where b.id = board_id and b.owner_id = (select auth.uid())));

create policy "People see their own likes" on public.likes for select to authenticated
  using (user_id = (select auth.uid()));
create policy "People like as themselves" on public.likes for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "People remove their own likes" on public.likes for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "Comments are public" on public.comments for select using (true);
create policy "People comment as themselves" on public.comments for insert to authenticated
  with check (author_id = (select auth.uid()));
create policy "Comment and pin authors delete comments" on public.comments for delete to authenticated
  using (author_id = (select auth.uid())
    or exists (select 1 from public.pins p where p.id = pin_id and p.author_id = (select auth.uid())));

create policy "Follows are public" on public.follows for select using (true);
create policy "People follow as themselves" on public.follows for insert to authenticated
  with check (follower_id = (select auth.uid()));
create policy "People unfollow as themselves" on public.follows for delete to authenticated
  using (follower_id = (select auth.uid()));

create policy "People see their own notifications" on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()));
create policy "People mark their own notifications read" on public.notifications for update to authenticated
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));
create policy "People clear their own notifications" on public.notifications for delete to authenticated
  using (recipient_id = (select auth.uid()));

-- Read functions. All run with the caller's own rights, so RLS applies. --------

create function public.following_feed(before timestamptz default null, max_rows integer default 24)
returns setof public.pins language sql stable security invoker set search_path = ''
as $$
  select p.* from public.pins p
  where p.author_id in (select f.followee_id from public.follows f where f.follower_id = (select auth.uid()))
    and (before is null or p.created_at < before)
  order by p.created_at desc limit least(max_rows, 60)
$$;

create function public.search_pins(q text, skip integer default 0, max_rows integer default 24)
returns setof public.pins language sql stable security invoker set search_path = ''
as $$
  with input as (
    select websearch_to_tsquery('english', q) as query,
           lower(btrim(q)) as word,
           '%' || replace(replace(replace(btrim(q), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pattern
  )
  select p.* from public.pins p, input i
  where btrim(q) <> '' and (p.search @@ i.query or p.title ilike i.pattern or p.tags @> array[i.word])
  order by ts_rank(p.search, i.query) desc, p.save_count desc, p.created_at desc, p.id
  offset greatest(skip, 0) limit least(max_rows, 60)
$$;

create function public.related_pins(target uuid, max_rows integer default 24)
returns setof public.pins language sql stable security invoker set search_path = ''
as $$
  select p.* from public.pins p, (select t.tags, t.author_id from public.pins t where t.id = target) t
  where p.id <> target and (p.tags && t.tags or p.author_id = t.author_id)
  order by (select count(*) from unnest(p.tags) x where x = any (t.tags)) desc, p.save_count desc, p.created_at desc
  limit least(max_rows, 60)
$$;

create function public.popular_tags(max_rows integer default 14)
returns table (tag text, uses bigint) language sql stable security invoker set search_path = ''
as $$
  select t.tag, count(*) from (select tags from public.pins order by created_at desc limit 1000) r,
    lateral unnest(r.tags) as t(tag)
  group by t.tag order by count(*) desc, t.tag limit least(max_rows, 50)
$$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.search_pins(text, integer, integer), public.related_pins(uuid, integer), public.popular_tags(integer) to anon, authenticated;
grant execute on function public.following_feed(timestamptz, integer) to authenticated;

-- Storage ----------------------------------------------------------------------
-- Files live under <user id>/..., and people can only write to their own folder.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('media', 'media', true, 52428800, array['image/jpeg','image/png','image/webp','image/gif','image/avif','video/mp4','video/webm','video/quicktime']),
  ('avatars', 'avatars', true, 2097152, array['image/jpeg','image/png','image/webp']);

create policy "Upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id in ('media', 'avatars') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "List own files" on storage.objects for select to authenticated
  using (bucket_id in ('media', 'avatars') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Delete own files" on storage.objects for delete to authenticated
  using (bucket_id in ('media', 'avatars') and (storage.foldername(name))[1] = (select auth.uid())::text);
