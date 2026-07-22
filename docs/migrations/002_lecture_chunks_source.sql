-- 002_lecture_chunks_source.sql
-- Bổ sung phân biệt nguồn chunk RAG: transcript vs material (PDF/link)
-- Chạy sau 001_v2_initial.sql nếu DB đã apply bản v2 cũ (chưa có các cột dưới).

alter table public.lecture_chunks
  add column if not exists source text,
  add column if not exists material_id uuid references public.lecture_materials(id) on delete cascade,
  add column if not exists chunk_index int not null default 0,
  add column if not exists metadata jsonb;

-- Backfill rows transcript hiện có (nếu có)
update public.lecture_chunks
set source = 'transcript'
where source is null
  and (recording_id is not null or transcript_segment_id is not null);

-- Xóa row không xác định nguồn (nếu có) trước khi ép NOT NULL
delete from public.lecture_chunks
where source is null;

alter table public.lecture_chunks
  alter column source set not null;

alter table public.lecture_chunks
  drop constraint if exists lecture_chunks_source_check;

alter table public.lecture_chunks
  add constraint lecture_chunks_source_check
  check (source in ('transcript', 'material'));

alter table public.lecture_chunks
  drop constraint if exists lecture_chunks_source_fk_check;

alter table public.lecture_chunks
  add constraint lecture_chunks_source_fk_check check (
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
  );

create index if not exists lecture_chunks_lecture_source_idx
  on public.lecture_chunks (lecture_id, source);

create index if not exists lecture_chunks_material_idx
  on public.lecture_chunks (material_id)
  where material_id is not null;
