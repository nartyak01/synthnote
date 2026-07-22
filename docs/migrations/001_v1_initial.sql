-- Migration 001 v1 — full schema (6 tables)
-- Schema: SCHEMA.md v0.1 → v1.0 after apply
-- CHỈ CHẠY sau khi team tick SCHEMA.md §8
-- Supabase SQL Editor → Run once

create extension if not exists vector;

-- ---------------------------------------------------------------------------
-- Helper: auto-update updated_at
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- Helper: RLS — lecture owned by current user
create or replace function public.lecture_owned_by_user(p_lecture_id uuid)
returns boolean as $$
  select exists (
    select 1
    from public.lectures l
    where l.id = p_lecture_id
      and l.user_id = auth.uid()
  );
$$ language sql stable security definer set search_path = public;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

create policy "profiles_insert_own"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- lectures
-- ---------------------------------------------------------------------------
create table if not exists public.lectures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  status text not null default 'pending',
  storage_path text,
  duration_sec int,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists lectures_user_created_idx
  on public.lectures (user_id, created_at desc);

alter table public.lectures enable row level security;

create policy "lectures_select_own"
  on public.lectures for select
  using (auth.uid() = user_id);

create policy "lectures_insert_own"
  on public.lectures for insert
  with check (auth.uid() = user_id);

create policy "lectures_update_own"
  on public.lectures for update
  using (auth.uid() = user_id);

drop trigger if exists lectures_updated_at on public.lectures;
create trigger lectures_updated_at
  before update on public.lectures
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- lecture_artifacts (1:1 per lecture)
-- ---------------------------------------------------------------------------
create table if not exists public.lecture_artifacts (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null unique references public.lectures(id) on delete cascade,
  transcript text,
  structured_notes jsonb,
  summary text,
  key_concepts jsonb,
  concept_map jsonb,
  quiz jsonb,
  created_at timestamptz not null default now()
);

alter table public.lecture_artifacts enable row level security;

create policy "lecture_artifacts_select_own"
  on public.lecture_artifacts for select
  using (public.lecture_owned_by_user(lecture_id));

create policy "lecture_artifacts_insert_own"
  on public.lecture_artifacts for insert
  with check (public.lecture_owned_by_user(lecture_id));

create policy "lecture_artifacts_update_own"
  on public.lecture_artifacts for update
  using (public.lecture_owned_by_user(lecture_id));

-- ---------------------------------------------------------------------------
-- lecture_materials
-- ---------------------------------------------------------------------------
create table if not exists public.lecture_materials (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  type text not null check (type in ('link', 'pdf')),
  url text,
  storage_path text,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create index if not exists lecture_materials_lecture_idx
  on public.lecture_materials (lecture_id);

alter table public.lecture_materials enable row level security;

create policy "lecture_materials_select_own"
  on public.lecture_materials for select
  using (public.lecture_owned_by_user(lecture_id));

create policy "lecture_materials_insert_own"
  on public.lecture_materials for insert
  with check (public.lecture_owned_by_user(lecture_id));

create policy "lecture_materials_update_own"
  on public.lecture_materials for update
  using (public.lecture_owned_by_user(lecture_id));

create policy "lecture_materials_delete_own"
  on public.lecture_materials for delete
  using (public.lecture_owned_by_user(lecture_id));

-- ---------------------------------------------------------------------------
-- lecture_chat_messages
-- ---------------------------------------------------------------------------
create table if not exists public.lecture_chat_messages (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists lecture_chat_messages_lecture_created_idx
  on public.lecture_chat_messages (lecture_id, created_at);

alter table public.lecture_chat_messages enable row level security;

create policy "lecture_chat_messages_select_own"
  on public.lecture_chat_messages for select
  using (public.lecture_owned_by_user(lecture_id));

create policy "lecture_chat_messages_insert_own"
  on public.lecture_chat_messages for insert
  with check (public.lecture_owned_by_user(lecture_id));

-- ---------------------------------------------------------------------------
-- lecture_chunks (RAG — embedding 1536 = text-embedding-3-small)
-- ---------------------------------------------------------------------------
create table if not exists public.lecture_chunks (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  content text not null,
  embedding vector(1536),
  created_at timestamptz not null default now()
);

create index if not exists lecture_chunks_lecture_idx
  on public.lecture_chunks (lecture_id);

create index if not exists lecture_chunks_embedding_hnsw_idx
  on public.lecture_chunks
  using hnsw (embedding vector_cosine_ops);

alter table public.lecture_chunks enable row level security;

create policy "lecture_chunks_select_own"
  on public.lecture_chunks for select
  using (public.lecture_owned_by_user(lecture_id));

create policy "lecture_chunks_insert_own"
  on public.lecture_chunks for insert
  with check (public.lecture_owned_by_user(lecture_id));

create policy "lecture_chunks_delete_own"
  on public.lecture_chunks for delete
  using (public.lecture_owned_by_user(lecture_id));
