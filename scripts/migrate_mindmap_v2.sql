-- Thêm cột map_version để frontend biết dùng renderer nào
-- map_version = 1: flat JSON (SVG cũ), map_version = 2: enriched JSON (React Flow)
ALTER TABLE public.lecture_concept_maps
  ADD COLUMN IF NOT EXISTS map_version INTEGER DEFAULT 1;
