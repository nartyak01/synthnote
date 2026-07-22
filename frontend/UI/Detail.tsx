"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ThemeToggle } from "@/lib/theme";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  LECTURE, L, tx, Icon, Stamp,
  MindmapView, QuizView,
} from "./notes-shared";
import type { Lang } from "./notes-shared";
import { apiFetch, getApiBaseUrl, getUserMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const MAX_UPLOAD_MB = 200;
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
import dynamic from "next/dynamic";
import type { MindmapEnriched } from "@/lib/mindmap-types";

const MindmapFlow = dynamic(() => import("@/components/MindmapFlow"), { ssr: false });
const MarkdownRenderer = dynamic(() => import("@/components/MarkdownRenderer"), { ssr: false });
import { ConfirmDialog } from "@/UI/ConfirmDialog";

/* ── Types ── */
type LectureType = "pdf" | "slides" | "audio" | "video" | "youtube" | "doc" | "image";
type PipeStatus = "done" | "running" | "ready" | "pending";
type PipeKey = "upload" | "transcribe" | "summary" | "study";

interface Recording {
  id: string;
  sort_order: number;
  name: string;
  label: { vi: string; en: string };
  dur: string;
  durationSec: number;
  sttStatus: string;
  errorMessage?: string;
  status: "done" | "processing";
}
interface TranscriptLine { recordingId: string; t: string; vi: string; en: string }
interface QACitation {
  label: string;
  source_type: "transcript" | "material";
  recording_id?: string;
  material_id?: string;
  start_time?: number;
}
interface QAMsg { role: "user" | "ai"; vi: string; en: string; cites?: string[]; citations?: QACitation[] }

function parseQACitations(raw: unknown): QACitation[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const citations = raw
    .filter((c): c is QACitation => !!c && typeof c === "object" && typeof (c as QACitation).label === "string")
    .map((c) => ({
      label: c.label,
      source_type: c.source_type,
      recording_id: c.recording_id,
      material_id: c.material_id,
      start_time: c.start_time,
    }));
  return citations.length ? citations : undefined;
}

type RagStatus = "ready" | "indexing" | "not_indexed" | "no_source" | "index_failed";

interface RagReadiness {
  status: RagStatus;
  message: string;
  user_action?: string | null;
  has_transcript_segments: boolean;
  has_pdf_materials: boolean;
  has_transcript_chunks: boolean;
  has_material_chunks: boolean;
  active_job_id?: string | null;
  last_job_id?: string | null;
  last_job_status?: string | null;
  index_error?: string | null;
}

const POLL_MS = 3000;
const POLL_MAX = 40;
const RAG_POLL_MS = 5000;
/** Heuristic: remote STT ~45% of audio duration */
const STT_DURATION_FACTOR = 0.45;

const TRANSCRIBED_STATUSES = new Set(["transcribed", "completed", "done"]);
const STT_ACTIVE_STATUSES = new Set(["stt_queued", "stt_processing", "processing"]);

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRecordingTranscribed(status: string): boolean {
  return TRANSCRIBED_STATUSES.has(status);
}

function isRecordingSttActive(status: string): boolean {
  return STT_ACTIVE_STATUSES.has(status);
}

function anyRecordingTranscribed(backendRecs: any[]): boolean {
  return backendRecs.some((r) => isRecordingTranscribed(r.status));
}

function allRecordingsTranscribed(backendRecs: any[]): boolean {
  return backendRecs.length > 0 && backendRecs.every((r) => isRecordingTranscribed(r.status));
}

function needsReorderConfirm(backendRecs: any[], hasSummary: boolean): boolean {
  return hasSummary || anyRecordingTranscribed(backendRecs);
}

function anyRecordingSttActive(backendRecs: any[]): boolean {
  return backendRecs.some((r) => isRecordingSttActive(r.status));
}

function countSttProgress(backendRecs: any[]) {
  const total = backendRecs.length;
  const completed = backendRecs.filter((r) => isRecordingTranscribed(r.status)).length;
  const active = backendRecs.filter((r) => isRecordingSttActive(r.status)).length;
  const failed = backendRecs.filter((r) => r.status === "failed").length;
  return { total, completed, active, failed };
}

function estimateSttRemainingSec(backendRecs: any[]): number {
  return backendRecs.reduce((acc, r) => {
    if (isRecordingTranscribed(r.status) || r.status === "failed") return acc;
    const dur = Number(r.duration_sec) || 0;
    return acc + Math.max(30, dur * STT_DURATION_FACTOR);
  }, 0);
}

function formatEtaMinutes(seconds: number, lang: Lang): string {
  const mins = Math.max(1, Math.ceil(seconds / 60));
  return lang === "vi" ? `~${mins} phút` : `~${mins} min`;
}

type RecordingSttVisual = "idle" | "processing" | "done" | "failed";

function recordingSttVisual(sttStatus: string): RecordingSttVisual {
  if (sttStatus === "failed") return "failed";
  if (isRecordingTranscribed(sttStatus)) return "done";
  if (isRecordingSttActive(sttStatus)) return "processing";
  return "idle";
}

function RecordingSttStatusIcon({ visual, lang }: { visual: RecordingSttVisual; lang: Lang }) {
  const t = (vi: string, en: string) => tx(lang, vi, en);
  const label =
    visual === "done"
      ? t("Đã chuyển văn bản", "Transcribed")
      : visual === "processing"
        ? t("Đang xử lý", "Processing")
        : visual === "failed"
          ? t("Lỗi chuyển văn bản", "Transcription failed")
          : t("Chưa chuyển văn bản", "Not transcribed yet");

  if (visual === "processing") {
    return (
      <span
        title={label}
        aria-label={label}
        style={{
          width: 18,
          height: 18,
          flexShrink: 0,
          borderRadius: "50%",
          border: "2px solid var(--primary-soft)",
          borderTopColor: "var(--primary)",
          animation: "tbSpin .8s linear infinite",
          display: "inline-block",
        }}
      />
    );
  }

  if (visual === "failed") {
    return (
      <span title={label} aria-label={label} style={{ display: "inline-flex", flexShrink: 0 }}>
        <Icon name="close" size={16} stroke="oklch(0.55 0.2 25)" sw={2.2} />
      </span>
    );
  }

  const stroke = visual === "done" ? "oklch(0.52 0.17 150)" : "var(--text-3)";
  const opacity = visual === "done" ? 1 : 0.45;

  return (
    <span title={label} aria-label={label} style={{ display: "inline-flex", flexShrink: 0, opacity }}>
      <Icon name="check" size={16} stroke={stroke} sw={2.4} />
    </span>
  );
}

function ragIsReady(r: RagReadiness | null | undefined): boolean {
  return r?.status === "ready";
}

async function fetchRagReadinessApi(lectureId: string, mode = "hybrid"): Promise<RagReadiness | null> {
  try {
    const res = await apiFetch(
      `/api/v1/lectures/${lectureId}/rag-readiness?mode=${encodeURIComponent(mode)}`,
    );
    return (await res.json()) as RagReadiness;
  } catch (err) {
    console.error("fetchRagReadiness failed:", err);
    return null;
  }
}

function RagReadinessBanner({
  lang,
  readiness,
  loading,
  onRetryIndex,
}: {
  lang: Lang;
  readiness: RagReadiness | null;
  loading?: boolean;
  onRetryIndex?: () => void;
}) {
  const t = (vi: string, en: string) => tx(lang, vi, en);
  if (loading) {
    return (
      <div style={{
        marginBottom: 14, padding: "12px 16px", borderRadius: 12,
        background: "var(--surface-2)", border: "1px solid var(--border)",
        fontSize: 13.5, color: "var(--text-2)",
      }}>
        {t("Đang kiểm tra nội dung RAG…", "Checking RAG content…")}
      </div>
    );
  }
  if (!readiness || readiness.status === "ready") return null;

  const showIndexBtn = readiness.user_action === "index" || readiness.user_action === "retry_index";

  const tone =
    readiness.status === "indexing"
      ? "var(--primary-soft)"
      : readiness.status === "index_failed"
        ? "oklch(0.95 0.04 25)"
        : "var(--surface-2)";

  return (
    <div style={{
      marginBottom: 14, padding: "12px 16px", borderRadius: 12,
      background: tone, border: "1px solid var(--border)",
      display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap",
    }}>
      <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: "var(--text-2)", flex: 1, minWidth: 200 }}>
        {readiness.message}
      </p>
      {showIndexBtn && onRetryIndex && (
        <button
          type="button"
          onClick={onRetryIndex}
          style={{
            flexShrink: 0, border: "none", background: "var(--primary)", color: "#fff",
            borderRadius: 10, padding: "8px 14px", cursor: "pointer",
            fontFamily: "inherit", fontSize: 12.5, fontWeight: 700,
          }}
        >
          {readiness.user_action === "retry_index"
            ? t("Thử lại Index", "Retry index")
            : t("Chạy Index", "Run index")}
        </button>
      )}
    </div>
  );
}
interface MaterialItem {
  id: string;
  type: "pdf" | "link";
  name: string;
  url?: string | null;
  createdAt: string;
}

function mapBackendMaterial(row: {
  id: string;
  type: string;
  url?: string | null;
  metadata?: { file_name?: string } | null;
  created_at: string;
}): MaterialItem {
  const meta = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
  const name =
    meta.file_name ??
    (row.url ? String(row.url) : "Tài liệu");
  return {
    id: row.id,
    type: row.type === "link" ? "link" : "pdf",
    name,
    url: row.url,
    createdAt: row.created_at,
  };
}

function formatMaterialDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("vi-VN", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return "—";
  }
}

function materialIconType(type: MaterialItem["type"]): LectureType {
  return type === "link" ? "doc" : "pdf";
}

/* ── TYPE_META ── */
const TYPE_META: Record<LectureType, { icon: string; vi: string; en: string; hue: number }> = {
  pdf:     { icon: "doc",    vi: "PDF",     en: "PDF",     hue: 25  },
  slides:  { icon: "grid",   vi: "Slide",   en: "Slides",  hue: 55  },
  audio:   { icon: "volume", vi: "Audio",   en: "Audio",   hue: 286 },
  video:   { icon: "volume", vi: "Video",   en: "Video",   hue: 240 },
  youtube: { icon: "volume", vi: "YouTube", en: "YouTube", hue: 12  },
  doc:     { icon: "doc",    vi: "Word",    en: "Word",    hue: 255 },
  image:   { icon: "grid",   vi: "Ảnh",     en: "Images",  hue: 165 },
};

/* ── Tabs ── */
const TABS = [
  { id: "record",    icon: "mic",     vi: "Bản ghi & Học tập",  en: "Recording & Study", short: "Bản ghi"  },
  { id: "summary",   icon: "sparkle", vi: "Tóm tắt",            en: "Summary",           short: "Tóm tắt"  },
  { id: "mindmap",   icon: "map",     vi: "Mindmap & Ghi chú",  en: "Mindmap & Notes",   short: "Mindmap"  },
  { id: "practice",  icon: "quiz",    vi: "Quiz",                en: "Quiz",              short: "Quiz"     },
  { id: "qa",        icon: "chat",    vi: "Hỏi đáp (Q&A)",      en: "Q&A",               short: "Q&A"      },
  { id: "materials", icon: "doc",     vi: "Tài liệu học tập",    en: "Materials",         short: "Tài liệu" },
];

function LectureSidebar({
  lang,
  tab,
  onTabChange,
  summaryReady,
}: {
  lang: Lang;
  tab: string;
  onTabChange: (id: string) => void;
  summaryReady: boolean;
}) {
  const t = (vi: string, en: string) => tx(lang, vi, en);

  const navBtnStyle = (on: boolean, vertical: boolean): React.CSSProperties => ({
    display: "flex",
    flexDirection: vertical ? "row" : "column",
    alignItems: "center",
    justifyContent: vertical ? "center" : "center",
    gap: vertical ? 0 : 3,
    border: "none",
    cursor: "pointer",
    fontFamily: "inherit",
    background: on ? "var(--primary-soft)" : "transparent",
    color: on ? "var(--primary)" : "var(--text-3)",
    transition: "background .15s, color .15s",
    position: "relative",
    ...(vertical
      ? { width: "100%", height: 48, borderRadius: 12, flexShrink: 0, padding: 0 }
      : { flex: 1, minWidth: 0, padding: "6px 2px", borderRadius: 10 }),
  });

  const renderItem = (tb: (typeof TABS)[number], vertical: boolean) => {
    const on = tab === tb.id;
    const label = t(tb.vi, tb.en);
    return (
      <button
        key={tb.id}
        type="button"
        className={vertical ? "tb-sidebar-btn" : "tb-bottom-nav-btn"}
        aria-label={label}
        aria-current={on ? "page" : undefined}
        onClick={() => onTabChange(tb.id)}
        style={navBtnStyle(on, vertical)}
      >
        <span style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, width: 20 }}>
          <Icon name={tb.icon} size={vertical ? 20 : 18} stroke={on ? "var(--primary)" : "var(--text-3)"} />
          {tb.id === "summary" && summaryReady && (
            <span
              style={{
                position: "absolute",
                top: -2,
                right: -4,
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: "oklch(0.55 0.16 155)",
                border: "1.5px solid var(--surface)",
              }}
            />
          )}
        </span>
        {vertical ? (
          <span className="tb-sidebar-label" style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.2 }}>
            {label}
          </span>
        ) : (
          <span style={{ fontSize: 10, fontWeight: 600, lineHeight: 1.1, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {tb.short}
          </span>
        )}
      </button>
    );
  };

  return (
    <>
      <div className="tb-sidebar-wrap">
        <nav
          className="tb-sidebar"
          aria-label="Điều hướng bài giảng"
        >
          {TABS.map((tb) => renderItem(tb, true))}
        </nav>
      </div>
      <nav
        className="tb-bottom-nav"
        aria-label="Điều hướng bài giảng"
        style={{
          display: "none",
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 40,
          height: 58,
          padding: "4px 6px calc(4px + env(safe-area-inset-bottom, 0px))",
          borderTop: "1px solid var(--border)",
          background: "var(--surface)",
          flexDirection: "row",
          alignItems: "stretch",
          gap: 2,
        }}
      >
        {TABS.map((tb) => renderItem(tb, false))}
      </nav>
    </>
  );
}

/* ── Data ── */
const RECORDINGS: Recording[] = [
  { id: "r1", sort_order: 0, name: "test1.mp3", label: { vi: "Bài giảng buổi 4 — Phần 1", en: "Lecture 4 — Part 1" }, dur: "48:12", durationSec: 2892, sttStatus: "completed", status: "done" },
  { id: "r2", sort_order: 1, name: "qa-end.m4a", label: { vi: "Hỏi đáp cuối giờ", en: "End-of-class Q&A" }, dur: "11:30", durationSec: 690, sttStatus: "completed", status: "done" },
];

const QA_SUGGESTED = [
  { vi: "Tại sao MSE lại bình phương sai số?",     en: "Why does MSE square the error?"           },
  { vi: "Learning rate ảnh hưởng thế nào?",        en: "How does the learning rate affect convergence?" },
  { vi: "Khác nhau giữa hồi quy và phân loại?",    en: "Regression vs classification?"            },
  { vi: "Gradient Descent dừng khi nào?",          en: "When does Gradient Descent stop?"         },
];

const QA_THREAD_INIT: QAMsg[] = [
  { role: "user", vi: "Vì sao bề mặt mất mát lại lồi?", en: "Why is the loss surface convex?" },
  {
    role: "ai",
    vi: "Vì MSE là tổng các bình phương — mỗi số hạng (hθ(xᵢ) − yᵢ)² là hàm bậc hai lồi theo θ, và tổng các hàm lồi vẫn lồi. Nhờ đó hàm chỉ có một cực tiểu toàn cục duy nhất, nên Gradient Descent chắc chắn tiến về đáp án tối ưu.",
    en: "Because MSE is a sum of squares — each term (hθ(xᵢ) − yᵢ)² is a convex quadratic in θ, and a sum of convex functions stays convex. That gives a single global minimum, so Gradient Descent is guaranteed to approach the optimum.",
    cites: ["17:05", "24:00"],
  },
];

/* ── Time helpers ── */
const tbSec = (mmss: string) => { const [m, s] = mmss.split(":").map(Number); return m * 60 + s; };
const tbFmt = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

function mapBackendRecs(backendRecs: any[]): Recording[] {
  return [...backendRecs]
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")))
    .map((r, idx) => ({
      id: r.id,
      sort_order: r.sort_order ?? idx,
      name: r.file_name || `recording-${idx + 1}.wav`,
      label: {
        vi: `Bản ghi giảng buổi ${idx + 1}`,
        en: `Lecture recording Part ${idx + 1}`,
      },
      dur: r.duration_sec ? tbFmt(r.duration_sec) : "00:00",
      durationSec: Number(r.duration_sec) || 0,
      sttStatus: r.status || "uploaded",
      errorMessage: r.error_message || undefined,
      status: isRecordingTranscribed(r.status) ? "done" : "processing",
    }));
}

function withRecordingLabels(recs: Recording[]): Recording[] {
  return recs.map((r, idx) => ({
    ...r,
    sort_order: idx,
    label: {
      vi: `Bản ghi giảng buổi ${idx + 1}`,
      en: `Lecture recording Part ${idx + 1}`,
    },
  }));
}

