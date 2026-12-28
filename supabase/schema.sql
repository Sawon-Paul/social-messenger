-- ConnectHub tables, for a new Supabase project.
-- Run this first, then supabase/migrations/20261229_rules.sql, which adds the access rules.

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- Users table (extends Supabase auth.users)
create table profiles (
  id uuid references auth.users not null primary key,
  full_name text not null,
  username text unique not null,
  avatar_url text,
  bio text,
  email text not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Friend requests table
create table friend_requests (
  id uuid default uuid_generate_v4() primary key,
  from_user uuid references profiles(id) on delete cascade not null,
  to_user uuid references profiles(id) on delete cascade not null,
  status text check (status in ('pending', 'accepted', 'rejected')) default 'pending',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique(from_user, to_user)
);

-- Friends table
create table friends (
  id uuid default uuid_generate_v4() primary key,
  user1 uuid references profiles(id) on delete cascade not null,
  user2 uuid references profiles(id) on delete cascade not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique(user1, user2)
);

-- Posts table (for News Feed)
create table posts (
  id uuid default uuid_generate_v4() primary key,
  author_id uuid references profiles(id) on delete cascade not null,
  content text not null,
  image_url text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Post likes table
create table post_likes (
  id uuid default uuid_generate_v4() primary key,
  post_id uuid references posts(id) on delete cascade not null,
  user_id uuid references profiles(id) on delete cascade not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique(post_id, user_id)
);

-- Post comments table
create table post_comments (
  id uuid default uuid_generate_v4() primary key,
  post_id uuid references posts(id) on delete cascade not null,
  user_id uuid references profiles(id) on delete cascade not null,
  content text not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Messages table (for Messenger)
create table messages (
  id uuid default uuid_generate_v4() primary key,
  sender_id uuid references profiles(id) on delete cascade not null,
  receiver_id uuid references profiles(id) on delete cascade not null,
  content text not null,
  is_read boolean default false,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Stories table
create table stories (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references profiles(id) on delete cascade not null,
  media_url text not null,
  media_type text check (media_type in ('image', 'video')),
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  expires_at timestamp with time zone not null
);

-- Real-time presence (online status)
create table online_status (
  user_id uuid references profiles(id) on delete cascade primary key,
  is_online boolean default false,
  last_seen timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Notifications table
create table notifications (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references profiles(id) on delete cascade not null,
  from_user_id uuid references profiles(id) on delete cascade not null,
  type text check (type in ('friend_request', 'friend_accepted', 'post_like', 'comment', 'story_view', 'message')) not null,
  title text not null,
  message text not null,
  is_read boolean default false,
  metadata jsonb default '{}',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Index for faster queries
create index idx_notifications_user_read on notifications(user_id, is_read);
create index idx_notifications_created on notifications(created_at desc);
