-- Access rules, automatic notifications, uploads and calls.
-- Works on a new project (after schema.sql) and on one set up with the old schema.sql. Safe to run twice.
-- It replaces every existing rule on ConnectHub's tables. It doesn't delete any rows.

begin;

-- ---------- Calls: short-lived messages that connect two browsers ----------
create table if not exists public.call_signals (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references public.profiles on delete cascade,
  to_user uuid not null references public.profiles on delete cascade,
  call_id uuid not null,
  kind text not null check (kind in ('offer', 'answer', 'end')),
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create or replace function public.are_friends(a uuid, b uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.friends where (user1 = a and user2 = b) or (user1 = b and user2 = a)) $$;

-- ---------- Rules ----------
do $$
declare p record; t text; ours text[] := array['profiles', 'friend_requests', 'friends', 'posts', 'post_likes', 'post_comments', 'messages', 'stories', 'online_status', 'notifications', 'call_signals'];
begin
  for p in select policyname, tablename from pg_policies where schemaname = 'public' and tablename = any (ours) loop execute format('drop policy %I on public.%I', p.policyname, p.tablename); end loop;
  foreach t in array ours loop execute format('alter table public.%I enable row level security', t); end loop;
end $$;

create policy "See people" on public.profiles for select to authenticated using (true);
create policy "Edit yourself" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- Email addresses can't be read by other people
revoke select, update on public.profiles from anon, authenticated;
grant select (id, full_name, username, avatar_url, bio, created_at) on public.profiles to authenticated;
grant update (full_name, username, avatar_url, bio) on public.profiles to authenticated;

create policy "See your requests" on public.friend_requests for select to authenticated using ((select auth.uid()) in (from_user, to_user));
create policy "Ask someone" on public.friend_requests for insert to authenticated with check (from_user = (select auth.uid()) and to_user <> from_user and status = 'pending' and not public.are_friends(from_user, to_user));
create policy "Answer a request sent to you" on public.friend_requests for update to authenticated using (to_user = (select auth.uid()) and status = 'pending') with check (to_user = (select auth.uid()));
create policy "Cancel or decline" on public.friend_requests for delete to authenticated using ((select auth.uid()) in (from_user, to_user));
revoke update on public.friend_requests from anon, authenticated;
grant update (status) on public.friend_requests to authenticated;

-- Friendships are only made by accepting a request (see the trigger below)
create policy "See your friends" on public.friends for select to authenticated using ((select auth.uid()) in (user1, user2));
create policy "Remove a friend" on public.friends for delete to authenticated using ((select auth.uid()) in (user1, user2));

create policy "See posts" on public.posts for select to authenticated using (true);
create policy "Post as yourself" on public.posts for insert to authenticated with check (author_id = (select auth.uid()));
create policy "Edit your posts" on public.posts for update to authenticated using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "Delete your posts" on public.posts for delete to authenticated using (author_id = (select auth.uid()));
create policy "See likes" on public.post_likes for select to authenticated using (true);
create policy "Like as yourself" on public.post_likes for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Take back a like" on public.post_likes for delete to authenticated using (user_id = (select auth.uid()));
create policy "See comments" on public.post_comments for select to authenticated using (true);
create policy "Comment as yourself" on public.post_comments for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Delete your comments" on public.post_comments for delete to authenticated using (user_id = (select auth.uid()));

create policy "Read your messages" on public.messages for select to authenticated using ((select auth.uid()) in (sender_id, receiver_id));
create policy "Message a friend" on public.messages for insert to authenticated with check (sender_id = (select auth.uid()) and public.are_friends(sender_id, receiver_id));
create policy "Mark as read" on public.messages for update to authenticated using (receiver_id = (select auth.uid())) with check (receiver_id = (select auth.uid()));
revoke update on public.messages from anon, authenticated;
grant update (is_read) on public.messages to authenticated;

create policy "See friends' stories" on public.stories for select to authenticated using (user_id = (select auth.uid()) or (expires_at > now() and public.are_friends(user_id, (select auth.uid()))));
create policy "Add your story" on public.stories for insert to authenticated with check (user_id = (select auth.uid()) and expires_at <= now() + interval '25 hours');
create policy "Delete your story" on public.stories for delete to authenticated using (user_id = (select auth.uid()));

-- Notifications are only written by the triggers below
create policy "See your notifications" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "Mark notifications as read" on public.notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke update on public.notifications from anon, authenticated;
grant update (is_read) on public.notifications to authenticated;

create policy "Receive calls" on public.call_signals for select to authenticated using (to_user = (select auth.uid()));
create policy "Call a friend" on public.call_signals for insert to authenticated with check (from_user = (select auth.uid()) and public.are_friends(from_user, to_user));
create policy "Clear received signals" on public.call_signals for delete to authenticated using (to_user = (select auth.uid()));

-- ---------- What happens by itself ----------
-- Google accounts don't choose a username, so make one from the email address
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare wanted text := lower(coalesce(new.raw_user_meta_data ->> 'username', split_part(new.email, '@', 1)));
begin
  wanted := left(regexp_replace(wanted, '[^a-z0-9_]', '', 'g'), 20);
  if length(wanted) < 3 or exists (select 1 from public.profiles where username = wanted) then wanted := left(wanted, 13) || '_' || substr(new.id::text, 1, 6); end if;
  insert into public.profiles (id, full_name, username, email, avatar_url)
  values (new.id, coalesce(nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')), ''), wanted), wanted, new.email, new.raw_user_meta_data ->> 'avatar_url')
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- The old versions of these had broken JSON, so every like, comment and friend request failed
create or replace function public.notify(who uuid, by_whom uuid, what text, title text, about jsonb) returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, from_user_id, type, title, message, metadata)
  select who, by_whom, what, title, coalesce((select full_name from public.profiles where id = by_whom), 'Someone') || ': ' || lower(title), about where who <> by_whom
$$;
revoke execute on function public.notify from public, anon, authenticated;

create or replace function public.handle_friend_request_notification() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform public.notify(new.to_user, new.from_user, 'friend_request', 'Friend request', jsonb_build_object('request_id', new.id)); return new; end $$;
drop trigger if exists on_friend_request_created on public.friend_requests;
create trigger on_friend_request_created after insert on public.friend_requests for each row execute function public.handle_friend_request_notification();

create or replace function public.handle_friend_accepted_notification() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not public.are_friends(new.from_user, new.to_user) then insert into public.friends (user1, user2) values (new.from_user, new.to_user); end if;
  perform public.notify(new.from_user, new.to_user, 'friend_accepted', 'Friend request accepted', '{}');
  return new;
end $$;
drop trigger if exists on_friend_accepted on public.friend_requests;
create trigger on_friend_accepted after update of status on public.friend_requests for each row when (new.status = 'accepted' and old.status <> 'accepted') execute function public.handle_friend_accepted_notification();

-- Removing a friend also clears the old request, so either person can ask again
create or replace function public.handle_friend_removed() returns trigger language plpgsql security definer set search_path = '' as $$
begin delete from public.friend_requests where (from_user = old.user1 and to_user = old.user2) or (from_user = old.user2 and to_user = old.user1); return old; end $$;
drop trigger if exists on_friend_removed on public.friends;
create trigger on_friend_removed after delete on public.friends for each row execute function public.handle_friend_removed();

create or replace function public.handle_post_like_notification() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform public.notify((select author_id from public.posts where id = new.post_id), new.user_id, 'post_like', 'Liked your post', jsonb_build_object('post_id', new.post_id)); return new; end $$;
drop trigger if exists on_post_like_created on public.post_likes;
create trigger on_post_like_created after insert on public.post_likes for each row execute function public.handle_post_like_notification();

create or replace function public.handle_comment_notification() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform public.notify((select author_id from public.posts where id = new.post_id), new.user_id, 'comment', 'Commented on your post', jsonb_build_object('post_id', new.post_id)); return new; end $$;
drop trigger if exists on_comment_created on public.post_comments;
create trigger on_comment_created after insert on public.post_comments for each row execute function public.handle_comment_notification();

create or replace function public.handle_updated_at() returns trigger language plpgsql set search_path = '' as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists handle_profiles_updated_at on public.profiles;
create trigger handle_profiles_updated_at before update on public.profiles for each row execute function public.handle_updated_at();
drop trigger if exists handle_posts_updated_at on public.posts;
create trigger handle_posts_updated_at before update on public.posts for each row execute function public.handle_updated_at();
drop trigger if exists handle_friend_requests_updated_at on public.friend_requests;
create trigger handle_friend_requests_updated_at before update on public.friend_requests for each row execute function public.handle_updated_at();

create index if not exists posts_newest on public.posts (created_at desc);
create index if not exists comments_by_post on public.post_comments (post_id, created_at);
create index if not exists messages_received on public.messages (receiver_id, created_at desc);
create index if not exists messages_sent on public.messages (sender_id, created_at desc);
create index if not exists stories_live on public.stories (user_id, expires_at);

-- ---------- Live updates ----------
do $$
declare t text;
begin
  foreach t in array array['messages', 'friend_requests', 'friends', 'notifications', 'call_signals'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then execute format('alter publication supabase_realtime add table public.%I', t); end if;
  end loop;
end $$;

-- ---------- Uploads: everyone writes only inside a folder named after their own id ----------
insert into storage.buckets (id, name, public, file_size_limit) values ('avatars', 'avatars', true, 5242880), ('posts', 'posts', true, 10485760), ('stories', 'stories', false, 20971520) on conflict (id) do nothing;
-- Story files are private: friends open them through a link that ends when the story does
update storage.buckets set public = false where id = 'stories';
create or replace function public.can_see_story(file text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stories s where s.user_id::text = split_part(file, '/', 1) and s.expires_at > now()
    and right(s.media_url, length(file) + 9) = '/stories/' || file and public.are_friends(s.user_id, (select auth.uid())))
$$;
drop policy if exists "ConnectHub: see friends' stories" on storage.objects;
create policy "ConnectHub: see friends' stories" on storage.objects for select to authenticated using (bucket_id = 'stories' and public.can_see_story(name));
drop policy if exists "ConnectHub: upload your own" on storage.objects;
drop policy if exists "ConnectHub: see your own" on storage.objects;
drop policy if exists "ConnectHub: delete your own" on storage.objects;
create policy "ConnectHub: upload your own" on storage.objects for insert to authenticated with check (bucket_id in ('avatars', 'posts', 'stories') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "ConnectHub: see your own" on storage.objects for select to authenticated using (bucket_id in ('avatars', 'posts', 'stories') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "ConnectHub: delete your own" on storage.objects for delete to authenticated using (bucket_id in ('avatars', 'posts', 'stories') and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