function computePipeStatus(
  detail: { has_summary?: boolean; recording_count?: number },
  backendRecs: any[],
  mappedRecs: Recording[],
): Record<PipeKey, PipeStatus> {
  const hasRecs = mappedRecs.length > 0 || (detail.recording_count ?? 0) > 0;
  const allTranscribed = hasRecs && allRecordingsTranscribed(backendRecs);
  const anyQueuedOrProcessing = hasRecs && anyRecordingSttActive(backendRecs);

  let uploadStatus: PipeStatus = "ready";
  let transcribeStatus: PipeStatus = "pending";
  let summaryStatus: PipeStatus = "pending";
  let studyStatus: PipeStatus = "pending";

  if (hasRecs) {
    uploadStatus = "done";
    if (allTranscribed) {
      transcribeStatus = "done";
      if (detail.has_summary) {
        summaryStatus = "done";
        studyStatus = "done";
      } else {
        summaryStatus = "ready";
      }
    } else if (anyQueuedOrProcessing) {
      transcribeStatus = "running";
    } else {
      transcribeStatus = "ready";
    }
  }

  return {
    upload: uploadStatus,
    transcribe: transcribeStatus,
    summary: summaryStatus,
    study: studyStatus,
  };
}

function shouldFetchTranscriptForRecording(recording: Recording | undefined): boolean {
  return !!recording && isRecordingTranscribed(recording.sttStatus);
}

function mapTranscriptSegments(segments: any[]): TranscriptLine[] {
  return (segments || []).map((seg) => ({
    recordingId: String(seg.recording_id),
    t: tbFmt(Number(seg.start_time)),
    vi: seg.text,
    en: seg.text,
  }));
}

function buildLectureBase(detail: any, backendRecs: any[]) {
  return {
    title: { vi: detail.lecture.title, en: detail.lecture.title },
    meta: {
      lecture: 1,
      duration: tbFmt(
        backendRecs.reduce(
          (acc: number, r: { duration_sec?: number | null }) => acc + (r.duration_sec ?? 0),
          0,
        ),
      ),
      date: {
        vi: new Date(detail.lecture.created_at).toLocaleDateString("vi-VN"),
        en: new Date(detail.lecture.created_at).toLocaleDateString("en-US"),
      },
    },
    course: { vi: "Khóa học của tôi", en: "My Course" },
    summary: { vi: "", en: "" },
    sections: [] as any[],
    keyPoints: [
      {
        t: "00:00",
        vi: "Chưa có ý chính. Hãy chạy tiến trình AI.",
        en: "No key points. Run the AI pipeline.",
      },
    ],
    terms: [] as any[],
    quizzes: [] as any[],
    mindmap: null as any,
    enrichedMindmap: null as MindmapEnriched | null,
  };
}

function normalizeStructuredNotes(raw: unknown): any[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "object" && raw !== null && Array.isArray((raw as { sections?: unknown }).sections)) {
    return (raw as { sections: any[] }).sections;
  }
  return [];
}

function sectionKeyPointText(sec: any): string {
  const detail = sec.summary || sec.content;
  return detail ? `${sec.heading}: ${detail}` : sec.heading;
}

function buildLectureAiFields(
  summaryText: string,
  keyConceptsList: any[],
  mindmapData: any,
  quizzesData: any[],
  structuredNotesSections: any[],
  enrichedMindmap: MindmapEnriched | null = null,
) {
  const keyPointsFromNotes = structuredNotesSections.map((sec: any, idx: number) => {
    const minutes = Math.floor(idx * 5);
    const t = `${String(minutes).padStart(2, "0")}:00`;
    return {
      t,
      vi: sectionKeyPointText(sec),
      en: sectionKeyPointText(sec),
    };
  });
  const keyPointsFromConcepts = keyConceptsList.map((item: any, idx: number) => {
    const minutes = Math.floor(idx * 5);
    const t = `${String(minutes).padStart(2, "0")}:00`;
    return {
      t,
      vi: item.description ? `${item.concept}: ${item.description}` : item.concept,
      en: item.description ? `${item.concept}: ${item.description}` : item.concept,
    };
  });
  const keyPoints = keyPointsFromNotes.length > 0 ? keyPointsFromNotes : keyPointsFromConcepts;

  return {
    summary: { vi: summaryText, en: summaryText },
    sections: structuredNotesSections,
    keyPoints:
      keyPoints.length > 0
        ? keyPoints
        : [
            {
              t: "00:00",
              vi: "Chưa có ý chính. Hãy chạy tiến trình AI.",
              en: "No key points. Run the AI pipeline.",
            },
          ],
    terms: keyConceptsList.map((item: any) => ({
      term: { vi: item.concept, en: item.concept },
      def: { vi: item.description, en: item.description },
    })),
    quizzes: quizzesData,
    mindmap: mindmapData,
    enrichedMindmap,
  };
}

function convertConceptMapToMindmap(conceptMap: any) {
  if (!conceptMap || !conceptMap.nodes) return null;
  const rootNode = conceptMap.nodes.find((n: any) => n.id === "root") || conceptMap.nodes[0];
  if (!rootNode) return null;

  const edges = conceptMap.edges || [];
  const rootChildren = edges
    .filter((e: any) => e.from === rootNode.id)
    .map((e: any) => conceptMap.nodes.find((n: any) => n.id === e.to))
    .filter(Boolean);

  const branches = rootChildren.map((child: any) => {
    const kids = edges
      .filter((e: any) => e.from === child.id)
      .map((e: any) => conceptMap.nodes.find((n: any) => n.id === e.to))
      .filter(Boolean)
      .map((n: any) => ({ vi: n.label, en: n.label }));

    return {
      vi: child.label,
      en: child.label,
      kids: kids.length > 0 ? kids : [{ vi: child.label, en: child.label }],
    };
  });

  return {
    root: { vi: rootNode.label, en: rootNode.label },
    branches,
  };
}

function TabLoading({ label }: { label: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "48px 24px", color: "var(--text-3)" }}>
      <span style={{ width: 32, height: 32, borderRadius: "50%", border: "3px solid var(--primary-soft)", borderTopColor: "var(--primary)", animation: "tbSpin .8s linear infinite", display: "inline-block", marginBottom: 12 }} />
      <div style={{ fontSize: 14, fontWeight: 600 }}>{label}</div>
    </div>
  );
}

type AiTabKey = "summary" | "mindmap" | "practice";

