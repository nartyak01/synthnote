-- Migration 001 v2 — lecture-centric schema (canonical)
-- Domain: lectures = bài giảng · recordings = file · transcript_segments = STT
-- Superseded: 001_v1_initial.sql — CHƯA apply v1
-- Chạy sau tick SCHEMA.md §8 — Supabase SQL Editor → Run once

create extension if not exists vector;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create or replace function public.lecture_owned_by_user(p_lecture_id uuid)
returns boolean as $$
  select exists (
    select 1
    from public.lectures l
    where l.id = p_lecture_id
      and l.user_id = auth.uid()
  );
$$ language sql stable security definer set search_path = public;

create or replace function public.recording_owned_by_user(p_recording_id uuid)
returns boolean as $$
  select exists (
    select 1
    from public.recordings r
    join public.lectures l on l.id = r.lecture_id
    where r.id = p_recording_id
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
-- lectures — metadata bài giảng (không status, không tokens)
-- ---------------------------------------------------------------------------
create table if not exists public.lectures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 255),
  slug text not null check (char_length(slug) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lectures_user_slug_uniq unique (user_id, slug)
);

create index if not exists lectures_user_created_idx
  on public.lectures (user_id, created_at desc);

create index if not exists lectures_user_slug_idx
  on public.lectures (user_id, slug);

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

create policy "lectures_delete_own"
  on public.lectures for delete
  using (auth.uid() = user_id);

