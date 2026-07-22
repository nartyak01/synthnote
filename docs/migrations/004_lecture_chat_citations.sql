-- 004_lecture_chat_citations.sql
-- Lưu trích dẫn Q&A (assistant) để FE hiển thị sau reload
-- Chạy sau 001_v2_initial.sql

alter table public.lecture_chat_messages
  add column if not exists citations jsonb;

comment on column public.lecture_chat_messages.citations is
  'Structured citations for assistant messages: [{source_type, label, recording_id?, material_id?, start_time?}]';