/* ── TypeSquare ── */
function TypeSquare({ type, size = 40 }: { type: LectureType; size?: number }) {
  const m = TYPE_META[type] ?? TYPE_META.doc;
  return (
    <div style={{ width: size, height: size, flexShrink: 0, borderRadius: size * 0.28,
      background: `oklch(0.96 0.03 ${m.hue})`, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <Icon name={m.icon} size={size * 0.5} stroke={`oklch(0.55 0.15 ${m.hue})`} sw={1.9} />
    </div>
  );
}

/* ── Pipeline hook ── */
function usePipeline() {
  const [status, setStatus] = useState<Record<PipeKey, PipeStatus>>({
    upload: "done", transcribe: "done", summary: "ready", study: "pending",
  });
  const ORDER: PipeKey[] = ["upload", "transcribe", "summary", "study"];
  const run = (id: PipeKey) => {
    setStatus((s) => s[id] === "running" ? s : { ...s, [id]: "running" });
    setTimeout(() => {
      setStatus((s) => {
        const next = { ...s, [id]: "done" as PipeStatus };
        const i = ORDER.indexOf(id);
        if (ORDER[i + 1] && next[ORDER[i + 1]] === "pending") next[ORDER[i + 1]] = "ready";
        return next;
      });
    }, 1900);
  };
  const doneCount = ORDER.filter((k) => status[k] === "done").length;
  return { status, run, doneCount, total: ORDER.length };
}

/* ── TBSlider ── */
function TBSlider({ frac, onSeek, height = 6, accent = "var(--primary)", track = "var(--surface-2)", thumb = true }: {
  frac: number; onSeek: (f: number) => void; height?: number;
  accent?: string; track?: string; thumb?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);
  const seek = (e: React.MouseEvent | MouseEvent) => {
    if (!ref.current) return;
    const r = ref.current.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
  };
  useEffect(() => {
    if (!drag) return;
    const mv = (e: MouseEvent) => seek(e);
    const up = () => setDrag(false);
    window.addEventListener("mousemove", mv);
    window.addEventListener("mouseup", up);
    return () => { window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); };
  }, [drag]);
  return (
    <div ref={ref} onMouseDown={(e) => { setDrag(true); seek(e); }}
      style={{ position: "relative", height, borderRadius: 999, background: track, cursor: "pointer", flex: 1 }}>
      <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${frac * 100}%`, background: accent, borderRadius: 999 }} />
      {thumb && <div style={{ position: "absolute", left: `${frac * 100}%`, top: "50%", width: height + 8, height: height + 8,
        borderRadius: "50%", background: accent, transform: "translate(-50%,-50%)", boxShadow: "0 2px 6px -1px rgba(40,20,90,.4)" }} />}
    </div>
  );
}

/* ── Audio Player ── */
function TBPlayer({ lang, rec, cur, setCur, dur, playing, setPlaying, speed, setSpeed, vol, setVol }: {
  lang: Lang; rec: Recording | undefined; cur: number; setCur: (v: number) => void;
  dur: number; playing: boolean; setPlaying: (v: boolean | ((p: boolean) => boolean)) => void;
  speed: number; setSpeed: (v: number) => void; vol: number; setVol: (v: number) => void;
}) {
  const t = (vi: string, en: string) => tx(lang, vi, en);
  return (
    <div className="tb-player" style={{ border: "1px solid var(--border)", borderRadius: 18, background: "var(--surface)", padding: "22px 26px", flexShrink: 0 }}>
      <div className="tb-player-top" style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: -0.3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {rec?.name ?? "—"}
          </div>
        </div>
        <label className="tb-player-speed" style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--text-3)", flexShrink: 0 }}>
          {t("Tốc độ", "Speed")}:
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}
            style={{ fontFamily: "inherit", fontSize: 13, fontWeight: 600, color: "var(--text-2)", border: "1px solid var(--border)",
              borderRadius: 9, padding: "5px 9px", background: "var(--surface)", cursor: "pointer" }}>
            {[0.75, 1, 1.25, 1.5, 2].map((s) => <option key={s} value={s}>{s}x</option>)}
          </select>
        </label>
      </div>
      <div style={{ margin: "20px 0 6px" }}>
        <TBSlider frac={dur ? cur / dur : 0} onSeek={(f) => setCur(f * dur)} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--font-mono)", fontSize: 12.5, color: "var(--text-3)" }}>
        <span>{tbFmt(cur)}</span><span>{tbFmt(dur)}</span>
      </div>
      <div className="tb-player-controls-row" style={{ display: "flex", alignItems: "center", marginTop: 18 }}>
        <div style={{ flex: 1 }} />
        <div className="tb-player-playback" style={{ display: "flex", alignItems: "center", gap: 22 }}>
          <button title={t("Lùi 10 giây", "Back 10s")} onClick={() => setCur(Math.max(0, cur - 10))} style={GHOST_ROUND}>
            <svg width={22} height={22} viewBox="0 0 24 24" fill="var(--text-2)" stroke="none" style={{ transform: "scaleX(-1)" }}>
              <path d="M5 5v14l9-7z" /><rect x="16" y="5" width="2.4" height="14" rx="1" />
            </svg>
          </button>
          <button onClick={() => setPlaying((p) => !p)} style={{ width: 56, height: 56, borderRadius: "50%", border: "none",
            background: "var(--primary)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
            boxShadow: "0 10px 24px -8px var(--primary)" }}>
            <Icon name={playing ? "pause" : "play"} size={24} stroke="#fff" fill={playing ? "none" : "#fff"} sw={playing ? 2.2 : 0}
              style={{ marginLeft: playing ? 0 : 2 }} />
          </button>
          <button title={t("Tiến 10 giây", "Forward 10s")} onClick={() => setCur(Math.min(dur, cur + 10))} style={GHOST_ROUND}>
            <svg width={22} height={22} viewBox="0 0 24 24" fill="var(--text-2)" stroke="none">
              <path d="M5 5v14l9-7z" /><rect x="16" y="5" width="2.4" height="14" rx="1" />
            </svg>
          </button>
        </div>
        <div className="tb-player-volume" style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 9, paddingLeft: 16 }}>
          <Icon name="volume" size={17} stroke="var(--text-3)" />
          <div style={{ width: 88 }}><TBSlider frac={vol} onSeek={setVol} height={5} thumb={false} /></div>
        </div>
      </div>
    </div>
  );
}
const GHOST_ROUND: React.CSSProperties = { width: 40, height: 40, borderRadius: "50%", border: "none", background: "transparent", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" };

/* ── Transcript ── */
function TBTranscript({ lang, cur, setCur, sumDone, transcript, lecture, onLoadKnowledge }: {
  lang: Lang;
  cur: number;
  setCur: (v: number) => void;
  sumDone: boolean;
  transcript: TranscriptLine[];
  lecture: any;
  onLoadKnowledge?: () => Promise<void>;
}) {
  const t = (vi: string, en: string) => tx(lang, vi, en);
  const [sub, setSub] = useState<"timeline" | "knowledge">("timeline");
  const [note, setNote] = useState("");
  const [knowledgeLoading, setKnowledgeLoading] = useState(false);
  const curIdx = transcript.reduce((a, x, i) => (tbSec(x.t) <= cur ? i : a), 0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!sumDone) setSub("timeline");
  }, [sumDone]);

  const loadKnowledgeIfNeeded = async () => {
    if (!sumDone || !onLoadKnowledge || lecture._notesLoaded) return;
    setKnowledgeLoading(true);
    try {
      await onLoadKnowledge();
    } finally {
      setKnowledgeLoading(false);
    }
  };

  const selectSub = async (id: "timeline" | "knowledge") => {
    setSub(id);
    if (id === "knowledge") await loadKnowledgeIfNeeded();
  };

  useEffect(() => {
    if (sub === "knowledge" && sumDone) {
      loadKnowledgeIfNeeded();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sumDone, sub]);

  useEffect(() => {
    if (sub !== "timeline" || !scrollRef.current || !activeRef.current) return;
    const c = scrollRef.current, el = activeRef.current;
    const target = el.offsetTop - c.clientHeight / 2 + el.clientHeight / 2;
    c.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
  }, [curIdx, sub]);

  const subBtn = (id: "timeline" | "knowledge", label: string) => (
    <button onClick={() => selectSub(id)} style={{ padding: "8px 16px", borderRadius: 10, border: "none", cursor: "pointer",
      fontFamily: "inherit", fontSize: 13, fontWeight: 600, background: sub === id ? "var(--surface)" : "transparent",
      color: sub === id ? "var(--text)" : "var(--text-3)", boxShadow: sub === id ? "0 1px 4px rgba(40,20,90,.12)" : "none" }}>
      {label}
    </button>
  );

  return (
    <div className="tb-transcript-panel" style={{ border: "1px solid var(--border)", borderRadius: 18, background: "var(--surface)", padding: 20,
      display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      {sumDone && (
        <div className="tb-transcript-sub" style={{ display: "inline-flex", gap: 4, background: "var(--surface-2)", borderRadius: 13, padding: 4, alignSelf: "flex-start", marginBottom: 14, maxWidth: "100%" }}>
          {subBtn("timeline", t("Dòng thời gian Transcript", "Transcript timeline"))}
          {subBtn("knowledge", t("Khung kiến thức & Ghi chú", "Knowledge & notes"))}
        </div>
      )}
      {sub === "timeline" ? (
        <div ref={scrollRef} className="tb-transcript-scroll" style={{ flex: 1, overflow: "auto", display: "flex", flexDirection: "column", gap: 4, paddingRight: 4, minHeight: 0 }}>
          {transcript.length === 0 ? (
            <div style={{ textAlign: "center", padding: 20, color: "var(--text-3)", fontSize: 13 }}>
              {t("Chưa có transcript. Hãy chạy tiến trình chuyển văn bản.", "No transcript available. Run the transcribe pipeline.")}
            </div>
          ) : (
            transcript.map((ln, i) => {
              const on = i === curIdx;
              return (
                <div key={i} ref={on ? activeRef : null} onClick={() => setCur(tbSec(ln.t))}
                  style={{ display: "flex", gap: 14, alignItems: "flex-start", cursor: "pointer", padding: "11px 14px", borderRadius: 12,
                    background: on ? "var(--primary-soft)" : "transparent", borderLeft: `3px solid ${on ? "var(--primary)" : "transparent"}`,
                    transition: "background .16s" }}>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, fontWeight: 600, flexShrink: 0, marginTop: 1,
                    color: on ? "var(--primary)" : "var(--text-3)", background: on ? "var(--surface)" : "var(--surface-2)",
                    padding: "3px 7px", borderRadius: 6 }}>{ln.t}</span>
                  <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.55, color: on ? "var(--text)" : "var(--text-2)", fontWeight: on ? 600 : 400 }}>
                    {L(ln, lang)}
                  </p>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div style={{ flex: 1, overflow: "auto", minHeight: 0, paddingRight: 4 }}>
          {knowledgeLoading ? (
            <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center", color: "var(--text-3)", fontSize: 14, minHeight: 120 }}>
              {t("Đang tải ghi chú…", "Loading notes…")}
            </div>
          ) : (
            <>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-3)", letterSpacing: 0.5, textTransform: "uppercase", marginBottom: 10 }}>
            {t("Ý chính theo mốc thời gian", "Key points by timestamp")}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 9, marginBottom: 20 }}>
            {lecture._notesLoaded && (lecture.sections?.length ?? 0) === 0 && lecture.keyPoints.length <= 1 ? (
              <div style={{ fontSize: 13, color: "var(--text-3)", padding: "8px 0" }}>
                {t("Chưa có ghi chú cấu trúc.", "No structured notes yet.")}
              </div>
            ) : (
            lecture.keyPoints.map((k: any, i: number) => (
              <div key={i} onClick={() => setCur(tbSec(k.t))} style={{ display: "flex", gap: 12, alignItems: "flex-start",
                cursor: "pointer", background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 12, padding: "12px 14px" }}>
                <Stamp onClick={() => setCur(tbSec(k.t))}>{k.t}</Stamp>
                <p style={{ margin: 0, flex: 1, fontSize: 14, lineHeight: 1.5 }}>{L(k, lang)}</p>
              </div>
            ))
            )}
          </div>
          {(lecture.sections?.length ?? 0) > 0 && (
            <>
              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-3)", letterSpacing: 0.5, textTransform: "uppercase", marginBottom: 10 }}>
                {t("Ghi chú chi tiết", "Detailed notes")}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 20 }}>
                {lecture.sections.map((sec: any, i: number) => (
                  <div key={i} style={{ background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 12, padding: "12px 14px" }}>
                    <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>{sec.heading}</div>
                    {sec.summary && <p style={{ margin: "0 0 8px", fontSize: 13.5, lineHeight: 1.55, color: "var(--text-2)" }}>{sec.summary}</p>}
                    {(sec.bullets?.length ?? 0) > 0 && (
                      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, lineHeight: 1.55, color: "var(--text-2)" }}>
                        {sec.bullets.map((b: string, j: number) => <li key={j}>{b}</li>)}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-3)", letterSpacing: 0.5, textTransform: "uppercase", marginBottom: 10 }}>
            {t("Ghi chú của bạn", "Your notes")}
          </div>
          <textarea value={note} onChange={(e) => setNote(e.target.value)}
            placeholder={t("Viết ghi chú khi nghe lại bài giảng…", "Jot notes as you replay the lecture…")}
            style={{ width: "100%", minHeight: 110, resize: "vertical", fontFamily: "inherit", fontSize: 14, lineHeight: 1.6,
              color: "var(--text)", border: "1px solid var(--border)", borderRadius: 13, padding: "13px 15px", outline: "none",
              background: "var(--surface-2)", boxSizing: "border-box" }} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Sortable recording row ── */
function SortableRecordingRow({
  r,
  lang,
  selected,
  onSelect,
  onDelete,
  deleting,
  dragDisabled,
}: {
  r: Recording;
  lang: Lang;
  selected: boolean;
  onSelect: (id: string) => void;
  onDelete: (id: string, name: string) => void;
  deleting: boolean;
  dragDisabled: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: r.id, disabled: dragDisabled });

  const sttVisual = recordingSttVisual(r.sttStatus);

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.55 : 1,
        zIndex: isDragging ? 2 : undefined,
        position: "relative",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "stretch",
          gap: 6,
          borderRadius: 11,
          border: `1px solid ${selected ? "var(--primary)" : "var(--border)"}`,
          background: selected ? "var(--primary-soft)" : "var(--surface)",
          overflow: "hidden",
        }}
      >
        {!dragDisabled && (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            title="Kéo để sắp xếp"
            aria-label="Kéo để sắp xếp"
            style={{
              flexShrink: 0,
              width: 28,
              border: "none",
              background: "transparent",
              cursor: isDragging ? "grabbing" : "grab",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 0,
              color: "var(--text-3)",
              touchAction: "none",
            }}
          >
            <Icon name="list" size={14} stroke="var(--text-3)" />
          </button>
        )}
        <button
          type="button"
          onClick={() => onSelect(r.id)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 11,
            textAlign: "left",
            cursor: "pointer",
            padding: "10px 12px",
            paddingLeft: dragDisabled ? 12 : 0,
            borderRadius: 0,
            fontFamily: "inherit",
            flex: 1,
            minWidth: 0,
            border: "none",
            background: "transparent",
          }}
        >
          <Icon name={selected ? "pause" : "play"} size={15} stroke="var(--primary)" fill={selected ? "none" : "var(--primary)"} sw={selected ? 2 : 0} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {r.name}
            </div>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 11.5, color: "var(--text-3)", marginTop: 2, display: "block" }}>{r.dur}</span>
          </div>
          <RecordingSttStatusIcon visual={sttVisual} lang={lang} />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(r.id, r.name);
          }}
          disabled={deleting}
          title="Xóa bản ghi"
          aria-label="Xóa bản ghi"
          style={{
            flexShrink: 0,
            width: 32,
            border: "none",
            borderLeft: "1px solid var(--border)",
            background: "transparent",
            cursor: deleting ? "default" : "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: deleting ? 0.5 : 1,
          }}
        >
          <Icon name="close" size={14} stroke="var(--text-3)" sw={2} />
        </button>
      </div>
    </div>
  );
}

/* ── Left panel (recordings + chapters + AI) ── */
function LeftPanel({ lang, recs, backendRecs, sel, setSel, onAdd, onDeleteRecording, deletingRecordingId, onReorder, reordering, reorderBlocked, reorderBlockedReason, pipeStatus, runTranscribe, runGenerateSummary, genBusy, sttCompleteNotice, onDismissSttNotice, orderChangedNotice, onDismissOrderNotice, hasSummary }: {
  lang: Lang;
  recs: Recording[];
  backendRecs: any[];
  sel: string;
  setSel: (id: string) => void;
  onAdd: () => void;
  onDeleteRecording: (id: string, name: string) => void;
  deletingRecordingId: string | null;
  onReorder: (activeId: string, overId: string) => void;
  reordering: boolean;
  reorderBlocked: boolean;
  reorderBlockedReason?: string;
  pipeStatus: Record<PipeKey, PipeStatus>;
  runTranscribe: () => void;
  runGenerateSummary: () => void;
  genBusy: string | null;
  sttCompleteNotice: number | null;
  onDismissSttNotice: () => void;
  orderChangedNotice: boolean;
  onDismissOrderNotice: () => void;
  hasSummary: boolean;
}) {
  const t = (vi: string, en: string) => tx(lang, vi, en);
  const sumBusy = pipeStatus.summary === "running" || genBusy === "summary" || genBusy === "notes" || genBusy === "mindmap";
  const dragDisabled = reordering || recs.length < 2 || reorderBlocked;
  const sttProgress = countSttProgress(backendRecs);
  const sttRunning = pipeStatus.transcribe === "running";
  const sttEta = sttRunning ? formatEtaMinutes(estimateSttRemainingSec(backendRecs), lang) : null;
  const allTranscribed = allRecordingsTranscribed(backendRecs);
  const canSummarise = allTranscribed && pipeStatus.transcribe === "done" && !sumBusy;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    onReorder(String(active.id), String(over.id));
  };

  return (
    <div style={{ border: "1px solid var(--border)", borderRadius: 18, background: "var(--surface)", overflow: "hidden", display: "flex", flexDirection: "column" }}>
      {/* recordings */}
      <div style={{ padding: 18, borderBottom: "1px solid var(--border)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 12 }}>
          <Icon name="mic" size={17} stroke="var(--primary)" />
          <h2 style={{ fontSize: 15.5, fontWeight: 700, margin: 0 }}>{t("Bản ghi", "Recordings")}</h2>
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-3)", background: "var(--surface-2)", borderRadius: 999, padding: "1px 9px" }}>
            {recs.length}
          </span>
          <button onClick={onAdd} title={t("Thêm", "Add")} style={{ marginLeft: "auto", width: 28, height: 28, borderRadius: 8,
            border: "1px solid var(--border)", background: "var(--surface)", cursor: "pointer",
            display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon name="plus" size={15} stroke="var(--text-2)" />
          </button>
        </div>
        {recs.length > 1 && (
          <div style={{ fontSize: 11.5, color: "var(--text-3)", marginBottom: 10, lineHeight: 1.45 }}>
            {reorderBlocked && reorderBlockedReason
              ? reorderBlockedReason
              : t("Kéo thả để sắp xếp thứ tự bản ghi", "Drag to reorder recordings")}
          </div>
        )}
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={recs.map((r) => r.id)} strategy={verticalListSortingStrategy}>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, opacity: reordering ? 0.65 : 1, pointerEvents: reordering ? "none" : "auto" }}>
              {recs.map((r) => (
                <SortableRecordingRow
                  key={r.id}
                  r={r}
                  lang={lang}
                  selected={r.id === sel}
                  onSelect={setSel}
                  onDelete={onDeleteRecording}
                  deleting={deletingRecordingId === r.id}
                  dragDisabled={dragDisabled || deletingRecordingId !== null}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
        {reordering && (
          <div style={{ fontSize: 11.5, color: "var(--text-3)", marginTop: 8, display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 12, height: 12, borderRadius: "50%", border: "2px solid var(--primary-soft)", borderTopColor: "var(--primary)", animation: "tbSpin .8s linear infinite", display: "inline-block", flexShrink: 0 }} />
            {t("Đang lưu thứ tự…", "Saving order…")}
          </div>
        )}
      </div>

      {/* AI pipeline */}
      <div style={{ padding: 18 }}>
        {orderChangedNotice && (
          <div style={{
            marginBottom: 12, padding: "10px 12px", borderRadius: 12,
            background: "var(--surface-2)", border: "1px solid var(--border)",
            display: "flex", alignItems: "flex-start", gap: 8,
          }}>
            <Icon name="sparkle" size={16} stroke="var(--primary)" />
            <div style={{ flex: 1, fontSize: 12.5, lineHeight: 1.45, color: "var(--text-2)" }}>
              {t(
                "Thứ tự bản ghi đã thay đổi. Hãy bấm Tóm tắt lại. Các bài quiz đã tạo trước đó có thể không còn khớp.",
                "Recording order changed. Please re-summarise. Quizzes created earlier may no longer match.",
              )}
            </div>
            <button type="button" onClick={onDismissOrderNotice} aria-label="Dismiss" style={{
              border: "none", background: "transparent", cursor: "pointer", padding: 0, lineHeight: 0,
            }}>
              <Icon name="close" size={14} stroke="var(--text-3)" sw={2} />
            </button>
          </div>
        )}
        {sttCompleteNotice !== null && (
          <div style={{
            marginBottom: 12, padding: "10px 12px", borderRadius: 12,
            background: "var(--primary-soft)", border: "1px solid var(--primary)",
            display: "flex", alignItems: "flex-start", gap: 8,
          }}>
            <Icon name="check" size={16} stroke="var(--primary)" />
            <div style={{ flex: 1, fontSize: 12.5, lineHeight: 1.45, color: "var(--text-2)" }}>
              {t(
                `Đã chuyển văn bản xong cho tất cả ${sttCompleteNotice} bản ghi. Bạn có thể tạo tóm tắt hoặc hỏi đáp.`,
                `All ${sttCompleteNotice} recordings have been transcribed. You can summarise or start Q&A.`,
              )}
            </div>
            <button type="button" onClick={onDismissSttNotice} aria-label="Dismiss" style={{
              border: "none", background: "transparent", cursor: "pointer", padding: 0, lineHeight: 0,
            }}>
              <Icon name="close" size={14} stroke="var(--text-3)" sw={2} />
            </button>
          </div>
        )}
        {sttRunning && sttProgress.total > 0 && (
          <div style={{ fontSize: 12, color: "var(--text-3)", marginBottom: 10, lineHeight: 1.45 }}>
            {t(
              `Đang xử lý ${sttProgress.completed}/${sttProgress.total} bản ghi${sttEta ? ` · còn ${sttEta}` : ""}`,
              `Processing ${sttProgress.completed}/${sttProgress.total} recordings${sttEta ? ` · ${sttEta} left` : ""}`,
            )}
          </div>
        )}
        <div style={S_LABEL}>{t("Tiến trình AI", "AI pipeline")}</div>
        <div className="tb-left-panel-btns" style={{ display: "flex", gap: 8 }}>
          <button onClick={runTranscribe} disabled={pipeStatus.transcribe === "done" || pipeStatus.transcribe === "running"} style={BTN_GHOST}>
            {pipeStatus.transcribe === "running" ? (
              <><span style={{ width: 14, height: 14, borderRadius: "50%", border: "2px solid rgba(0,0,0,.1)", borderTopColor: "var(--primary)", animation: "tbSpin .8s linear infinite", display: "inline-block" }} />
                {sttProgress.total > 1
                  ? t(`Đang dịch (${sttProgress.completed}/${sttProgress.total})…`, `Running (${sttProgress.completed}/${sttProgress.total})…`)
                  : t("Đang dịch…", "Running…")}</>
            ) : pipeStatus.transcribe === "done" ? (
              <><Icon name="check" size={14} stroke="var(--primary)" />{t("Đã dịch", "Transcribed")}</>
            ) : (
              <><Icon name="mic" size={14} stroke="var(--text-2)" />{t("Chuyển văn bản", "Transcribe")}</>
            )}
          </button>
          <button onClick={() => canSummarise && runGenerateSummary()} disabled={!canSummarise} style={btnPrimary(sumBusy || !canSummarise)}>
            {sumBusy
              ? <><span style={{ width: 14, height: 14, borderRadius: "50%", border: "2px solid rgba(255,255,255,.4)", borderTopColor: "#fff", animation: "tbSpin .8s linear infinite" }} />{t("Đang tạo…", "Working…")}</>
              : hasSummary && allTranscribed
                ? <><Icon name="sparkle" size={14} stroke="#fff" />{t("Tóm tắt lại", "Re-summarise")}</>
                : canSummarise
                  ? <><Icon name="sparkle" size={14} stroke="#fff" />{t("Tạo tóm tắt", "Summarise")}</>
                  : <><Icon name="sparkle" size={14} stroke="#fff" />{t("Chờ STT xong", "Awaiting STT")}</>}
          </button>
        </div>
        {!allTranscribed && hasSummary && !sumBusy && (
          <div style={{ fontSize: 11.5, color: "var(--text-3)", marginTop: 8, lineHeight: 1.45 }}>
            {t(
              "Có bản ghi mới chưa dịch — hãy chạy STT trước khi tóm tắt lại.",
              "New recording(s) pending STT — transcribe before re-summarising.",
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Add Recording Modal ── */
function AddRecordingModal({ open, lang, onClose, onAdd }: {
  open: boolean; lang: Lang; onClose: () => void;
  onAdd: (file: File) => Promise<void>;
}) {
  const t = (vi: string, en: string) => tx(lang, vi, en);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const ignoreBackdropClickRef = useRef(false);

  useEffect(() => {
    if (!open) {
      setFile(null);
      setName("");
      setUploading(false);
    }
  }, [open]);

  const pick = (list: FileList | null) => {
    const f = list?.[0];
    if (!f) return;
    if (f.size > MAX_UPLOAD_BYTES) {
      alert(t(
        `Dung lượng file vượt quá ${MAX_UPLOAD_MB} MB.`,
        `File exceeds the ${MAX_UPLOAD_MB} MB limit.`,
      ));
      return;
    }
    setFile(f);
    if (!name) setName(f.name.replace(/\.[^.]+$/, ""));
  };

  const openFilePicker = () => {
    ignoreBackdropClickRef.current = true;
    inputRef.current?.click();
    const onWindowFocus = () => {
      window.removeEventListener("focus", onWindowFocus);
      setTimeout(() => { ignoreBackdropClickRef.current = false; }, 300);
    };
    window.addEventListener("focus", onWindowFocus);
  };

  const handleBackdropClick = () => {
    if (ignoreBackdropClickRef.current) return;
    onClose();
  };

  const confirm = async () => {
    const targetFile = file;
    if (!targetFile) return;

    setUploading(true);
    try {
      await onAdd(targetFile);
      onClose();
    } catch (e) {
      console.error(e);
      alert(lang === "vi" ? "Lỗi tải tệp lên." : "Error uploading file.");
    } finally {
      setUploading(false);
    }
  };

  const canAdd = !!file && !uploading;

  if (!open) return null;

  return (
    <div onClick={handleBackdropClick} style={{ position: "fixed", inset: 0, zIndex: 60, background: "oklch(0.2 0.04 286 / 0.42)",
      backdropFilter: "blur(3px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: 460, maxWidth: "100%", background: "var(--surface)", borderRadius: 22,
        border: "1px solid var(--border)", boxShadow: "0 30px 80px -20px rgba(40,20,90,0.5)", overflow: "hidden" }}>
        <input ref={inputRef} type="file" accept="audio/*" style={{ display: "none" }} onChange={(e) => { pick(e.target.files); (e.target as HTMLInputElement).value = ""; }} />
        <div style={{ display: "flex", alignItems: "center", gap: 11, padding: "18px 20px", borderBottom: "1px solid var(--border)" }}>
          <div style={{ width: 34, height: 34, borderRadius: 10, background: "var(--primary-soft)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon name="mic" size={18} stroke="var(--primary)" />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 15.5, fontWeight: 700 }}>{t("Thêm bản ghi mới", "Add a recording")}</div>
            <div style={{ fontSize: 12, color: "var(--text-3)" }}>
              {t(
                `Tải lên file âm thanh · tối đa ${MAX_UPLOAD_MB} MB`,
                `Upload an audio file · up to ${MAX_UPLOAD_MB} MB max`,
              )}
            </div>
          </div>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: 9, border: "1px solid var(--border)", background: "var(--surface)",
            cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon name="close" size={17} stroke="var(--text-2)" />
          </button>
        </div>
        <div style={{ padding: 20 }}>
          {file ? (
            <div style={{ display: "flex", alignItems: "center", gap: 12, border: "1px solid var(--border)", borderRadius: 13, padding: "13px 14px", background: "var(--surface-2)" }}>
              <TypeSquare type="audio" size={40} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{file.name}</div>
                <div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 2 }}>{(file.size / (1024 * 1024)).toFixed(2)} MB</div>
              </div>
              <button onClick={() => setFile(null)} style={GHOST_ROUND} title={t("Bỏ", "Remove")}>
                <Icon name="close" size={15} stroke="var(--text-3)" />
              </button>
            </div>
          ) : (
            <div onClick={openFilePicker}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files); }}
              style={{ border: "1.5px dashed var(--border)", borderRadius: 14, background: "var(--surface-2)", padding: "30px 20px", textAlign: "center", cursor: "pointer" }}>
              <div style={{ width: 46, height: 46, margin: "0 auto 10px", borderRadius: 13, background: "var(--surface)", border: "1px solid var(--border)",
                display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Icon name="upload" size={22} stroke="var(--primary)" />
              </div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{t("Kéo thả hoặc bấm để chọn file", "Drag & drop or click to choose")}</div>
              <div style={{ fontSize: 12.5, color: "var(--text-3)", marginTop: 4 }}>
                {t(`MP3, M4A, WAV · tối đa ${MAX_UPLOAD_MB} MB`, `MP3, M4A, WAV · up to ${MAX_UPLOAD_MB} MB max`)}
              </div>
            </div>
          )}
          <div style={{ marginTop: 16 }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-3)", display: "block", marginBottom: 7 }}>{t("Tên hiển thị", "Display name")}</label>
            <input value={name} onChange={(e) => setName(e.target.value)}
              placeholder={t("VD: Bài giảng buổi 5 — Phần 1", "e.g. Lecture 5 — Part 1")}
              style={{ width: "100%", fontFamily: "inherit", fontSize: 14, color: "var(--text)", border: "1px solid var(--border)", borderRadius: 11,
                padding: "11px 13px", outline: "none", background: "var(--surface)", boxSizing: "border-box" }} />
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, padding: "0 20px 20px" }}>
          <button onClick={onClose} disabled={uploading} style={{ border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-2)", borderRadius: 11,
            padding: "11px 18px", cursor: uploading ? "default" : "pointer", fontFamily: "inherit", fontSize: 14, fontWeight: 600 }}>{t("Huỷ", "Cancel")}</button>
          <button onClick={confirm} disabled={!canAdd} style={{ border: "none", borderRadius: 11, padding: "11px 20px",
            cursor: canAdd ? "pointer" : "not-allowed", fontFamily: "inherit", fontSize: 14, fontWeight: 700,
            color: "#fff", background: "var(--primary)", opacity: canAdd ? 1 : 0.45,
            boxShadow: canAdd ? "0 8px 18px -8px var(--primary)" : "none" }}>
            {uploading ? t("Đang tải...", "Uploading...") : t("Thêm bản ghi", "Add recording")}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Generate / empty state ── */
function TBGenerate({ lang, icon, title, desc, cta, busy, onRun, steps, disabled, disabledReason }: {
  lang: Lang; icon: string; title: string; desc: string; cta: string;
  busy: boolean; onRun: () => void; steps: { vi: string; en: string }[];
  disabled?: boolean; disabledReason?: string;
}) {
  const t = (vi: string, en: string) => tx(lang, vi, en);
  const blocked = disabled && !busy;
  return (
    <div style={{ minHeight: 420, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ maxWidth: 460, textAlign: "center", padding: 24 }}>
        <div style={{ width: 72, height: 72, margin: "0 auto 22px", borderRadius: 20,
          background: "var(--primary-soft)", display: "flex", alignItems: "center", justifyContent: "center", position: "relative" }}>
          {busy
            ? <span style={{ width: 30, height: 30, borderRadius: "50%", border: "3px solid var(--surface)", borderTopColor: "var(--primary)", animation: "tbSpin .8s linear infinite", display: "inline-block" }} />
            : <Icon name={icon} size={32} stroke="var(--primary)" />}
        </div>
        <h2 style={{ fontSize: 20, fontWeight: 800, letterSpacing: -0.3, margin: "0 0 10px" }}>
          {busy ? t("Đang tạo…", "Generating…") : title}
        </h2>
        <p style={{ fontSize: 14.5, lineHeight: 1.65, color: "var(--text-3)", margin: "0 0 24px" }}>
          {busy
            ? t("AI đang phân tích bản ghi và dựng nội dung cho bạn.", "AI is analysing the recording and building your content.")
            : (blocked && disabledReason ? disabledReason : desc)}
        </p>
        {busy ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 9, maxWidth: 300, margin: "0 auto", textAlign: "left" }}>
            {steps.map((s, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: "var(--text-2)" }}>
                <span style={{ width: 18, height: 18, borderRadius: "50%", border: "2px solid var(--primary-soft)", borderTopColor: "var(--primary)",
                  animation: `tbSpin .8s ${i * 0.15}s linear infinite`, flexShrink: 0, display: "inline-block" }} />
                {L(s, lang)}
              </div>
            ))}
          </div>
        ) : (
          <button onClick={onRun} disabled={blocked} style={{ display: "inline-flex", alignItems: "center", gap: 9, border: "none", cursor: blocked ? "default" : "pointer",
            background: blocked ? "var(--surface-2)" : "var(--primary)", color: blocked ? "var(--text-3)" : "#fff", borderRadius: 13, padding: "13px 24px", fontFamily: "inherit", fontSize: 14.5,
            fontWeight: 700, boxShadow: blocked ? "none" : "0 10px 24px -8px var(--primary)", opacity: blocked ? 0.85 : 1 }}>
            <Icon name="sparkle" size={17} stroke={blocked ? "var(--text-3)" : "#fff"} />{cta}
          </button>
        )}
      </div>
    </div>
  );
}

/* ── Key concepts ── */
function KeyConcepts({ lang, lecture }: { lang: Lang; lecture: any }) {
  const t = (vi: string, en: string) => tx(lang, vi, en);
  const terms = lecture.terms || [];
  return (
    <div style={{ border: "1px solid var(--border)", borderRadius: 18, background: "var(--surface)", padding: "20px 24px 24px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 16 }}>
        <Icon name="bulb" size={18} stroke="var(--primary)" />
        <h2 style={{ fontSize: 12.5, fontWeight: 700, margin: 0, letterSpacing: 0.7, textTransform: "uppercase", color: "var(--text-2)" }}>
          {t("Định nghĩa khái niệm khóa", "Key concepts")}
        </h2>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
        {terms.length === 0 ? (
          <div style={{ color: "var(--text-3)", fontSize: 13 }}>{t("Không có khái niệm nào", "No concepts available")}</div>
        ) : (
          terms.map((tm: any, i: number) => (
            <div key={i} style={{ border: "1px solid var(--border)", borderRadius: 14, background: "var(--surface-2)", padding: "16px 18px" }}>
              <span style={{ display: "inline-block", fontSize: 11.5, fontWeight: 600, color: "var(--primary)", background: "var(--primary-soft)",
                borderRadius: 999, padding: "3px 10px", marginBottom: 12 }}>{t("Khái niệm", "Concept")}</span>
              <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: -0.2, marginBottom: 7 }}>{L(tm.term, lang)}</div>
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: "var(--text-2)" }}>{L(tm.def, lang)}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

const NOTE_COLORS = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6"];

type SummarySection = { heading: string; body: string; bullets: string[] };

function parseSummaryMarkdown(text: string): { title: string; sections: SummarySection[] } {
  const lines = text.split("\n");
  let title = "";
  let current: SummarySection | null = null;
  const sections: SummarySection[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    if (line.startsWith("# ")) {
      title = line.slice(2).trim();
      continue;
    }
    if (line.startsWith("## ")) {
      if (current) sections.push(current);
      current = { heading: line.slice(3).trim(), body: "", bullets: [] };
      continue;
    }
    if (line.startsWith("- ") && current) {
      current.bullets.push(line.slice(2).trim());
      continue;
    }
    if (current) {
      current.body += (current.body ? " " : "") + line;
    }
  }
  if (current) sections.push(current);
  return { title, sections };
}

function renderInlineText(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**")
      ? <strong key={i} style={{ color: "var(--text)", fontWeight: 700 }}>{part.slice(2, -2)}</strong>
      : part,
  );
}

/* ── Tab: Summary ── */
function TabSummary({ lang, lecture }: { lang: Lang; lecture: any }) {
  const t = (vi: string, en: string) => tx(lang, vi, en);
  const raw = L(lecture.summary, lang);
  const { title, sections } = raw ? parseSummaryMarkdown(raw) : { title: "", sections: [] };

  return (
    <div style={{ maxWidth: 860, margin: "0 auto", display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ border: "1px solid var(--border)", borderRadius: 18, background: "var(--surface)", padding: "22px 24px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: sections.length > 0 ? 20 : 14 }}>
          <Icon name="sparkle" size={18} stroke="var(--primary)" />
          <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>
            {title || t("Tóm tắt bài giảng", "Lecture summary")}
          </h2>
        </div>

        {!raw ? (
          <p style={{ margin: 0, fontSize: 14, color: "var(--text-3)" }}>
            {t("Chưa có tóm tắt.", "No summary yet.")}
          </p>
        ) : sections.length === 0 ? (
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.7, color: "var(--text-2)", whiteSpace: "pre-wrap" }}>{raw}</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {sections.map((sec, i) => {
              const accent = NOTE_COLORS[i % NOTE_COLORS.length];
              return (
                <div key={i} style={{ borderRadius: 14, background: "var(--surface-2)", overflow: "hidden", border: "1px solid var(--border)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderBottom: "1px solid var(--border)", background: `${accent}0d` }}>
                    <div style={{ width: 4, height: 18, borderRadius: 2, background: accent, flexShrink: 0 }} />
                    <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "var(--text)" }}>{sec.heading}</h3>
                  </div>
                  <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
                    {sec.body && (
                      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.65, color: "var(--text-2)" }}>
                        {renderInlineText(sec.body)}
                      </p>
                    )}
                    {sec.bullets.length > 0 && (
                      <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
                        {sec.bullets.map((b, j) => (
                          <li key={j} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                            <span style={{ marginTop: 6, width: 6, height: 6, borderRadius: "50%", background: accent, flexShrink: 0 }} />
                            <span style={{ fontSize: 14, lineHeight: 1.6, color: "var(--text-2)" }}>{renderInlineText(b)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <KeyConcepts lang={lang} lecture={lecture} />
    </div>
  );
}

/* ── Tab: Mindmap & Notes ── */
function TabMindmap({ lang, lecture, mindmapGenerating }: { lang: Lang; lecture: any; mindmapGenerating?: boolean }) {
  const t = (vi: string, en: string) => tx(lang, vi, en);
  const sections = lecture.sections || [];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ border: "1px solid var(--border)", borderRadius: 18, background: "var(--surface)", padding: "22px 24px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 12 }}>
          <Icon name="map" size={18} stroke="var(--primary)" />
          <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>{t("Sơ đồ tư duy", "Mindmap")}</h2>
        </div>
        <div style={{ overflowX: "auto" }}>
          {lecture.enrichedMindmap
            ? <MindmapFlow data={lecture.enrichedMindmap} />
            : lecture.mindmap
              ? <MindmapView lang={lang} mindmap={lecture.mindmap} compact />
              : mindmapGenerating
                ? <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "20px 0", color: "var(--text-3)" }}>
                    <span style={{ width: 20, height: 20, borderRadius: "50%", border: "2.5px solid var(--primary-soft)", borderTopColor: "var(--primary)", animation: "tbSpin .8s linear infinite", display: "inline-block", flexShrink: 0 }} />
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Đang tạo sơ đồ tư duy…", "Generating mindmap…")}</span>
                  </div>
                : <p style={{ margin: 0, fontSize: 14, color: "var(--text-3)" }}>{t("Chưa có sơ đồ tư duy.", "No mindmap yet.")}</p>}
        </div>
      </div>
      <div style={{ border: "1px solid var(--border)", borderRadius: 18, background: "var(--surface)", padding: "22px 24px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 20 }}>
          <Icon name="doc" size={18} stroke="var(--primary)" />
          <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>{t("Ghi chú bài giảng", "Lecture notes")}</h2>
        </div>
        {sections.length === 0 ? (
          <p style={{ margin: 0, fontSize: 14, color: "var(--text-3)" }}>{t("Chưa có ghi chú.", "No notes yet.")}</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {sections.map((sec: any, i: number) => {
              const accent = NOTE_COLORS[i % NOTE_COLORS.length];
              const bullets: string[] = sec.bullets || [];
              const examples: string[] = sec.examples || [];
              const keyTerms: string[] = sec.key_terms || [];
              return (
                <div key={i} style={{ borderRadius: 14, background: "var(--surface-2)", overflow: "hidden", border: "1px solid var(--border)" }}>
                  {/* Section header */}
                  <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 18px", borderBottom: "1px solid var(--border)", background: `${accent}0d` }}>
                    <div style={{ width: 4, height: 20, borderRadius: 2, background: accent, flexShrink: 0 }} />
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--text)" }}>{sec.heading}</h3>
                  </div>
                  <div style={{ padding: "14px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
                    {/* Summary */}
                    {sec.summary && (
                      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.65, color: "var(--text-2)" }}>{sec.summary}</p>
                    )}
                    {/* Bullets */}
                    {bullets.length > 0 && (
                      <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 7 }}>
                        {bullets.map((b: string, j: number) => (
                          <li key={j} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                            <span style={{ marginTop: 5, width: 6, height: 6, borderRadius: "50%", background: accent, flexShrink: 0 }} />
                            <span style={{ fontSize: 14, lineHeight: 1.6, color: "var(--text-2)" }}>{b}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {/* Examples */}
                    {examples.length > 0 && (
                      <div style={{ borderRadius: 8, background: "var(--surface-3, #f3f4f6)", padding: "10px 14px", display: "flex", flexDirection: "column", gap: 5 }}>
                        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".06em", color: accent, textTransform: "uppercase" }}>{t("Ví dụ", "Examples")}</span>
                        {examples.map((ex: string, j: number) => (
                          <span key={j} style={{ fontSize: 13, color: "var(--text-2)", fontFamily: "monospace", lineHeight: 1.5 }}>{ex}</span>
                        ))}
                      </div>
                    )}
                    {/* Key terms */}
                    {keyTerms.length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {keyTerms.map((term: string, j: number) => (
                          <span key={j} style={{ fontSize: 12, padding: "3px 11px", borderRadius: 999, background: `${accent}18`, color: accent, fontWeight: 600 }}>{term}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Tab: Quiz ── */
type QuizItem = {
  id: string;
  title: string;
  questions: any[];
  created_at?: string;
};

const MAX_QUIZZES_PER_LECTURE = 5;

function formatQuizDate(iso: string | undefined, lang: Lang): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString(lang === "vi" ? "vi-VN" : "en-US", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

function TabQuiz({
  lang,
  quizzes,
  onCreateQuiz,
  creating,
  ragReady,
  ragMessage,
  orderChangedNotice,
}: {
  lang: Lang;
  quizzes: QuizItem[];
  onCreateQuiz: () => void;
  creating: boolean;
  ragReady?: boolean;
  ragMessage?: string;
  orderChangedNotice?: boolean;
}) {
  const t = (vi: string, en: string) => tx(lang, vi, en);
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeQuiz = activeId ? quizzes.find((q) => q.id === activeId) : null;
  const atQuizLimit = quizzes.length >= MAX_QUIZZES_PER_LECTURE;
  const canCreate = ragReady !== false && !creating && !atQuizLimit;

  if (activeQuiz) {
    return (
      <div style={{ maxWidth: 760, margin: "0 auto" }}>
        <button
          type="button"
          onClick={() => setActiveId(null)}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            marginBottom: 16,
            border: "none",
            background: "transparent",
            color: "var(--text-2)",
            cursor: "pointer",
            fontFamily: "inherit",
            fontSize: 13,
            fontWeight: 600,
            padding: 0,
          }}
        >
          <Icon name="arrowRight" size={16} stroke="var(--text-3)" style={{ transform: "rotate(180deg)" }} />
          {t("Danh sách quiz", "Quiz list")}
        </button>
        <div
          className="tb-tab-practice"
          style={{ border: "1px solid var(--border)", borderRadius: 18, background: "var(--surface)", padding: 28 }}
        >
          <QuizView lang={lang} quiz={activeQuiz} />
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 760, margin: "0 auto" }}>
      {orderChangedNotice && (
        <div style={{
          marginBottom: 14, padding: "10px 12px", borderRadius: 12,
          background: "var(--surface-2)", border: "1px solid var(--border)",
          fontSize: 12.5, lineHeight: 1.45, color: "var(--text-2)",
        }}>
          {t(
            "Các bài quiz này được tạo trước khi đổi thứ tự bản ghi — có thể không còn khớp. Hãy tóm tắt lại rồi sinh bộ quiz mới nếu cần.",
            "These quizzes were created before the recording order changed — they may no longer match. Re-summarise and generate a new quiz if needed.",
          )}
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, gap: 12, flexWrap: "wrap" }}>
        <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-3)" }}>
          {quizzes.length} {t("bài quiz cho bài giảng này", "quizzes for this lecture")}
        </p>
        <button
          type="button"
          onClick={onCreateQuiz}
          disabled={!canCreate}
          title={
            !ragReady && ragMessage
              ? ragMessage
              : atQuizLimit
                ? t(`Tối đa ${MAX_QUIZZES_PER_LECTURE} bộ quiz / bài giảng`, `Max ${MAX_QUIZZES_PER_LECTURE} quizzes per lecture`)
                : undefined
          }
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            borderRadius: 10,
            border: "1px solid var(--border)",
            background: "var(--surface)",
            color: !canCreate ? "var(--text-3)" : "var(--primary)",
            cursor: !canCreate ? "default" : "pointer",
            fontFamily: "inherit",
            fontSize: 13,
            fontWeight: 600,
            opacity: !canCreate ? 0.7 : 1,
          }}
        >
          <Icon name="sparkle" size={14} stroke={!canCreate ? "var(--text-3)" : "var(--primary)"} />
          {creating ? t("Đang tạo…", "Creating…") : t("+ Sinh quiz mới", "+ New quiz")}
        </button>
      </div>
      {atQuizLimit && (
        <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "var(--text-3)" }}>
          {t(
            `Đã đạt giới hạn ${MAX_QUIZZES_PER_LECTURE} bộ quiz cho bài giảng này.`,
            `This lecture has reached the limit of ${MAX_QUIZZES_PER_LECTURE} quiz sets.`,
          )}
        </p>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {quizzes.map((q) => (
          <button
            key={q.id}
            type="button"
            onClick={() => setActiveId(q.id)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              width: "100%",
              textAlign: "left",
              padding: "16px 18px",
              borderRadius: 14,
              border: "1px solid var(--border)",
              background: "var(--surface)",
              cursor: "pointer",
              fontFamily: "inherit",
              transition: "border-color .15s, box-shadow .15s",
            }}
          >
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: "var(--primary-soft)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Icon name="quiz" size={20} stroke="var(--primary)" />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "var(--text)" }}>{q.title}</p>
              <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-3)" }}>
                {q.questions?.length ?? 0} {t("câu", "questions")} · {formatQuizDate(q.created_at, lang)}
              </p>
            </div>
            <Icon name="arrowRight" size={16} stroke="var(--text-3)" />
          </button>
        ))}
      </div>
    </div>
  );
}

/* ── Tab: Q&A ── */
function TabQA({
  lang,
  onJump,
  onCitationJump,
  lectureId,
  ragReadiness,
  ragLoading,
  onRetryIndex,
}: {
  lang: Lang;
  onJump: (t: string) => void;
  onCitationJump: (citation: QACitation) => void;
  lectureId: string;
  ragReadiness: RagReadiness | null;
  ragLoading?: boolean;
  onRetryIndex?: () => void;
}) {
  const t = (vi: string, en: string) => tx(lang, vi, en);
  const [msgs, setMsgs] = useState<QAMsg[]>([]);
  const [val, setVal] = useState("");
  const [typing, setTyping] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);
  const chatReady = ragIsReady(ragReadiness);

  useEffect(() => {
    if (endRef.current) endRef.current.scrollIntoView({ behavior: "smooth" });
  }, [msgs, typing]);

  useEffect(() => {
    let cancelled = false;
    setHistoryLoading(true);
    (async () => {
      try {
        const res = await apiFetch(`/api/v1/lectures/${lectureId}/chat/messages`);
        if (cancelled) return;
        const data = await res.json();
        if (cancelled || !Array.isArray(data)) return;
        setMsgs(
          data.map((m: { role: string; content: string; citations?: unknown }) => ({
            role: m.role === "user" ? "user" as const : "ai" as const,
            vi: m.content,
            en: m.content,
            citations: m.role === "assistant" ? parseQACitations(m.citations) : undefined,
          })),
        );
      } catch (err) {
        console.error(err);
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [lectureId]);

  const send = async (text: string) => {
    if (!text.trim() || !chatReady) return;
    setMsgs((m) => [...m, { role: "user", vi: text, en: text }]);
    setVal(""); setTyping(true);
    try {
      const res = await apiFetch(`/api/v1/lectures/${lectureId}/chat`, {
        method: "POST",
        body: JSON.stringify({ message: text, mode: "hybrid" }),
      });
      const data = await res.json();
      const reply = data.response || t("Không có phản hồi từ AI.", "No response from AI.");
      const citations: QACitation[] = Array.isArray(data.citations)
        ? data.citations.map((c: QACitation) => ({
            label: c.label,
            source_type: c.source_type,
            recording_id: c.recording_id,
            material_id: c.material_id,
            start_time: c.start_time,
          }))
        : [];
      setMsgs((m) => [...m, {
        role: "ai",
        vi: reply,
        en: reply,
        citations: citations.length ? citations : undefined,
      }]);
    } catch (err) {
      console.error(err);
      const errMsg = getUserMessage(
        err,
        t("Không thể gửi câu hỏi. Vui lòng thử lại.", "Could not send your question. Please try again."),
      );
      setMsgs((m) => [...m, { role: "ai", vi: errMsg, en: errMsg }]);
    } finally {
      setTyping(false);
    }
  };

  return (
    <div style={{ maxWidth: 860, margin: "0 auto", display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <RagReadinessBanner
        lang={lang}
        readiness={ragReadiness}
        loading={ragLoading}
        onRetryIndex={onRetryIndex}
      />
      {msgs.length === 0 && chatReady && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16, flexShrink: 0 }}>
          {QA_SUGGESTED.map((q, i) => (
            <button key={i} onClick={() => send(L(q, lang))} style={{ display: "inline-flex", alignItems: "center", gap: 6,
              border: "1px solid var(--border)", background: "var(--surface)", borderRadius: 999, padding: "7px 13px",
              cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600, color: "var(--text-2)" }}>
              <Icon name="sparkle" size={13} stroke="var(--primary)" />{L(q, lang)}
            </button>
          ))}
        </div>
      )}
      <div style={{ flex: 1, overflow: "auto", border: "1px solid var(--border)", borderRadius: 18, background: "var(--surface)",
        padding: 22, display: "flex", flexDirection: "column", gap: 16, minHeight: 0 }}>
        {historyLoading ? (
          <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center", color: "var(--text-3)", fontSize: 14 }}>
            {t("Đang tải lịch sử chat…", "Loading chat history…")}
          </div>
        ) : msgs.length === 0 ? (
          <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center", color: "var(--text-3)", fontSize: 14 }}>
            {t("Chưa có tin nhắn nào. Đặt câu hỏi về bài giảng bên dưới.", "No messages yet. Ask a question about the lecture below.")}
          </div>
        ) : (
          msgs.map((m, i) => m.role === "user" ? (
            <div key={i} style={{ alignSelf: "flex-end", maxWidth: "76%", background: "var(--primary)", color: "#fff",
              borderRadius: "16px 16px 4px 16px", padding: "11px 15px", fontSize: 14.5, lineHeight: 1.5, fontWeight: 500 }}>
              {L(m, lang)}
            </div>
          ) : (
            <div key={i} style={{ alignSelf: "flex-start", maxWidth: "82%", display: "flex", gap: 11 }}>
              <div style={{ width: 30, height: 30, flexShrink: 0, borderRadius: 9,
                background: "linear-gradient(135deg,var(--primary),var(--primary-2))",
                display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Icon name="sparkle" size={16} stroke="#fff" />
              </div>
              <div>
                <div style={{ background: "var(--surface-2)", borderRadius: "16px 16px 16px 4px",
                  padding: "12px 16px", fontSize: 14.5, lineHeight: 1.6, color: "var(--text-2)" }}>
                  <MarkdownRenderer content={L(m, lang)} />
                </div>
                {(m.citations?.length || m.cites?.length) ? (
                  <div style={{ display: "flex", gap: 7, marginTop: 8, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 11.5, color: "var(--text-3)", alignSelf: "center" }}>{t("Nguồn:", "Source:")}</span>
                    {m.citations?.map((c, ci) => (
                      <Stamp key={`${c.label}-${ci}`} onClick={() => onCitationJump(c)}>{c.label}</Stamp>
                    ))}
                    {!m.citations?.length && m.cites?.map((c) => (
                      <Stamp key={c} onClick={() => onJump(c)}>{c}</Stamp>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ))
        )}
        {typing && (
          <div style={{ alignSelf: "flex-start", display: "flex", gap: 11, alignItems: "center" }}>
            <div style={{ width: 30, height: 30, borderRadius: 9, background: "linear-gradient(135deg,var(--primary),var(--primary-2))",
              display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon name="sparkle" size={16} stroke="#fff" />
            </div>
            <div style={{ display: "flex", gap: 5, background: "var(--surface-2)", borderRadius: 12, padding: "13px 16px" }}>
              {[0, 1, 2].map((d) => (
                <span key={d} style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--text-3)", animation: `tbBlink 1s ${d * 0.2}s infinite` }} />
              ))}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 14, flexShrink: 0 }}>
        <input value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && chatReady && send(val)}
          placeholder={
            chatReady
              ? t("Hỏi bất kỳ điều gì về bài giảng…", "Ask anything about the lecture…")
              : t("Chưa thể hỏi đáp — xem thông báo phía trên.", "Q&A unavailable — see notice above.")
          }
          disabled={!chatReady}
          style={{ flex: 1, fontFamily: "inherit", fontSize: 14.5, color: "var(--text)", border: "1px solid var(--border)",
            borderRadius: 13, padding: "13px 16px", outline: "none", background: "var(--surface)",
            opacity: chatReady ? 1 : 0.65, cursor: chatReady ? "text" : "not-allowed" }} />
        <button onClick={() => send(val)} disabled={!chatReady || typing} style={{ flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 8,
          border: "none", background: chatReady ? "var(--primary)" : "var(--surface-2)", color: chatReady ? "#fff" : "var(--text-3)",
          borderRadius: 13, padding: "0 20px", cursor: chatReady && !typing ? "pointer" : "default",
          fontFamily: "inherit", fontSize: 14, fontWeight: 700, boxShadow: chatReady ? "0 8px 18px -8px var(--primary)" : "none",
          opacity: chatReady && !typing ? 1 : 0.7 }}>
          <Icon name="arrowRight" size={16} stroke={chatReady ? "#fff" : "var(--text-3)"} />{t("Gửi", "Send")}
        </button>
      </div>
    </div>
  );
}

/* ── Tab: Materials ── */
function MaterialRow({
  item,
  selected,
  onSelect,
  onDelete,
  deleting,
}: {
  item: MaterialItem;
  selected: boolean;
  onSelect: (id: string) => void;
  onDelete: (id: string, name: string) => void;
  deleting: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "stretch",
        borderRadius: 12,
        border: `1px solid ${selected ? "var(--primary)" : "var(--border)"}`,
        background: selected ? "var(--primary-soft)" : "var(--surface)",
        overflow: "hidden",
      }}
    >
      <button
        type="button"
        onClick={() => onSelect(item.id)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 11,
          textAlign: "left",
          cursor: "pointer",
          padding: "10px 12px",
          borderRadius: 0,
          fontFamily: "inherit",
          flex: 1,
          minWidth: 0,
          border: "none",
          background: "transparent",
        }}
      >
        <TypeSquare type={materialIconType(item.type)} size={34} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {item.name}
          </div>
          <span style={{ fontSize: 11.5, color: "var(--text-3)", marginTop: 2, display: "block" }}>
            {item.type === "link" ? "Liên kết" : "PDF"} · {formatMaterialDate(item.createdAt)}
          </span>
        </div>
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDelete(item.id, item.name);
        }}
        disabled={deleting}
        title="Xóa tài liệu"
        aria-label="Xóa tài liệu"
        style={{
          flexShrink: 0,
          width: 32,
          border: "none",
          borderLeft: "1px solid var(--border)",
          background: "transparent",
          cursor: deleting ? "default" : "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          opacity: deleting ? 0.5 : 1,
        }}
      >
        <Icon name="close" size={14} stroke="var(--text-3)" sw={2} />
      </button>
    </div>
  );
}

function TabMaterials({ lang, lectureId }: { lang: Lang; lectureId: string | null }) {
  const t = (vi: string, en: string) => tx(lang, vi, en);
  const { user } = useAuth();
  const [files, setFiles] = useState<MaterialItem[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{ id: string; name: string } | null>(null);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const fetchMaterials = async () => {
    if (!lectureId) {
      setFiles([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch(`/api/v1/lectures/${lectureId}/materials`);
      const data = await res.json();
      setFiles(Array.isArray(data) ? data.map(mapBackendMaterial) : []);
    } catch (err) {
      console.error(err);
      setLoadError(getUserMessage(err, t("Không thể tải danh sách tài liệu.", "Could not load materials.")));
      setFiles([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMaterials();
  }, [lectureId]);

  useEffect(() => {
    setSel((prev) => {
      if (prev && files.some((f) => f.id === prev)) return prev;
      return files[0]?.id ?? null;
    });
  }, [files]);

  const selected = files.find((f) => f.id === sel) ?? null;

  const uploadFiles = async (list: FileList | null) => {
    if (!lectureId || !list?.length) return;
    const arr = [...list];
    const pdfs = arr.filter((f) => f.name.toLowerCase().endsWith(".pdf"));
    if (pdfs.length < arr.length) {
      alert(t("Chỉ hỗ trợ file PDF (.pdf).", "Only PDF files (.pdf) are supported."));
    }
    if (!pdfs.length) return;

    const oversized = pdfs.filter((f) => f.size > MAX_UPLOAD_BYTES);
    if (oversized.length) {
      alert(t(
        `Một hoặc nhiều file vượt quá ${MAX_UPLOAD_MB} MB.`,
        `One or more files exceed the ${MAX_UPLOAD_MB} MB limit.`,
      ));
    }
    const allowed = pdfs.filter((f) => f.size <= MAX_UPLOAD_BYTES);
    if (!allowed.length) return;

    setUploading(true);
    try {
      for (const file of allowed) {
        const formData = new FormData();
        formData.append("file", file);
        await apiFetch(`/api/v1/lectures/${lectureId}/materials/upload`, {
          method: "POST",
          body: formData,
        });
      }
      await fetchMaterials();
    } catch (err) {
      console.error(err);
      alert(getUserMessage(err, t("Không thể tải lên tệp. Vui lòng thử lại.", "Upload failed. Please try again.")));
    } finally {
      setUploading(false);
    }
  };

  const confirmDeleteMaterial = async () => {
    if (!lectureId || !deleteConfirm) return;
    const { id } = deleteConfirm;
    setDeletingId(id);
    try {
      await apiFetch(`/api/v1/lectures/${lectureId}/materials/${id}`, { method: "DELETE" });
      setDeleteConfirm(null);
      if (sel === id) setSel(null);
      await fetchMaterials();
    } catch (err) {
      console.error(err);
      alert(getUserMessage(err, t("Không thể xóa tài liệu. Vui lòng thử lại.", "Could not delete material.")));
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownload = (item: MaterialItem) => {
    if (item.type === "link" && item.url) {
      window.open(item.url, "_blank", "noopener,noreferrer");
      return;
    }
    if (!lectureId || !user?.accessToken) return;
    const url = `${getApiBaseUrl()}/api/v1/lectures/${lectureId}/materials/${item.id}/download?token=${encodeURIComponent(user.accessToken)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const previewUrl =
    selected && selected.type === "pdf" && lectureId && user?.accessToken
      ? `${getApiBaseUrl()}/api/v1/lectures/${lectureId}/materials/${selected.id}/download?token=${encodeURIComponent(user.accessToken)}`
      : null;

  const busy = uploading || !!deletingId;

  const dropzone = (
    <div
      onClick={() => !busy && lectureId && inputRef.current?.click()}
      onDragOver={(e) => { e.preventDefault(); if (!busy) setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); if (!busy) uploadFiles(e.dataTransfer.files); }}
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        border: `1.5px dashed ${drag ? "var(--primary)" : "var(--border)"}`,
        borderRadius: 16,
        background: drag ? "var(--primary-soft)" : "var(--surface-2)",
        padding: "32px 24px",
        textAlign: "center",
        cursor: busy || !lectureId ? "default" : "pointer",
        transition: "background .15s, border-color .15s",
        opacity: busy || !lectureId ? 0.7 : 1,
        minHeight: 200,
      }}
    >
      <div style={{
        width: 46, height: 46, marginBottom: 10, borderRadius: 13,
        background: "var(--surface)", border: "1px solid var(--border)",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        <Icon name="upload" size={22} stroke="var(--primary)" />
      </div>
      <div style={{ fontSize: 14.5, fontWeight: 700 }}>
        {uploading ? t("Đang tải lên...", "Uploading...") : t("Kéo thả PDF vào đây, hoặc bấm để chọn", "Drag PDF here, or click to browse")}
      </div>
      <div style={{ fontSize: 12.5, color: "var(--text-3)", marginTop: 4 }}>
        {t(
          `Chỉ hỗ trợ file PDF (.pdf) · tối đa ${MAX_UPLOAD_MB} MB`,
          `PDF files only (.pdf) · up to ${MAX_UPLOAD_MB} MB max`,
        )}
      </div>
    </div>
  );

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        style={{ display: "none" }}
        disabled={busy || !lectureId}
        onChange={(e) => {
          uploadFiles(e.target.files);
          (e.target as HTMLInputElement).value = "";
        }}
      />
      <div
        className="tb-record-grid"
        style={{
          flex: 1,
          minHeight: 0,
          padding: 24,
          display: "grid",
          gridTemplateColumns: "320px minmax(0,1fr)",
          gap: 22,
        }}
      >
        {/* ── Left: danh sách ── */}
        <div className="tb-record-left" style={{ overflow: "auto", minHeight: 0 }}>
          <div style={{
            border: "1px solid var(--border)", borderRadius: 18, background: "var(--surface)",
            overflow: "hidden", display: "flex", flexDirection: "column",
          }}>
            <div style={{ padding: 18 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 12 }}>
                <Icon name="doc" size={17} stroke="var(--primary)" />
                <h2 style={{ fontSize: 15.5, fontWeight: 700, margin: 0 }}>{t("Tài liệu", "Materials")}</h2>
                <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-3)", background: "var(--surface-2)", borderRadius: 999, padding: "1px 9px" }}>
                  {files.length}
                </span>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={busy || !lectureId}
                  title={t("Tải lên PDF", "Upload PDF")}
                  style={{
                    marginLeft: "auto", width: 28, height: 28, borderRadius: 8,
                    border: "1px solid var(--border)", background: "var(--surface)",
                    cursor: busy || !lectureId ? "default" : "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    opacity: busy || !lectureId ? 0.6 : 1,
                  }}
                >
                  <Icon name="plus" size={15} stroke="var(--text-2)" />
                </button>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--text-3)", marginBottom: 12 }}>
                {t(`PDF · tối đa ${MAX_UPLOAD_MB} MB`, `PDF · up to ${MAX_UPLOAD_MB} MB max`)}
              </div>
              {loading ? (
                <div style={{ fontSize: 13, color: "var(--text-3)", padding: "12px 0" }}>
                  {t("Đang tải...", "Loading...")}
                </div>
              ) : loadError ? (
                <div style={{ fontSize: 13, color: "var(--text-3)" }}>
                  <div style={{ marginBottom: 10 }}>{loadError}</div>
                  <button
                    type="button"
                    onClick={fetchMaterials}
                    style={{
                      border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-2)",
                      borderRadius: 9, padding: "6px 12px", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600,
                    }}
                  >
                    {t("Thử lại", "Retry")}
                  </button>
                </div>
              ) : files.length === 0 ? (
                <div style={{ fontSize: 13, color: "var(--text-3)", lineHeight: 1.5 }}>
                  {t("Chưa có tài liệu. Tải PDF ở khung bên phải.", "No materials yet. Upload a PDF on the right.")}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, opacity: deletingId ? 0.65 : 1 }}>
                  {files.map((f) => (
                    <MaterialRow
                      key={f.id}
                      item={f}
                      selected={f.id === sel}
                      onSelect={setSel}
                      onDelete={(id, name) => setDeleteConfirm({ id, name })}
                      deleting={deletingId === f.id}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── Right: preview / upload ── */}
        <div className="tb-transcript-col" style={{ display: "flex", flexDirection: "column", gap: 0, minHeight: 0 }}>
          <div style={{
            flex: 1, minHeight: 0, display: "flex", flexDirection: "column",
            border: "1px solid var(--border)", borderRadius: 18, background: "var(--surface)", overflow: "hidden",
          }}>
            {loading ? (
              <TabLoading label={t("Đang tải tài liệu…", "Loading materials…")} />
            ) : loadError ? (
              <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 24, color: "var(--text-3)", fontSize: 14 }}>
                {loadError}
              </div>
            ) : !selected ? (
              dropzone
            ) : (
              <>
                <div style={{
                  padding: "16px 18px", borderBottom: "1px solid var(--border)",
                  flexShrink: 0,
                }}>
                  <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.3, wordBreak: "break-word" }}>
                    {selected.name}
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--text-3)", marginTop: 4 }}>
                    {selected.type === "link" ? t("Liên kết", "Link") : "PDF"} · {formatMaterialDate(selected.createdAt)}
                  </div>
                </div>
                <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", padding: 12, background: "var(--surface-2)" }}>
                  {selected.type === "link" ? (
                    <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, padding: 24 }}>
                      <TypeSquare type="doc" size={56} />
                      <div style={{ fontSize: 14, color: "var(--text-3)", textAlign: "center", wordBreak: "break-all" }}>{selected.url}</div>
                      <button
                        type="button"
                        onClick={() => handleDownload(selected)}
                        style={{
                          border: "none", background: "var(--primary)", color: "#fff",
                          borderRadius: 11, padding: "10px 18px", cursor: "pointer", fontFamily: "inherit", fontSize: 13.5, fontWeight: 700,
                        }}
                      >
                        {t("Mở liên kết", "Open link")}
                      </button>
                    </div>
                  ) : previewUrl ? (
                    <iframe
                      key={selected.id}
                      src={previewUrl}
                      title={selected.name}
                      style={{ flex: 1, width: "100%", minHeight: 0, border: "none", borderRadius: 12, background: "#fff" }}
                    />
                  ) : null}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={!!deleteConfirm}
        title={t("Xóa tài liệu", "Delete material")}
        message={
          deleteConfirm ? (
            <>
              {t("Xóa tài liệu", "Delete")}{" "}
              <strong style={{ fontWeight: 700, color: "var(--text)" }}>{deleteConfirm.name}</strong>?
              <br />
              <br />
              {t("Tệp sẽ bị xóa vĩnh viễn.", "This file will be permanently deleted.")}
            </>
          ) : null
        }
        busy={!!deletingId}
        onCancel={() => !deletingId && setDeleteConfirm(null)}
        onConfirm={confirmDeleteMaterial}
      />
    </>
  );
}