drop trigger if exists lectures_updated_at on public.lectures;
create trigger lectures_updated_at
  before update on public.lectures
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- recordings — file audio + status STT + tokens
-- ---------------------------------------------------------------------------
create table if not exists public.recordings (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  storage_path text not null,
  file_name text,
  sort_order int not null default 0,
  status text not null default 'pending'
    check (status in (
      'pending', 'uploading', 'uploaded',
      'stt_queued', 'stt_processing', 'completed', 'failed'
    )),
  tokens_input int not null default 0,
  tokens_output int not null default 0,
  stt_provider text,
  duration_sec int,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists recordings_lecture_sort_idx
  on public.recordings (lecture_id, sort_order);

create index if not exists recordings_lecture_created_idx
  on public.recordings (lecture_id, created_at);

alter table public.recordings enable row level security;

create policy "recordings_select_own"
  on public.recordings for select
  using (public.lecture_owned_by_user(lecture_id));

create policy "recordings_insert_own"
  on public.recordings for insert
  with check (public.lecture_owned_by_user(lecture_id));

create policy "recordings_update_own"
  on public.recordings for update
  using (public.lecture_owned_by_user(lecture_id));

create policy "recordings_delete_own"
  on public.recordings for delete
  using (public.lecture_owned_by_user(lecture_id));

drop trigger if exists recordings_updated_at on public.recordings;
create trigger recordings_updated_at
  before update on public.recordings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- transcript_segments — STT output per recording (không lưu trên recordings)
-- ---------------------------------------------------------------------------
create table if not exists public.transcript_segments (
  id uuid primary key default gen_random_uuid(),
  recording_id uuid not null references public.recordings(id) on delete cascade,
  segment_index int not null,
  start_time numeric(10, 3) not null,
  end_time numeric(10, 3) not null,
  text text not null,
  created_at timestamptz not null default now(),
  constraint transcript_segments_time_order_chk check (end_time >= start_time),
  constraint transcript_segments_recording_index_uniq unique (recording_id, segment_index)
);

create index if not exists transcript_segments_recording_idx
  on public.transcript_segments (recording_id, segment_index);

alter table public.transcript_segments enable row level security;

create policy "transcript_segments_select_own"
  on public.transcript_segments for select
  using (public.recording_owned_by_user(recording_id));

create policy "transcript_segments_insert_own"
  on public.transcript_segments for insert
  with check (public.recording_owned_by_user(recording_id));

create policy "transcript_segments_delete_own"
  on public.transcript_segments for delete
  using (public.recording_owned_by_user(recording_id));

-- ---------------------------------------------------------------------------
-- lecture_summaries — O3 (có thể regenerate → 1:n)
-- ---------------------------------------------------------------------------
create table if not exists public.lecture_summaries (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  summary text not null,
  key_concepts jsonb,
  tokens_input int not null default 0,
  tokens_output int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists lecture_summaries_lecture_created_idx
  on public.lecture_summaries (lecture_id, created_at desc);

alter table public.lecture_summaries enable row level security;

create policy "lecture_summaries_select_own"
  on public.lecture_summaries for select
  using (public.lecture_owned_by_user(lecture_id));

create policy "lecture_summaries_insert_own"
  on public.lecture_summaries for insert
  with check (public.lecture_owned_by_user(lecture_id));

-- ---------------------------------------------------------------------------
-- lecture_notes — O2 structured notes
-- ---------------------------------------------------------------------------
create table if not exists public.lecture_notes (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  structured_notes jsonb not null,
  tokens_input int not null default 0,
  tokens_output int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists lecture_notes_lecture_created_idx
  on public.lecture_notes (lecture_id, created_at desc);

alter table public.lecture_notes enable row level security;

create policy "lecture_notes_select_own"
  on public.lecture_notes for select
  using (public.lecture_owned_by_user(lecture_id));

create policy "lecture_notes_insert_own"
  on public.lecture_notes for insert
  with check (public.lecture_owned_by_user(lecture_id));

-- ---------------------------------------------------------------------------
-- lecture_quizzes — O5 (1 lecture : n quiz)
-- ---------------------------------------------------------------------------
create table if not exists public.lecture_quizzes (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  title text not null,
  questions jsonb not null,
  tokens_input int not null default 0,
  tokens_output int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists lecture_quizzes_lecture_created_idx
  on public.lecture_quizzes (lecture_id, created_at desc);

alter table public.lecture_quizzes enable row level security;

create policy "lecture_quizzes_select_own"
  on public.lecture_quizzes for select
  using (public.lecture_owned_by_user(lecture_id));

create policy "lecture_quizzes_insert_own"
  on public.lecture_quizzes for insert
  with check (public.lecture_owned_by_user(lecture_id));

-- ---------------------------------------------------------------------------
-- lecture_concept_maps — O4 P1
-- ---------------------------------------------------------------------------
create table if not exists public.lecture_concept_maps (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  concept_map jsonb not null,
  tokens_input int not null default 0,
  tokens_output int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists lecture_concept_maps_lecture_created_idx
  on public.lecture_concept_maps (lecture_id, created_at desc);

alter table public.lecture_concept_maps enable row level security;

create policy "lecture_concept_maps_select_own"
  on public.lecture_concept_maps for select
  using (public.lecture_owned_by_user(lecture_id));

create policy "lecture_concept_maps_insert_own"
  on public.lecture_concept_maps for insert
  with check (public.lecture_owned_by_user(lecture_id));

-- ---------------------------------------------------------------------------
-- lecture_materials — O7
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
-- lecture_chat_messages — O6 Q&A (tokens_* meaningful when role = assistant)
-- ---------------------------------------------------------------------------
create table if not exists public.lecture_chat_messages (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  tokens_input int not null default 0,
  tokens_output int not null default 0,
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
-- lecture_index_jobs — embedding / RAG index batch (tuần 4+)
-- Token gom theo job, không ghi trên từng lecture_chunks row
-- ---------------------------------------------------------------------------
create table if not exists public.lecture_index_jobs (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'completed', 'failed')),
  chunk_count int not null default 0,
  tokens_input int not null default 0,
  tokens_output int not null default 0,
  embedding_model text,
  error_message text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists lecture_index_jobs_lecture_created_idx
  on public.lecture_index_jobs (lecture_id, created_at desc);

alter table public.lecture_index_jobs enable row level security;

create policy "lecture_index_jobs_select_own"
  on public.lecture_index_jobs for select
  using (public.lecture_owned_by_user(lecture_id));

create policy "lecture_index_jobs_insert_own"
  on public.lecture_index_jobs for insert
  with check (public.lecture_owned_by_user(lecture_id));

create policy "lecture_index_jobs_update_own"
  on public.lecture_index_jobs for update
  using (public.lecture_owned_by_user(lecture_id));

-- ---------------------------------------------------------------------------
-- lecture_chunks — RAG (tuần 4+)
-- source: transcript (STT) | material (PDF/link via lecture_materials)
-- ---------------------------------------------------------------------------
create table if not exists public.lecture_chunks (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  index_job_id uuid references public.lecture_index_jobs(id) on delete set null,
  source text not null check (source in ('transcript', 'material')),
  recording_id uuid references public.recordings(id) on delete set null,
  transcript_segment_id uuid references public.transcript_segments(id) on delete set null,
  material_id uuid references public.lecture_materials(id) on delete cascade,
  chunk_index int not null default 0,
  content text not null,
  start_time numeric(10, 3),
  end_time numeric(10, 3),
  metadata jsonb,
  embedding vector(1536),
  created_at timestamptz not null default now(),
  constraint lecture_chunks_source_fk_check check (
    (
      source = 'transcript'
      and material_id is null
      and (recording_id is not null or transcript_segment_id is not null)
    )
    or (
      source = 'material'
      and material_id is not null
      and recording_id is null
      and transcript_segment_id is null
    )
  )
);

create index if not exists lecture_chunks_lecture_idx
  on public.lecture_chunks (lecture_id);

create index if not exists lecture_chunks_lecture_source_idx
  on public.lecture_chunks (lecture_id, source);

create index if not exists lecture_chunks_material_idx
  on public.lecture_chunks (material_id)
  where material_id is not null;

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