/* ── Gen config ── */
const GEN_CFG = {
  summary: {
    icon: "sparkle",
    cta: { vi: "Tạo tóm tắt & Mindmap", en: "Generate summary & mindmap" },
    title: { vi: "Chưa tạo nội dung AI", en: "AI content not generated" },
    desc: { vi: "AI sẽ đọc transcript và tạo tóm tắt, khái niệm chính, ghi chú và sơ đồ tư duy cho bài giảng.", en: "AI will read the transcript and build a summary, key concepts, notes and mindmap." },
    steps: [{ vi: "Phân tích transcript", en: "Analysing transcript" }, { vi: "Trích xuất khái niệm", en: "Extracting concepts" }, { vi: "Dựng ghi chú & mindmap", en: "Building notes & mindmap" }],
  },
  mindmap: {
    icon: "map",
    cta: { vi: "Tạo sơ đồ & ghi chú", en: "Generate mindmap & notes" },
    title: { vi: "Chưa có sơ đồ tư duy", en: "No mindmap yet" },
    desc: { vi: "Chạy lại Generate để AI tạo sơ đồ tư duy phân cấp và ghi chú chi tiết từ nội dung bài giảng.", en: "Run Generate again so AI can build a hierarchical mindmap and detailed notes from your lecture." },
    steps: [{ vi: "Phân tích transcript", en: "Analysing transcript" }, { vi: "Trích xuất khái niệm", en: "Extracting concepts" }, { vi: "Dựng ghi chú & mindmap", en: "Building notes & mindmap" }],
  },
  practice: {
    icon: "quiz",
    cta: { vi: "Tạo bài quiz", en: "Generate quiz" },
    title: { vi: "Chưa có bài quiz", en: "No quiz yet" },
    desc: { vi: "Sinh bộ câu hỏi trắc nghiệm tự động từ nội dung bài giảng để tự kiểm tra kiến thức.", en: "Auto-generate multiple-choice questions from the lecture to test your knowledge." },
    steps: [{ vi: "Lập chỉ mục nội dung", en: "Indexing content" }, { vi: "Truy xuất ngữ cảnh", en: "Retrieving context" }, { vi: "Sinh câu hỏi quiz", en: "Generating quiz" }],
  },
};

/* ── Shared style constants ── */
const S_LABEL: React.CSSProperties = { fontSize: 11.5, fontWeight: 700, color: "var(--text-3)", letterSpacing: 0.7, textTransform: "uppercase", marginBottom: 12 };
const BTN_GHOST: React.CSSProperties = { flex: 1, minWidth: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-2)", borderRadius: 11, padding: "11px 10px", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600, whiteSpace: "nowrap" };
const btnPrimary = (busy: boolean): React.CSSProperties => ({ flex: 1, minWidth: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, border: "none", background: "var(--primary)", color: "#fff", borderRadius: 11, padding: "11px 10px", cursor: busy ? "default" : "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap", boxShadow: "0 8px 18px -8px var(--primary)", opacity: busy ? 0.8 : 1 });

/* ════════════════════ Main ════════════════════ */
type DeleteConfirmState =
  | { type: "lecture"; title: string }
  | { type: "recording"; id: string; name: string; transcribeRunning: boolean };

type ReorderConfirmState = { activeId: string; overId: string };

export default function LectureDetail() {
  const lang: Lang = "vi";
  const [tab, setTab] = useState("record");
  const { user } = useAuth();
  const router = useRouter();
  const params = useParams();
  const lectureId = params?.slug as string;
  const t = (vi: string, en: string) => tx(lang, vi, en);

  const [lecture, setLecture] = useState<any>({
    title: { vi: "", en: "" },
    meta: { date: { vi: "", en: "" } },
    course: { vi: "", en: "" },
    summary: { vi: "", en: "" },
    keyPoints: [],
    sections: [],
    terms: [],
    quizzes: [],
    mindmap: null
  });

  const [recs, setRecs] = useState<Recording[]>([]);
  const [backendRecs, setBackendRecs] = useState<any[]>([]);
  const [sttCompleteNotice, setSttCompleteNotice] = useState<number | null>(null);
  const [orderChangedNotice, setOrderChangedNotice] = useState(false);
  const [reorderConfirm, setReorderConfirm] = useState<ReorderConfirmState | null>(null);
  const [sel, setSel] = useState("");
  const [reordering, setReordering] = useState(false);
  const [deletingRecordingId, setDeletingRecordingId] = useState<string | null>(null);
  const [deletingLecture, setDeletingLecture] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirmState | null>(null);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [vol, setVol] = useState(0.7);
  const [addOpen, setAddOpen] = useState(false);
  const [gen, setGen] = useState({ summary: false, practice: false });
  const [genBusy, setGenBusy] = useState<string | null>(null);
  const [ragReadiness, setRagReadiness] = useState<RagReadiness | null>(null);
  const [ragReadinessLoading, setRagReadinessLoading] = useState(false);
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [transcriptLoading, setTranscriptLoading] = useState(false);
  const [aiTabLoading, setAiTabLoading] = useState<AiTabKey | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [hasSummary, setHasSummary] = useState(false);
  const [pipeStatus, setPipeStatus] = useState<Record<PipeKey, PipeStatus>>({
    upload: "ready",
    transcribe: "pending",
    summary: "pending",
    study: "pending",
  });

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const aiTabLoadedRef = useRef<Record<AiTabKey, boolean>>({
    summary: false,
    mindmap: false,
    practice: false,
  });
  const aiTabFetchingRef = useRef<Record<AiTabKey, boolean>>({
    summary: false,
    mindmap: false,
    practice: false,
  });
  const hasSummaryRef = useRef(false);
  const sttStartedRef = useRef(false);
  const prevAllTranscribedRef = useRef(false);
  const pendingSeekRef = useRef<number | null>(null);
  const transcriptCacheRef = useRef<Record<string, TranscriptLine[]>>({});
  const lectureDataRef = useRef(lecture);
  lectureDataRef.current = lecture;

  const rec = recs.find((r) => r.id === sel) ?? recs[0];
  const [realDur, setRealDur] = useState(0);
  const dur = realDur || (rec ? tbSec(rec.dur) : 0);

  const fetchTranscriptForRecording = async (
    lectureRef: string,
    recordingId: string,
    force = false,
    updateDisplay = true,
  ) => {
    if (!recordingId) return;

    if (!force && transcriptCacheRef.current[recordingId]) {
      if (updateDisplay) setTranscript(transcriptCacheRef.current[recordingId]);
      return;
    }

    if (updateDisplay) setTranscriptLoading(true);
    try {
      const tRes = await apiFetch(
        `/api/v1/lectures/${lectureRef}/transcript?recording_id=${recordingId}`,
      );
      if (tRes.ok) {
        const tData = await tRes.json();
        const lines = mapTranscriptSegments(tData.segments);
        transcriptCacheRef.current[recordingId] = lines;
        if (updateDisplay) setTranscript(lines);
      }
    } catch (err) {
      console.error("Error fetching transcript:", err);
    } finally {
      if (updateDisplay) setTranscriptLoading(false);
    }
  };

  const fetchKnowledgePanelData = useCallback(async () => {
    if (!lectureId || lectureDataRef.current._notesLoaded) return;

    try {
      const notesRes = await apiFetch(`/api/v1/lectures/${lectureId}/notes`);
      let sections: any[] = [];
      if (notesRes.ok) {
        const nData = await notesRes.json();
        sections = normalizeStructuredNotes(nData.structured_notes);
      }

      const kpFromNotes = sections.map((sec: any, idx: number) => ({
        t: `${String(Math.floor(idx * 5)).padStart(2, "0")}:00`,
        vi: sectionKeyPointText(sec),
        en: sectionKeyPointText(sec),
      }));

      let keyPoints = kpFromNotes;
      if (keyPoints.length === 0) {
        const summaryRes = await apiFetch(`/api/v1/lectures/${lectureId}/summary`);
        if (summaryRes.ok) {
          const sData = await summaryRes.json();
          const keyConceptsList: any[] = sData.key_concepts || [];
          keyPoints = keyConceptsList.map((item: any, idx: number) => ({
            t: `${String(Math.floor(idx * 5)).padStart(2, "0")}:00`,
            vi: item.description ? `${item.concept}: ${item.description}` : item.concept,
            en: item.description ? `${item.concept}: ${item.description}` : item.concept,
          }));
        }
      }

      setLecture((prev: any) => ({
        ...prev,
        sections,
        _notesLoaded: true,
        keyPoints: keyPoints.length > 0 ? keyPoints : prev.keyPoints,
      }));
    } catch (err) {
      console.error("Error fetching knowledge panel notes:", err);
    }
  }, [lectureId]);

  const fetchSummaryTabData = async (lectureRef: string) => {
    if (aiTabFetchingRef.current.summary) return;
    aiTabFetchingRef.current.summary = true;
    setAiTabLoading("summary");

    let ok = false;
    try {
      const [summaryRes, notesRes] = await Promise.all([
        apiFetch(`/api/v1/lectures/${lectureRef}/summary`),
        apiFetch(`/api/v1/lectures/${lectureRef}/notes`),
      ]);
      const sData = await summaryRes.json();
      const nData = await notesRes.json();

      const summaryText: string = sData.summary || "";
      const keyConceptsList: any[] = sData.key_concepts || [];
      const kpFromConcepts = keyConceptsList.map((item: any, idx: number) => ({
        t: `${String(Math.floor(idx * 5)).padStart(2, "0")}:00`,
        vi: item.description ? `${item.concept}: ${item.description}` : item.concept,
        en: item.description ? `${item.concept}: ${item.description}` : item.concept,
      }));
      const sections = normalizeStructuredNotes(nData.structured_notes);
      const kpFromNotes = sections.map((sec: any, idx: number) => ({
        t: `${String(Math.floor(idx * 5)).padStart(2, "0")}:00`,
        vi: sectionKeyPointText(sec),
        en: sectionKeyPointText(sec),
      }));

      setLecture((prev: any) => ({
        ...prev,
        summary: { vi: summaryText, en: summaryText },
        terms: keyConceptsList.map((item: any) => ({
          term: { vi: item.concept, en: item.concept },
          def: { vi: item.description, en: item.description },
        })),
        sections,
        _notesLoaded: true,
        _summaryFetched: true,
        keyPoints: kpFromNotes.length > 0
          ? kpFromNotes
          : kpFromConcepts.length > 0
            ? kpFromConcepts
            : prev.keyPoints,
      }));
      setGen((prev) => ({ ...prev, summary: true }));
      ok = true;
    } catch (err) {
      console.error("Error fetching summary tab data:", err);
    } finally {
      if (ok) aiTabLoadedRef.current.summary = true;
      aiTabFetchingRef.current.summary = false;
      setAiTabLoading((cur) => (cur === "summary" ? null : cur));
      if (!ok) {
        setLecture((prev: any) => ({ ...prev, _summaryFetched: true }));
      }
    }
  };

  const fetchMindmapTabData = async (lectureRef: string) => {
    if (aiTabFetchingRef.current.mindmap) return;
    aiTabFetchingRef.current.mindmap = true;
    setAiTabLoading("mindmap");

    let ok = false;
    try {
      const r = await apiFetch(`/api/v1/lectures/${lectureRef}/concept_map`);
      const cData = await r.json();
      let mindmapData = null;
      let enrichedMindmap: MindmapEnriched | null = null;
      if (cData.map_version === 2) {
        enrichedMindmap = cData.concept_map as MindmapEnriched;
      } else {
        mindmapData = convertConceptMapToMindmap(cData.concept_map);
      }
      setLecture((prev: any) => ({
        ...prev,
        mindmap: mindmapData,
        enrichedMindmap,
        _mindmapFetched: true,
      }));
      ok = true;
    } catch (err) {
      console.error("Error fetching mindmap tab data:", err);
    } finally {
      if (ok) aiTabLoadedRef.current.mindmap = true;
      aiTabFetchingRef.current.mindmap = false;
      setAiTabLoading((cur) => (cur === "mindmap" ? null : cur));
      if (!ok) {
        setLecture((prev: any) => ({ ...prev, _mindmapFetched: true }));
      }
    }
  };

  const fetchPracticeTabData = async (lectureRef: string) => {
    if (aiTabFetchingRef.current.practice) return;
    aiTabFetchingRef.current.practice = true;
    setAiTabLoading("practice");

    try {
      const r = await apiFetch(`/api/v1/lectures/${lectureRef}/quizzes`);
      const qData = await r.json();
      if (Array.isArray(qData) && qData.length > 0) {
        setLecture((prev: any) => ({ ...prev, quizzes: qData, _practiceFetched: true }));
        setGen((prev) => ({ ...prev, practice: true }));
      } else {
        setLecture((prev: any) => ({ ...prev, quizzes: [], _practiceFetched: true }));
      }
    } catch (err) {
      console.error("Error fetching practice tab data:", err);
    } finally {
      aiTabFetchingRef.current.practice = false;
      setAiTabLoading((cur) => (cur === "practice" ? null : cur));
      setLecture((prev: any) => (prev._practiceFetched ? prev : { ...prev, _practiceFetched: true }));
    }
  };

  const refreshRagReadiness = useCallback(async (lectureRef: string, mode = "hybrid") => {
    setRagReadinessLoading(true);
    try {
      const data = await fetchRagReadinessApi(lectureRef, mode);
      if (data) setRagReadiness(data);
      return data;
    } finally {
      setRagReadinessLoading(false);
    }
  }, []);

  const runLectureIndex = async () => {
    try {
      await apiFetch(`/api/v1/lectures/${lectureId}/index`, { method: "POST" });
      await refreshRagReadiness(lectureId);
      return true;
    } catch (err) {
      console.error(err);
      alert(getUserMessage(
        err,
        lang === "vi" ? "Không thể lập chỉ mục nội dung. Vui lòng thử lại." : "Could not index content. Please try again.",
      ));
      return false;
    }
  };

  const handleRetryIndex = async () => {
    setGenBusy("index");
    try {
      await runLectureIndex();
    } finally {
      setGenBusy(null);
    }
  };

  const handleTabChange = useCallback((nextTab: string) => {
    setTab(nextTab);
    if (!lectureId || loading) return;

    const lec = lectureDataRef.current;
    if (nextTab === "summary" && !lec._summaryFetched) {
      fetchSummaryTabData(lectureId);
    } else if (nextTab === "mindmap" && !lec._mindmapFetched) {
      fetchMindmapTabData(lectureId);
    } else if (nextTab === "practice") {
      refreshRagReadiness(lectureId);
      if (!lec._practiceFetched) fetchPracticeTabData(lectureId);
    } else if (nextTab === "qa") {
      refreshRagReadiness(lectureId);
    }
  }, [lectureId, loading, refreshRagReadiness]);

  const applyCoreData = (
    detail: any,
    nextBackendRecs: any[],
    mappedRecs: Recording[],
    resetLecture: boolean,
  ) => {
    const allDone = allRecordingsTranscribed(nextBackendRecs);
    if (sttStartedRef.current && allDone && !prevAllTranscribedRef.current && nextBackendRecs.length > 0) {
      setSttCompleteNotice(nextBackendRecs.length);
    }
    prevAllTranscribedRef.current = allDone;

    setBackendRecs(nextBackendRecs);
    setRecs(mappedRecs);
    setSel((prev) => {
      if (prev && mappedRecs.some((r) => r.id === prev)) return prev;
      return mappedRecs[0]?.id || "";
    });
    setPipeStatus(computePipeStatus(detail, nextBackendRecs, mappedRecs));

    hasSummaryRef.current = !!detail.has_summary;
    setHasSummary(!!detail.has_summary);
    setGen((prev) => ({
      summary: prev.summary || !!detail.has_summary,
      practice: prev.practice,
    }));

    if (resetLecture) {
      const base = buildLectureBase(detail, nextBackendRecs);
      setLecture((prev: any) => ({
        ...base,
        summary: prev.summary?.vi ? prev.summary : base.summary,
        sections: prev.sections?.length ? prev.sections : base.sections,
        keyPoints: prev._notesLoaded ? prev.keyPoints : (prev.keyPoints?.length > 1 ? prev.keyPoints : base.keyPoints),
        terms: prev.terms?.length ? prev.terms : base.terms,
        quizzes: prev.quizzes?.length ? prev.quizzes : base.quizzes,
        mindmap: prev.mindmap ?? base.mindmap,
        enrichedMindmap: prev.enrichedMindmap ?? base.enrichedMindmap,
        _notesLoaded: prev._notesLoaded,
        _summaryFetched: prev._summaryFetched,
        _mindmapFetched: prev._mindmapFetched,
        _practiceFetched: prev._practiceFetched,
      }));
    } else {
      const base = buildLectureBase(detail, nextBackendRecs);
      setLecture((prev: any) => ({
        ...prev,
        title: base.title,
        meta: base.meta,
      }));
    }
  };

  const fetchCore = async (lectureRef: string, resetLecture = false) => {
    const [detailRes, recsRes] = await Promise.all([
      apiFetch(`/api/v1/lectures/${lectureRef}`),
      apiFetch(`/api/v1/lectures/${lectureRef}/recordings`),
    ]);
    const detail = await detailRes.json();
    const backendRecs = await recsRes.json();
    const mappedRecs = mapBackendRecs(backendRecs);

    applyCoreData(detail, backendRecs, mappedRecs, resetLecture);

    return { detail, backendRecs, mappedRecs };
  };

  const refreshCompletedTranscripts = async (
    lectureRef: string,
    mappedRecs: Recording[],
    activeSel: string,
    force = false,
  ) => {
    for (const rec of mappedRecs) {
      if (shouldFetchTranscriptForRecording(rec)) {
        await fetchTranscriptForRecording(lectureRef, rec.id, force, false);
      }
    }
    const displayId = mappedRecs.some((r) => r.id === activeSel) ? activeSel : mappedRecs[0]?.id;
    if (displayId && transcriptCacheRef.current[displayId]) {
      setTranscript(transcriptCacheRef.current[displayId]);
    }
  };

  const refreshRecordData = async (lectureRef: string, recordingId?: string) => {
    const result = await fetchCore(lectureRef, false);
    const activeSel = recordingId
      ?? (result.mappedRecs.some((r) => r.id === sel) ? sel : result.mappedRecs[0]?.id ?? "");
    if (result.mappedRecs.length === 0) {
      setTranscript([]);
      return;
    }
    await refreshCompletedTranscripts(lectureRef, result.mappedRecs, activeSel, true);
  };

  const pollPipeline = async (lectureRef: string) => {
    const result = await fetchCore(lectureRef, false);
    const activeSel = result.mappedRecs.some((r) => r.id === sel) ? sel : result.mappedRecs[0]?.id ?? "";
    if (result.mappedRecs.length === 0) {
      setTranscript([]);
      return;
    }
    await refreshCompletedTranscripts(lectureRef, result.mappedRecs, activeSel, true);
  };

  useEffect(() => {
    if (!lectureId) return;
    aiTabLoadedRef.current = { summary: false, mindmap: false, practice: false };
    aiTabFetchingRef.current = { summary: false, mindmap: false, practice: false };
    hasSummaryRef.current = false;
    sttStartedRef.current = false;
    prevAllTranscribedRef.current = false;
    setSttCompleteNotice(null);
    setOrderChangedNotice(false);
    setReorderConfirm(null);
    transcriptCacheRef.current = {};
    setAiTabLoading(null);
    setTranscript([]);
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const recsP = apiFetch(`/api/v1/lectures/${lectureId}/recordings`);

        const detailRes = await apiFetch(`/api/v1/lectures/${lectureId}`);
        const detail = await detailRes.json();

        applyCoreData(detail, [], [], true);
        setLoading(false);

        const recsRes = await recsP;
        const backendRecs = await recsRes.json();
        const mappedRecs = mapBackendRecs(backendRecs);
        applyCoreData(detail, backendRecs, mappedRecs, false);
      } catch (err: unknown) {
        console.error(err);
        setError(getUserMessage(
          err,
          lang === "vi" ? "Không thể tải bài giảng. Vui lòng thử lại." : "Could not load lecture. Please try again.",
        ));
        setLoading(false);
      }
    })();
  }, [lectureId]);

  useEffect(() => {
    if (!lectureId || !sel || loading) return;
    const rec = recs.find((r) => r.id === sel);
    if (!shouldFetchTranscriptForRecording(rec)) return;
    fetchTranscriptForRecording(lectureId, sel);
  }, [sel, lectureId, loading, recs]);

  useEffect(() => {
    setCur(0);
    setPlaying(false);
    setRealDur(0);
  }, [sel]);

  useEffect(() => {
    if (!lectureId) return;
    const isRunning = pipeStatus.transcribe === "running"
      || (genBusy !== null
        && genBusy !== "notes"
        && genBusy !== "mindmap"
        && genBusy !== "summary"
        && genBusy !== "practice"
        && genBusy !== "index");
    if (!isRunning) return;

    const interval = setInterval(() => {
      pollPipeline(lectureId).catch(console.error);
    }, 3000);

    return () => clearInterval(interval);
  }, [lectureId, pipeStatus.transcribe, genBusy]);

  useEffect(() => {
    if (!lectureId || ragReadiness?.status !== "indexing") return;
    if (tab !== "qa" && tab !== "practice") return;
    const interval = setInterval(() => {
      refreshRagReadiness(lectureId).catch(console.error);
    }, RAG_POLL_MS);
    return () => clearInterval(interval);
  }, [lectureId, ragReadiness?.status, tab, refreshRagReadiness]);

  useEffect(() => {
    if (!audioRef.current) return;
    if (playing) {
      audioRef.current.play().catch((err) => {
        console.error("Playback failed:", err);
        setPlaying(false);
      });
    } else {
      audioRef.current.pause();
    }
  }, [playing, sel]);

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.volume = vol;
  }, [vol]);

  const handleSeek = (newTime: number) => {
    setCur(newTime);
    if (audioRef.current) {
      audioRef.current.currentTime = newTime;
    }
  };

  const runTranscribe = async () => {
    sttStartedRef.current = true;
    setSttCompleteNotice(null);
    setPipeStatus(prev => ({ ...prev, transcribe: "running" }));
    try {
      await apiFetch(`/api/v1/lectures/${lectureId}/transcribe`, {
        method: "POST",
        body: JSON.stringify({ recording_ids: null })
      });
      await refreshRecordData(lectureId, sel);
    } catch (err) {
      console.error(err);
      alert(getUserMessage(
        err,
        lang === "vi" ? "Lỗi khi chuyển văn bản. Vui lòng thử lại." : "Error starting transcription. Please try again.",
      ));
      setPipeStatus(prev => ({ ...prev, transcribe: "ready" }));
    }
  };

  const runGenerateSummary = async () => {
    try {
      setGenBusy("summary");
      const res = await apiFetch(`/api/v1/lectures/${lectureId}/process-all`, { method: "POST" });
      const result = await res.json();
      if (result.status === "error") {
        throw new Error(result.message || "Pipeline failed");
      }

      const data = result.data || {};
      const sections = normalizeStructuredNotes(data.structured_notes);
      const keyConceptsList: any[] = data.key_concepts || [];
      const summaryText: string = data.summary || "";
      const enrichedMindmap: MindmapEnriched | null = data.mindmap?.nodes?.length
        ? (data.mindmap as MindmapEnriched)
        : null;

      setLecture((prev: any) => ({
        ...prev,
        ...buildLectureAiFields(summaryText, keyConceptsList, null, prev.quizzes ?? [], sections, enrichedMindmap),
        _notesLoaded: true,
        _summaryFetched: true,
        _mindmapFetched: !!enrichedMindmap,
      }));
      setGen((prev) => ({ ...prev, summary: true }));
      hasSummaryRef.current = true;
      aiTabLoadedRef.current.summary = true;
      if (enrichedMindmap) aiTabLoadedRef.current.mindmap = true;

      await fetchCore(lectureId, false);
      setOrderChangedNotice(false);
    } catch (err) {
      console.error(err);
      alert(getUserMessage(
        err,
        lang === "vi" ? "Lỗi khi tạo tóm tắt & mindmap. Vui lòng thử lại." : "Error generating summary & mindmap. Please try again.",
      ));
    } finally {
      setGenBusy(null);
    }
  };

  const pollUntilRagReady = async (lectureRef: string) => {
    for (let i = 0; i < POLL_MAX; i++) {
      const data = await fetchRagReadinessApi(lectureRef);
      if (data) {
        setRagReadiness(data);
        if (data.status === "ready") return true;
        if (data.status !== "indexing") return false;
      }
      await sleep(RAG_POLL_MS);
    }
    return false;
  };

  const pollUntilQuizReady = async (lectureRef: string, prevCount: number) => {
    for (let i = 0; i < POLL_MAX; i++) {
      const res = await apiFetch(`/api/v1/lectures/${lectureRef}/quizzes`);
      if (res.ok) {
        const qData = await res.json();
        if (Array.isArray(qData) && qData.length > prevCount) {
          setLecture((prev: any) => ({ ...prev, quizzes: qData, _practiceFetched: true }));
          setGen((prev) => ({ ...prev, practice: true }));
          return true;
        }
      }
      await sleep(POLL_MS);
    }
    return false;
  };

  const runGenerateQuiz = async () => {
    const prevCount = lectureDataRef.current.quizzes?.length ?? 0;
    setGenBusy("practice");
    try {
      let readiness = ragReadiness ?? await refreshRagReadiness(lectureId);
      if (readiness?.status === "indexing") {
        const indexed = await pollUntilRagReady(lectureId);
        if (!indexed) {
          alert(lang === "vi"
            ? "Đang lập chỉ mục nội dung. Vui lòng thử lại sau vài phút."
            : "Content is still indexing. Please try again in a few minutes.");
          return;
        }
      } else if (!ragIsReady(readiness)) {
        alert(readiness?.message ?? (lang === "vi"
          ? "Chưa sẵn sàng để tạo quiz. Hãy transcribe hoặc upload tài liệu trước."
          : "Not ready to generate quiz. Transcribe or upload materials first."));
        return;
      }

      await apiFetch(`/api/v1/lectures/${lectureId}/quizzes`, { method: "POST" });

      const ready = await pollUntilQuizReady(lectureId, prevCount);
      if (!ready) {
        alert(lang === "vi"
          ? "Sinh quiz quá lâu. Vui lòng refresh trang sau vài phút."
          : "Quiz generation timed out. Please refresh the page in a few minutes.");
      }
    } catch (err) {
      console.error(err);
      alert(getUserMessage(
        err,
        lang === "vi" ? "Lỗi khi tạo câu hỏi trắc nghiệm. Vui lòng thử lại." : "Error starting quiz generation. Please try again.",
      ));
    } finally {
      setGenBusy(null);
    }
  };

  const onJump = (stamp: string) => { setTab("record"); handleSeek(tbSec(stamp)); };

  const onCitationJump = (citation: QACitation) => {
    if (citation.source_type === "transcript") {
      setTab("record");
      if (citation.start_time != null) {
        if (citation.recording_id && citation.recording_id !== sel) {
          pendingSeekRef.current = citation.start_time;
          setSel(citation.recording_id);
        } else {
          handleSeek(citation.start_time);
        }
      } else if (citation.recording_id) {
        setSel(citation.recording_id);
      }
      return;
    }
    setTab("materials");
  };

  const onDismissSttNotice = () => setSttCompleteNotice(null);

  const requestDeleteRecording = (recordingId: string, name: string) => {
    setDeleteConfirm({
      type: "recording",
      id: recordingId,
      name,
      transcribeRunning: pipeStatus.transcribe === "running",
    });
  };

  const confirmDeleteRecording = async () => {
    if (!lectureId || deleteConfirm?.type !== "recording") return;
    const { id: recordingId } = deleteConfirm;

    setDeletingRecordingId(recordingId);
    setPlaying(false);
    try {
      await apiFetch(`/api/v1/recordings/${recordingId}`, { method: "DELETE" });
      delete transcriptCacheRef.current[recordingId];
      if (sel === recordingId) {
        setTranscript([]);
        setCur(0);
        setRealDur(0);
      }
      await refreshRecordData(lectureId);
      setDeleteConfirm(null);
    } catch (err) {
      console.error(err);
      alert(getUserMessage(err, "Không thể xóa bản ghi. Vui lòng thử lại."));
    } finally {
      setDeletingRecordingId(null);
    }
  };

  const requestDeleteLecture = () => {
    const title = L(lecture.title, lang) || "bài giảng này";
    setDeleteConfirm({ type: "lecture", title });
  };

  const confirmDeleteLecture = async () => {
    if (!lectureId || deleteConfirm?.type !== "lecture") return;
    setDeletingLecture(true);
    try {
      await apiFetch(`/api/v1/lectures/${lectureId}`, { method: "DELETE" });
      setDeleteConfirm(null);
      router.push("/home");
    } catch (err) {
      console.error(err);
      alert(getUserMessage(err, "Không thể xóa bài giảng. Vui lòng thử lại."));
      setDeletingLecture(false);
    }
  };

  const handleDeleteConfirm = () => {
    if (deleteConfirm?.type === "lecture") confirmDeleteLecture();
    else if (deleteConfirm?.type === "recording") confirmDeleteRecording();
  };

  const deleteDialogBusy =
    deleteConfirm?.type === "lecture"
      ? deletingLecture
      : deleteConfirm?.type === "recording"
        ? deletingRecordingId === deleteConfirm.id
        : false;

  const deleteDialogTitle =
    deleteConfirm?.type === "lecture" ? "Xóa bài giảng" : "Xóa bản ghi";

  const deleteDialogMessage = (() => {
    if (!deleteConfirm) return null;
    const emph = (text: string) => (
      <strong style={{ fontWeight: 700, color: "var(--text)" }}>{text}</strong>
    );
    if (deleteConfirm.type === "lecture") {
      return (
        <>
          Xóa bài giảng {emph(deleteConfirm.title)}?
          <br />
          <br />
          Mọi bản ghi âm và dữ liệu AI sẽ bị xóa vĩnh viễn.
        </>
      );
    }
    if (deleteConfirm.transcribeRunning) {
      return (
        <>
          Tiến trình phiên âm đang chạy.
          <br />
          <br />
          Vẫn xóa bản ghi {emph(deleteConfirm.name)}?
        </>
      );
    }
    return (
      <>
        Xóa bản ghi {emph(deleteConfirm.name)}?
        <br />
        <br />
        File âm thanh, transcript và chunk RAG liên quan sẽ bị xóa. Hãy tóm tắt lại nếu còn bản ghi khác.
      </>
    );
  })();

  const requestReorderRecordings = (activeId: string, overId: string) => {
    if (!lectureId || activeId === overId) return;
    if (reorderBlocked) return;
    if (needsReorderConfirm(backendRecs, hasSummary)) {
      setReorderConfirm({ activeId, overId });
      return;
    }
    void executeReorderRecordings(activeId, overId);
  };

  const executeReorderRecordings = async (activeId: string, overId: string) => {
    if (!lectureId || activeId === overId) return;
    const oldIndex = recs.findIndex((r) => r.id === activeId);
    const newIndex = recs.findIndex((r) => r.id === overId);
    if (oldIndex < 0 || newIndex < 0) return;

    const prev = recs;
    const reordered = withRecordingLabels(arrayMove(recs, oldIndex, newIndex));
    setRecs(reordered);
    setReordering(true);

    try {
      const items = reordered.map((r, i) => ({ recording_id: r.id, sort_order: i }));
      const res = await apiFetch(`/api/v1/lectures/${lectureId}/recordings/reorder`, {
        method: "PATCH",
        body: JSON.stringify({ items }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.detail || res.statusText);
      }
      const updated = await res.json();
      const mapped = mapBackendRecs(updated);
      setRecs(mapped);
      setBackendRecs(updated);
      await refreshCompletedTranscripts(lectureId, mapped, sel, true);
      if (needsReorderConfirm(updated, hasSummary)) {
        setOrderChangedNotice(true);
        refreshRagReadiness(lectureId).catch(console.error);
      }
    } catch (err) {
      console.error("Error reordering recordings:", err);
      setRecs(prev);
      alert(getUserMessage(
        err,
        lang === "vi" ? "Không thể sắp xếp lại bản ghi. Vui lòng thử lại." : "Could not reorder recordings. Please try again.",
      ));
    } finally {
      setReordering(false);
      setReorderConfirm(null);
    }
  };

  const confirmReorderRecordings = () => {
    if (!reorderConfirm) return;
    void executeReorderRecordings(reorderConfirm.activeId, reorderConfirm.overId);
  };

  const reorderBlocked =
    anyRecordingSttActive(backendRecs)
    || pipeStatus.transcribe === "running"
    || ragReadiness?.status === "indexing"
    || reordering;

  const reorderBlockedReason = (() => {
    if (pipeStatus.transcribe === "running" || anyRecordingSttActive(backendRecs)) {
      return t("Không thể sắp xếp khi đang chuyển văn bản.", "Cannot reorder while transcription is running.");
    }
    if (ragReadiness?.status === "indexing") {
      return t("Không thể sắp xếp khi đang lập chỉ mục Q&A.", "Cannot reorder while Q&A indexing is in progress.");
    }
    return undefined;
  })();

  const onAddRec = async (file: File) => {
    // Trích xuất duration của audio ở phía client
    const getAudioDuration = (f: File): Promise<number> => {
      return new Promise((resolve) => {
        const audio = new Audio();
        const url = URL.createObjectURL(f);
        audio.src = url;
        audio.addEventListener("loadedmetadata", () => {
          URL.revokeObjectURL(url);
          resolve(Math.round(audio.duration) || 0);
        });
        audio.addEventListener("error", () => {
          URL.revokeObjectURL(url);
          resolve(0);
        });
        // Timeout phòng trường hợp không load được
        setTimeout(() => {
          try { URL.revokeObjectURL(url); } catch (e) {}
          resolve(0);
        }, 3000);
      });
    };

    const duration = await getAudioDuration(file);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("sort_order", recs.length.toString());
    if (duration > 0) {
      formData.append("duration_sec", duration.toString());
    }

    await apiFetch(`/api/v1/lectures/${lectureId}/upload`, {
      method: "POST",
      body: formData,
    });

    await refreshRecordData(lectureId);
  };

  if (loading) {
    return (
      <div style={{ width: "100%", height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bg)", color: "var(--text)" }}>
        <div style={{ textAlign: "center" }}>
          <span style={{ width: 40, height: 40, borderRadius: "50%", border: "3px solid var(--primary-soft)", borderTopColor: "var(--primary)", animation: "tbSpin .8s linear infinite", display: "inline-block", marginBottom: 12 }} />
          <div style={{ fontSize: 15, fontWeight: 600 }}>{t("Đang tải dữ liệu...", "Loading lecture...")}</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ width: "100%", height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bg)", color: "var(--text)" }}>
        <div style={{ textAlign: "center", maxWidth: 400, padding: 24, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 18 }}>
          <Icon name="close" size={36} stroke="red" style={{ marginBottom: 12 }} />
          <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>{t("Lỗi tải bài giảng", "Error loading lecture")}</div>
          <div style={{ fontSize: 14, color: "var(--text-3)", marginBottom: 16 }}>{error}</div>
          <Link href="/home" style={{ display: "inline-flex", background: "var(--primary)", color: "#fff", padding: "10px 20px", borderRadius: 10, textDecoration: "none", fontWeight: 600 }}>
            {t("Quay lại Dashboard", "Back to Dashboard")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="tb-root" style={{ width: "100%", height: "100vh", display: "flex", flexDirection: "column",
      background: "var(--bg)", color: "var(--text)", fontFamily: "var(--font-sans)", overflow: "hidden" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap');
        @keyframes tbSpin { to { transform: rotate(360deg); } }
        @keyframes tbBlink { 0%,100% { opacity: .3 } 50% { opacity: 1 } }
        @keyframes snBlink { 0%,100% { opacity: 1 } 50% { opacity: 0.25 } }
        @keyframes slideUp { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
        .tb-sidebar-wrap {
          flex-shrink: 0;
          width: 72px;
          position: relative;
          z-index: 20;
          align-self: stretch;
        }
        .tb-sidebar {
          position: absolute;
          top: 0;
          left: 0;
          height: 100%;
          width: 72px;
          display: flex;
          flex-direction: column;
          align-items: stretch;
          gap: 4px;
          padding: 12px 8px;
          border-right: 1px solid var(--border);
          background: var(--surface);
          overflow-x: hidden;
          overflow-y: auto;
          transition: width .2s ease, box-shadow .2s ease;
        }
        .tb-sidebar:hover {
          width: 220px;
          box-shadow: 4px 0 16px oklch(0 0 0 / 0.08);
        }
        .tb-sidebar-label {
          opacity: 0;
          max-width: 0;
          overflow: hidden;
          white-space: nowrap;
          transition: opacity .15s ease, max-width .2s ease;
        }
        .tb-sidebar:hover .tb-sidebar-label {
          opacity: 1;
          max-width: 160px;
        }
        .tb-sidebar:hover .tb-sidebar-btn {
          justify-content: flex-start !important;
          padding: 0 12px !important;
          gap: 12px !important;
        }
        .tb-sidebar-btn:hover { background: var(--surface-2) !important; color: var(--text-2) !important; }
        .tb-bottom-nav-btn:hover { background: var(--surface-2) !important; }
        .tb-transcript-enter { animation: slideUp .35s cubic-bezier(.25,.8,.25,1) both; }
        .tb-record-grid {
          overflow: hidden;
        }

        @media (max-width: 768px) {
          .tb-header { padding: 0 16px !important; gap: 8px !important; height: 52px !important; }
          .tb-header-actions { display: none !important; }
          .tb-sidebar-wrap { display: none !important; }
          .tb-bottom-nav { display: flex !important; }
          .tb-main { padding-bottom: 58px !important; overflow: hidden !important; }
          .tb-record-grid {
            display: flex !important;
            flex-direction: column !important;
            grid-template-columns: unset !important;
            padding: 16px !important;
            gap: 16px !important;
            overflow-x: hidden !important;
            overflow-y: auto !important;
            -webkit-overflow-scrolling: touch;
          }
          .tb-record-left {
            overflow: visible !important;
            min-height: auto !important;
            flex-shrink: 0 !important;
          }
          .tb-transcript-col {
            min-height: auto !important;
            flex: none !important;
            overflow: visible !important;
          }
          .tb-transcript-enter {
            flex: none !important;
            min-height: auto !important;
          }
          .tb-transcript-panel {
            flex: none !important;
            min-height: auto !important;
          }
          .tb-transcript-scroll {
            flex: none !important;
            overflow: visible !important;
            min-height: auto !important;
          }
          .tb-tab-content { padding: 16px !important; }
          .tb-player { padding: 16px 18px !important; }
          .tb-player-top { flex-direction: column !important; align-items: stretch !important; gap: 10px !important; }
          .tb-player-speed { align-self: flex-start !important; }
          .tb-player-controls-row { flex-wrap: wrap !important; justify-content: center !important; gap: 14px !important; }
          .tb-player-controls-row > div:first-child { display: none !important; }
          .tb-player-volume { flex: 1 1 100% !important; justify-content: center !important; padding-left: 0 !important; max-width: 220px; margin: 0 auto !important; }
          .tb-transcript-sub { max-width: 100% !important; overflow-x: auto !important; flex-wrap: nowrap !important; }
          .tb-transcript-sub button { flex-shrink: 0 !important; white-space: nowrap !important; font-size: 12px !important; padding: 7px 12px !important; }
        }
        @media (max-width: 640px) {
          .tb-breadcrumb-text { display: none !important; }
          .tb-header-sep { display: none !important; }
          .tb-header-title { max-width: calc(100vw - 100px) !important; }
          .tb-left-panel-btns { flex-direction: column !important; }
          .tb-left-panel-btns button { width: 100% !important; justify-content: center !important; }
          .tb-tab-practice { padding: 20px 16px !important; }
        }
        @media (max-width: 420px) {
          .tb-header-title { font-size: 13px !important; }
        }
      `}</style>

      <audio
        ref={audioRef}
        src={rec ? `${getApiBaseUrl()}/api/v1/lectures/${lectureId}/recordings/${sel}/stream?token=${user?.accessToken}` : undefined}
        onTimeUpdate={() => {
          if (audioRef.current) {
            setCur(audioRef.current.currentTime);
          }
        }}
        onDurationChange={() => {
          if (audioRef.current) {
            setRealDur(audioRef.current.duration || 0);
          }
        }}
        onLoadedMetadata={() => {
          if (pendingSeekRef.current != null && audioRef.current) {
            const seekTo = pendingSeekRef.current;
            pendingSeekRef.current = null;
            handleSeek(seekTo);
          }
        }}
        onEnded={() => setPlaying(false)}
      />

      {/* ── Header ── */}
      <header className="tb-header" style={{ height: 56, flexShrink: 0, display: "flex", alignItems: "center", gap: 12, padding: "0 24px",
        borderBottom: "1px solid var(--border)", background: "var(--surface)" }}>
        <Link href="/home" style={{ display: "inline-flex", alignItems: "center", gap: 7, border: "none", background: "transparent",
          cursor: "pointer", fontFamily: "inherit", fontSize: 13.5, fontWeight: 600, color: "var(--text-2)", textDecoration: "none", flexShrink: 0 }}>
          <Icon name="arrowRight" size={16} stroke="var(--text-2)" style={{ transform: "rotate(180deg)" }} />
          <span className="tb-breadcrumb-text">Trang chủ</span>
        </Link>
        <span className="tb-header-sep" style={{ color: "var(--text-3)" }}>/</span>
        <span className="tb-header-title" style={{ fontSize: 15, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>
          {L(lecture.title, lang) || t("Bài giảng chưa có tiêu đề", "Untitled Lecture")}
        </span>
        <div style={{ flex: 1 }} />
        <ThemeToggle />
        <div className="tb-header-actions" style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <button
          type="button"
          onClick={requestDeleteLecture}
          disabled={deletingLecture}
          title="Xóa bài giảng"
          aria-label="Xóa bài giảng"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            height: 34,
            padding: "0 12px",
            borderRadius: 9,
            border: "1px solid var(--border)",
            background: "var(--surface)",
            cursor: deletingLecture ? "default" : "pointer",
            fontFamily: "inherit",
            fontSize: 12.5,
            fontWeight: 600,
            color: "var(--text-2)",
            opacity: deletingLecture ? 0.6 : 1,
          }}
        >
          <Icon name="close" size={15} stroke="var(--text-3)" sw={2} />
          Xóa bài giảng
        </button>
        </div>
      </header>

      {/* ── Sidebar + Content ── */}
      <div className="tb-body" style={{ flex: 1, minHeight: 0, display: "flex", overflow: "hidden" }}>
        <LectureSidebar lang={lang} tab={tab} onTabChange={handleTabChange} summaryReady={gen.summary} />
        <main className="tb-main" style={{ flex: 1, minHeight: 0, minWidth: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {tab === "record" ? (
        <div className="tb-record-grid" style={{ flex: 1, minHeight: 0, padding: 24,
          display: "grid", gridTemplateColumns: "320px minmax(0,1fr)", gap: 22 }}>
          <div className="tb-record-left" style={{ overflow: "auto", minHeight: 0 }}>
            <LeftPanel lang={lang} recs={recs} backendRecs={backendRecs} sel={sel} setSel={setSel} onAdd={() => setAddOpen(true)} onDeleteRecording={requestDeleteRecording} deletingRecordingId={deletingRecordingId} onReorder={requestReorderRecordings} reordering={reordering} reorderBlocked={reorderBlocked} reorderBlockedReason={reorderBlockedReason} pipeStatus={pipeStatus} runTranscribe={runTranscribe} runGenerateSummary={runGenerateSummary} genBusy={genBusy} sttCompleteNotice={sttCompleteNotice} onDismissSttNotice={onDismissSttNotice} orderChangedNotice={orderChangedNotice} onDismissOrderNotice={() => setOrderChangedNotice(false)} hasSummary={hasSummary} />
          </div>
          <div className="tb-transcript-col" style={{ display: "flex", flexDirection: "column", gap: 16, minHeight: 0 }}>
            <TBPlayer lang={lang} rec={rec} cur={cur} setCur={handleSeek} dur={dur}
              playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed} vol={vol} setVol={setVol} />
            {shouldFetchTranscriptForRecording(rec) && (
              <div className="tb-transcript-enter" style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
                {transcriptLoading ? (
                  <TabLoading label={t("Đang tải transcript…", "Loading transcript…")} />
                ) : (
                  <TBTranscript
                    lang={lang}
                    cur={cur}
                    setCur={handleSeek}
                    sumDone={pipeStatus.summary === "done"}
                    transcript={transcript}
                    lecture={lecture}
                    onLoadKnowledge={fetchKnowledgePanelData}
                  />
                )}
              </div>
            )}
            {rec && !shouldFetchTranscriptForRecording(rec) && pipeStatus.transcribe === "running" && (
              <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-3)", fontSize: 14, border: "1px dashed var(--border)", borderRadius: 16, padding: 24 }}>
                {t("Bản ghi này đang được chuyển văn bản…", "This recording is still being transcribed…")}
              </div>
            )}
          </div>
        </div>
      ) : tab === "qa" ? (
        <div className="tb-tab-content" style={{ flex: 1, minHeight: 0, overflow: "hidden", padding: 24 }}>
          <TabQA
            lang={lang}
            onJump={onJump}
            onCitationJump={onCitationJump}
            lectureId={lectureId}
            ragReadiness={ragReadiness}
            ragLoading={ragReadinessLoading}
            onRetryIndex={handleRetryIndex}
          />
        </div>
      ) : tab === "materials" ? (
        <TabMaterials lang={lang} lectureId={lectureId} />
      ) : (
        <div className="tb-tab-content" style={{ flex: 1, minHeight: 0, overflow: "auto", padding: 24 }}>
          {tab === "summary" && (
            aiTabLoading === "summary" || !lecture._summaryFetched
              ? <TabLoading label={t("Đang tải tóm tắt…", "Loading summary…")} />
              : lecture.summary?.vi
                ? <TabSummary lang={lang} lecture={lecture} />
                : <TBGenerate lang={lang} icon={GEN_CFG.summary.icon}
                    title={L(GEN_CFG.summary.title, lang)} desc={L(GEN_CFG.summary.desc, lang)} cta={L(GEN_CFG.summary.cta, lang)}
                    steps={GEN_CFG.summary.steps} busy={genBusy === "summary" || genBusy === "notes" || genBusy === "mindmap"} onRun={runGenerateSummary} />
          )}
          {tab === "mindmap" && (
            aiTabLoading === "mindmap" || !lecture._mindmapFetched
              ? <TabLoading label={t("Đang tải mindmap…", "Loading mindmap…")} />
              : (lecture.enrichedMindmap || lecture.mindmap)
                ? <TabMindmap lang={lang} lecture={lecture} mindmapGenerating={genBusy === "mindmap"} />
                : <TBGenerate lang={lang} icon={GEN_CFG.mindmap.icon}
                    title={L(GEN_CFG.mindmap.title, lang)} desc={L(GEN_CFG.mindmap.desc, lang)} cta={L(GEN_CFG.mindmap.cta, lang)}
                    steps={GEN_CFG.mindmap.steps} busy={genBusy === "summary" || genBusy === "notes" || genBusy === "mindmap"} onRun={runGenerateSummary} />
          )}
          {tab === "practice" && (
            aiTabLoading === "practice" || !lecture._practiceFetched
              ? <TabLoading label={t("Đang tải quiz…", "Loading quizzes…")} />
              : (
                <div style={{ maxWidth: 760, margin: "0 auto" }}>
                  <RagReadinessBanner
                    lang={lang}
                    readiness={ragReadiness}
                    loading={ragReadinessLoading}
                    onRetryIndex={handleRetryIndex}
                  />
                  {lecture.quizzes?.length > 0
                    ? <TabQuiz
                        lang={lang}
                        quizzes={lecture.quizzes}
                        onCreateQuiz={runGenerateQuiz}
                        creating={genBusy === "practice"}
                        ragReady={ragIsReady(ragReadiness)}
                        ragMessage={ragReadiness?.message}
                        orderChangedNotice={orderChangedNotice}
                      />
                    : <TBGenerate lang={lang} icon={GEN_CFG.practice.icon}
                        title={L(GEN_CFG.practice.title, lang)} desc={L(GEN_CFG.practice.desc, lang)} cta={L(GEN_CFG.practice.cta, lang)}
                        steps={GEN_CFG.practice.steps} busy={genBusy === "practice"} onRun={runGenerateQuiz}
                        disabled={!ragIsReady(ragReadiness) && !ragReadinessLoading}
                        disabledReason={ragReadiness?.message} />}
                </div>
              )
          )}
        </div>
      )}
        </main>
      </div>

      <AddRecordingModal open={addOpen} lang={lang} onClose={() => setAddOpen(false)} onAdd={onAddRec} />
      <ConfirmDialog
        open={!!deleteConfirm}
        title={deleteDialogTitle}
        message={deleteDialogMessage}
        busy={deleteDialogBusy}
        onCancel={() => !deleteDialogBusy && setDeleteConfirm(null)}
        onConfirm={handleDeleteConfirm}
      />
      <ConfirmDialog
        open={!!reorderConfirm}
        title={t("Đổi thứ tự bản ghi?", "Change recording order?")}
        confirmLabel={t("Xác nhận", "Confirm")}
        busyLabel={t("Đang đổi thứ tự…", "Reordering…")}
        confirmVariant="primary"
        cancelLabel={t("Huỷ", "Cancel")}
        busy={reordering}
        message={
          <>
            {t(
              "Thứ tự các bản ghi sẽ thay đổi.",
              "The order of recordings will change.",
            )}
            <br />
            <br />
            {t(
              "Sau khi chỉnh, bạn nên bấm Tóm tắt lại. Các bài quiz đã tạo trước đó có thể không còn khớp.",
              "After reordering, re-summarise the lecture. Quizzes you created earlier may no longer match.",
            )}
          </>
        }
        onCancel={() => !reordering && setReorderConfirm(null)}
        onConfirm={confirmReorderRecordings}
      />
    </div>
  );
}
