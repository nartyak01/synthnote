"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { ThemeToggle, useTheme } from "@/lib/theme";
import { apiFetch, getUserMessage } from "@/lib/api";
import { ConfirmDialog } from "@/UI/ConfirmDialog";

/* ── API types ── */
type LectureResponse = {
  id: string;
  user_id: string;
  title: string;
  slug: string;
  created_at: string;
  updated_at: string;
};

type LectureListItem = {
  lecture: LectureResponse;
  recording_count: number;
  material_count: number;
  has_summary: boolean;
  has_transcript: boolean;
};

type LectureSortOption = "created_at_desc" | "created_at_asc";

function formatLectureDate(iso: string): string {
  return new Date(iso).toLocaleDateString("vi-VN", { day: "numeric", month: "short" });
}

function buildLecturesUrl(search: string, sort: LectureSortOption): string {
  const params = new URLSearchParams({ sort });
  const term = search.trim();
  if (term.length >= 1) params.set("search", term);
  return `/api/v1/lectures?${params.toString()}`;
}

/* ── Icons ── */
const ICONS: Record<string, string> = {
  sparkle: "M12 2l1.6 5.2L19 9l-5.4 1.8L12 16l-1.6-5.2L5 9l5.4-1.8z M19 14l.8 2.4L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.6z",
  play:    "M8 5v14l11-7z",
  list:    "M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01",
  doc:     "M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z M14 3v6h6",
  cards:   "M4 8h12v12H4z M8 4h12v12",
  share:   "M4 12v8h16v-8 M12 3v13 M8 7l4-4 4 4",
  mic:     "M12 2a3 3 0 00-3 3v6a3 3 0 006 0V5a3 3 0 00-3-3z M19 10a7 7 0 01-14 0 M12 17v4",
  plus:    "M12 5v14 M5 12h14",
  upload:  "M12 16V4 M8 8l4-4 4 4 M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2",
  volume:  "M11 5L6 9H3v6h3l5 4z M16 9a4 4 0 010 6",
  search:  "M11 19a8 8 0 100-16 8 8 0 000 16z M21 21l-4.35-4.35",
  sun:     "M12 1v2 M12 21v2 M4.22 4.22l1.42 1.42 M18.36 18.36l1.42 1.42 M1 12h2 M21 12h2 M4.22 19.78l1.42-1.42 M18.36 5.64l1.42-1.42 M12 17a5 5 0 100-10 5 5 0 000 10z",
  logout:  "M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4 M16 17l5-5-5-5 M21 12H9",
  user:    "M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2 M12 11a4 4 0 100-8 4 4 0 000 8z",
  close:   "M18 6L6 18 M6 6l12 12",
};

function Icon({ name, size = 18, stroke = "currentColor", sw = 1.7, fill = "none", style }: {
  name: string; size?: number; stroke?: string; sw?: number; fill?: string; style?: React.CSSProperties;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={stroke}
      strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, ...style }}>
      <path d={ICONS[name] ?? ""} />
    </svg>
  );
}

/* ── Logo ── */
function Logo({ size = 30 }: { size?: number }) {
  return (
    <Link href="/home" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none" }}>
      <div style={{ width: size, height: size, borderRadius: size * 0.3, background: "linear-gradient(135deg,var(--primary),var(--primary-2))", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 14px -4px var(--primary)" }}>
        <Icon name="sparkle" size={size * 0.62} stroke="#fff" sw={1.6} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", lineHeight: 1 }}>
        <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: -0.3, color: "var(--text)" }}>Synthnote</span>
        <span style={{ fontSize: 10, color: "var(--text-3)", fontWeight: 500, marginTop: 2 }}>AI tóm tắt bài giảng</span>
      </div>
    </Link>
  );
}

/* ── User chip ── */
const PLAN_LABELS: Record<string, string> = {
  demo: "Demo",
  free: "Free",
  standard: "Standard",
  ultra: "Ultra",
};

function UserChip() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const name = user?.name ?? "Bạn";
  const initial = name.charAt(0).toUpperCase();
  const planLabel = user?.plan ? PLAN_LABELS[user.plan] ?? user.plan : null;

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const handleLogout = () => {
    logout();
    router.replace("/login");
  };

  return (
    <div ref={wrapRef} style={{ position: "relative" }}>
      <button onClick={() => setOpen((o) => !o)} style={{ display: "flex", alignItems: "center", gap: 9, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 999, padding: "4px 12px 4px 4px", cursor: "pointer", fontFamily: "inherit" }}>
        <span style={{ width: 30, height: 30, borderRadius: "50%", background: "linear-gradient(135deg,#a78bfa,#7c3aed)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12.5, fontWeight: 700 }}>{initial}</span>
        <span className="sn-chip-label" style={{ fontSize: 13, fontWeight: 600, color: "var(--text)" }}>{name}</span>
        {planLabel && (
          <span style={{ fontSize: 10, fontWeight: 700, color: "var(--primary)", background: "var(--primary-soft)", borderRadius: 999, padding: "2px 7px", textTransform: "capitalize" }}>
            {planLabel}
          </span>
        )}
      </button>

      {open && (
        <div style={{ position: "absolute", top: "calc(100% + 8px)", right: 0, minWidth: 200, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, boxShadow: "0 14px 34px -14px rgba(40,20,90,.45)", padding: 6, zIndex: 30 }}>
          {user?.email && (
            <div style={{ padding: "8px 10px 10px", borderBottom: "1px solid var(--border)", marginBottom: 4 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text)" }}>{name}</div>
              <div style={{ fontSize: 11.5, color: "var(--text-3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.email}</div>
            </div>
          )}
          <button
            onClick={() => { setOpen(false); router.push("/profile"); }}
            style={{ width: "100%", display: "flex", alignItems: "center", gap: 9, background: "transparent", border: "none", borderRadius: 9, padding: "9px 10px", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 600, color: "var(--text-2)", textAlign: "left" }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "var(--surface-2)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <Icon name="user" size={15} stroke="var(--text-2)" sw={1.9} />
            Hồ sơ
          </button>
          <button onClick={handleLogout} style={{ width: "100%", display: "flex", alignItems: "center", gap: 9, background: "transparent", border: "none", borderRadius: 9, padding: "9px 10px", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 600, color: "var(--text-2)", textAlign: "left" }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "var(--surface-2)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <Icon name="logout" size={15} stroke="var(--text-2)" sw={1.9} />
            Đăng xuất
          </button>
        </div>
      )}
    </div>
  );
}

const ACCEPTS = ["PDF", "PPT / Keynote", "MP3 · M4A · WAV", "MP4", "Link YouTube", "Word", "Ảnh"];

function cardThumbIcon(item: LectureListItem): { icon: string; label: string; hue: number } {
  if (item.recording_count > 0) return { icon: "volume", label: "Audio", hue: 286 };
  if (item.material_count > 0) return { icon: "doc", label: "Tài liệu", hue: 25 };
  return { icon: "doc", label: "Bài giảng", hue: 286 };
}

function countBadge(item: LectureListItem): string | null {
  const parts: string[] = [];
  if (item.recording_count > 0) parts.push(`${item.recording_count} bản ghi`);
  if (item.material_count > 0) parts.push(`${item.material_count} tài liệu`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

function LectureThumb({ item }: { item: LectureListItem }) {
  const { dark } = useTheme();
  const { icon, label, hue } = cardThumbIcon(item);
  const accent = dark ? `oklch(0.72 0.14 ${hue})` : `oklch(0.58 0.15 ${hue})`;
  const tint = dark ? `oklch(0.28 0.045 ${hue})` : `oklch(0.965 0.03 ${hue})`;
  return (
    <div style={{ height: 120, position: "relative", overflow: "hidden", background: tint, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ position: "absolute", inset: 0, opacity: 0.5, backgroundImage: `repeating-linear-gradient(135deg, oklch(0.58 0.15 ${hue} / 0.08) 0 1px, transparent 1px 12px)` }} />
      {item.recording_count > 0 ? (
        <div style={{ display: "flex", alignItems: "center", gap: 4, height: 52 }}>
          {[14, 30, 48, 26, 40, 18, 52, 32, 22, 44, 16, 36].map((h, i) => (
            <span key={i} style={{ width: 5, height: h, borderRadius: 3, background: accent, opacity: 0.85 }} />
          ))}
        </div>
      ) : (
        <div style={{ width: 50, height: 60, borderRadius: 7, background: "var(--surface)", border: `2px solid ${accent}`, padding: "10px 8px", display: "flex", flexDirection: "column", gap: 5 }}>
          {[1, 0.8, 0.9, 0.6, 0.85].map((w, i) => (
            <span key={i} style={{ height: 3, borderRadius: 2, background: accent, opacity: 0.7, width: `${w * 100}%` }} />
          ))}
        </div>
      )}
      <span style={{ position: "absolute", top: 10, left: 10, display: "inline-flex", alignItems: "center", gap: 5, background: "var(--surface)", borderRadius: 7, padding: "4px 8px", fontSize: 10.5, fontWeight: 700, color: accent, letterSpacing: 0.3, boxShadow: "0 1px 3px rgba(0,0,0,.08)" }}>
        <Icon name={icon} size={12} stroke={accent} sw={2} />{label}
      </span>
    </div>
  );
}

function LectureCard({
  item,
  onDelete,
  deleting,
}: {
  item: LectureListItem;
  onDelete: (e: React.MouseEvent) => void;
  deleting?: boolean;
}) {
  const badge = countBadge(item);
  const dateStr = formatLectureDate(item.lecture.created_at);
  const pendingTranscript = item.recording_count > 0 && !item.has_transcript;

  return (
    <div className="sn-card" style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 16, overflow: "hidden", cursor: "pointer", display: "flex", flexDirection: "column", height: "100%", position: "relative" }}>
      <button
        type="button"
        onClick={onDelete}
        disabled={deleting}
        title="Xóa bài giảng"
        aria-label="Xóa bài giảng"
        style={{
          position: "absolute",
          top: 8,
          right: 8,
          zIndex: 2,
          width: 28,
          height: 28,
          borderRadius: 8,
          border: "1px solid var(--border)",
          background: "var(--surface)",
          cursor: deleting ? "default" : "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          opacity: deleting ? 0.5 : 0.92,
        }}
      >
        <Icon name="close" size={14} stroke="var(--text-3)" sw={2} />
      </button>
      <div style={{ position: "relative" }}>
        <LectureThumb item={item} />
        {badge && (
          <span style={{ position: "absolute", bottom: 10, right: 10, fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 600, color: "#fff", background: "oklch(0.24 0.024 286 / 0.72)", borderRadius: 6, padding: "3px 7px" }}>{badge}</span>
        )}
      </div>
      <div style={{ padding: "12px 13px 13px", display: "flex", flexDirection: "column", gap: 5, flex: 1 }}>
        <div style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.3, color: "var(--text)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" } as React.CSSProperties}>
          {item.lecture.title}
        </div>
        <div style={{ flex: 1 }} />
        {pendingTranscript ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 2 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: "var(--primary)" }}>Chưa phiên âm</div>
            <div style={{ height: 5, borderRadius: 3, background: "var(--surface-2)", overflow: "hidden" }}>
              <div style={{ height: "100%", width: "40%", borderRadius: 3, background: "linear-gradient(90deg,var(--primary),var(--primary-2))" }} />
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 2, flexWrap: "wrap" }}>
            {item.has_transcript && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10.5, fontWeight: 600, color: "var(--text-3)" }}>
                <Icon name="list" size={12} stroke="var(--text-3)" sw={1.9} />Tóm tắt
              </span>
            )}
            {item.has_summary && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10.5, fontWeight: 600, color: "var(--primary)" }}>
                <Icon name="sparkle" size={12} stroke="var(--primary)" sw={1.9} />Đã tóm tắt
              </span>
            )}
            <div style={{ flex: 1 }} />
            <span style={{ fontSize: 10.5, color: "var(--text-3)" }}>{dateStr}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function LectureCardSkeleton() {
  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 16, overflow: "hidden" }}>
      <div className="sn-skeleton" style={{ height: 120 }} />
      <div style={{ padding: "12px 13px 13px", display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="sn-skeleton" style={{ height: 14, borderRadius: 6, width: "90%" }} />
        <div className="sn-skeleton" style={{ height: 14, borderRadius: 6, width: "65%" }} />
        <div className="sn-skeleton" style={{ height: 10, borderRadius: 6, width: "40%", marginTop: 8 }} />
      </div>
    </div>
  );
}

/* ── 3-step guide (empty state) ── */
function StepGuide() {
  const steps = [
    { icon: "upload", title: "Đưa bài giảng vào", desc: "Tải PDF, slide, audio hoặc video lên Synthnote." },
    { icon: "sparkle", title: "AI phiên âm & tóm tắt", desc: "Synthnote chuyển giọng nói thành văn bản và rút gọn ý chính." },
    { icon: "cards", title: "Học chủ động", desc: "Ôn lại với ghi chú, mindmap, flashcard và quiz tự sinh." },
  ];
  return (
    <div className="sn-step-guide" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14 }}>
      {steps.map((s, i) => (
        <div key={i} style={{ display: "flex", gap: 13, alignItems: "flex-start", padding: "16px 18px", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14 }}>
          <div style={{ position: "relative", flexShrink: 0 }}>
            <div style={{ width: 40, height: 40, borderRadius: 11, background: "var(--primary-soft)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon name={s.icon} size={19} stroke="var(--primary)" />
            </div>
            <span style={{ position: "absolute", top: -6, left: -6, width: 19, height: 19, borderRadius: "50%", background: "var(--primary)", color: "#fff", fontSize: 11, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</span>
          </div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 3, color: "var(--text)" }}>{s.title}</div>
            <div style={{ fontSize: 12.5, lineHeight: 1.5, color: "var(--text-2)" }}>{s.desc}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ── Create lecture modal ── */
function CreateLectureModal({ open, onClose, onConfirm }: {
  open: boolean; onClose: () => void;
  onConfirm: (title: string, file: File | null) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [drag, setDrag] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (open) { setName(""); setDrag(false); setFile(null); setLoading(false); } }, [open]);

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      setFile(f);
      if (!name) setName(f.name.replace(/\.[^.]+$/, ""));
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files?.[0];
    if (f) {
      setFile(f);
      if (!name) setName(f.name.replace(/\.[^.]+$/, ""));
    }
  };

  const handleSubmit = async () => {
    setLoading(true);
    try {
      await onConfirm(name || "Bài giảng mới", file);
    } catch (e) {
      console.error(e);
      alert(getUserMessage(e, "Lỗi tạo bài giảng. Vui lòng thử lại."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 50, background: "oklch(0.2 0.04 286 / 0.42)", backdropFilter: "blur(3px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div onClick={(e) => e.stopPropagation()} className="sn-modal-inner" style={{ width: 540, background: "var(--surface)", borderRadius: 24, border: "1px solid var(--border)", boxShadow: "0 30px 80px -20px rgba(40,20,90,0.5)", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 11, padding: "18px 22px", borderBottom: "1px solid var(--border)" }}>
          <div style={{ width: 34, height: 34, borderRadius: 10, background: "var(--primary-soft)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon name="sparkle" size={18} stroke="var(--primary)" />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text)" }}>Tạo bài giảng mới</div>
            <div style={{ fontSize: 12, color: "var(--text-3)" }}>Đưa tài liệu vào để bắt đầu</div>
          </div>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: 9, border: "1px solid var(--border)", background: "var(--surface)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-2)" }}>
            <Icon name="plus" size={17} style={{ transform: "rotate(45deg)" }} />
          </button>
        </div>

        <div style={{ padding: 22 }}>
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--text-2)", marginBottom: 7 }}>Tên bài giảng</label>
            <input value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Hồi quy tuyến tính & Gradient Descent"
              style={{ width: "100%", border: "1px solid var(--border)", borderRadius: 12, padding: "11px 14px", outline: "none", fontFamily: "inherit", fontSize: 14, color: "var(--text)", background: "var(--surface)", boxSizing: "border-box" }}
              onFocus={(e) => (e.currentTarget.style.borderColor = "var(--primary)")}
              onBlur={(e) => (e.currentTarget.style.borderColor = "var(--border)")}
            />
          </div>

          <input ref={fileInputRef} type="file" accept="*/*" style={{ display: "none" }} onChange={handleFileChange} />
          {file ? (
            <div style={{ display: "flex", alignItems: "center", gap: 12, border: "1px solid var(--border)", borderRadius: 13, padding: "13px 14px", background: "var(--surface-2)" }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: "var(--primary-soft)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Icon name="doc" size={20} stroke="var(--primary)" />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: "var(--text)" }}>{file.name}</div>
                <div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 2 }}>{(file.size / (1024 * 1024)).toFixed(2)} MB</div>
              </div>
              <button onClick={() => setFile(null)} style={{ width: 28, height: 28, borderRadius: "50%", border: "none", background: "transparent", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }} title="Bỏ">
                <Icon name="plus" size={15} stroke="var(--text-3)" style={{ transform: "rotate(45deg)" }} />
              </button>
            </div>
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={handleDrop}
              className="sn-zone"
              style={{ border: `2px dashed ${drag ? "var(--primary)" : "var(--border)"}`, borderRadius: 18, background: drag ? "var(--primary-soft)" : "var(--surface-2)", padding: "30px 24px", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 11, transition: "all .15s" }}
            >
              <div style={{ width: 54, height: 54, borderRadius: 16, background: "var(--surface)", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 6px 16px -8px rgba(60,40,120,.3)" }}>
                <Icon name="upload" size={24} stroke="var(--primary)" />
              </div>
              <div>
                <div style={{ fontSize: 16.5, fontWeight: 700, color: "var(--text)" }}>Kéo thả tệp vào đây</div>
                <div style={{ fontSize: 13, color: "var(--text-2)", marginTop: 3 }}>hoặc bấm để chọn từ máy</div>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginTop: 2 }}>
                {ACCEPTS.map((label, i) => (
                  <span key={i} style={{ fontSize: 11, fontWeight: 600, color: "var(--text-3)", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 999, padding: "3px 9px" }}>{label}</span>
                ))}
              </div>
            </div>
          )}

        </div>

        <div style={{ display: "flex", gap: 11, padding: "16px 22px", borderTop: "1px solid var(--border)" }}>
          <button onClick={onClose} disabled={loading} style={{ flex: 1, height: 46, borderRadius: 13, border: "1px solid var(--border)", background: "var(--surface)", cursor: loading ? "default" : "pointer", fontFamily: "inherit", fontSize: 14, fontWeight: 600, color: "var(--text-2)" }}>
            Huỷ
          </button>
          <button onClick={handleSubmit} disabled={loading} style={{ flex: 1.5, display: "flex", alignItems: "center", justifyContent: "center", gap: 9, height: 46, borderRadius: 13, border: "none", cursor: loading ? "default" : "pointer", fontFamily: "inherit", fontSize: 14.5, fontWeight: 700, color: "#fff", background: loading ? "var(--border)" : "var(--primary)", boxShadow: loading ? "none" : "0 8px 20px -8px var(--primary)", opacity: loading ? 0.7 : 1 }}>
            <Icon name="sparkle" size={17} stroke="#fff" />
            {loading ? "Đang tạo..." : "Tạo bài giảng"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ════════════════════ Main Component ════════════════════ */
export default function HomeDashboard() {
  const [creating, setCreating] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [sort, setSort] = useState<LectureSortOption>("created_at_desc");
  const [lectures, setLectures] = useState<LectureListItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [deletingSlug, setDeletingSlug] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{ slug: string; title: string } | null>(null);
  const { user } = useAuth();
  const router = useRouter();
  const firstName = user?.name ?? "bạn";

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchLectures = useCallback(async (search: string, sortOpt: LectureSortOption) => {
    try {
      setLoading(true);
      setErrorMsg("");
      const res = await apiFetch(buildLecturesUrl(search, sortOpt));
      const data: LectureListItem[] = await res.json();
      setLectures(data);
      if (!search.trim()) setTotalCount(data.length);
    } catch (err: unknown) {
      console.error(err);
      setErrorMsg(getUserMessage(err, "Không tải được danh sách bài giảng. Vui lòng thử lại."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    fetchLectures(debouncedSearch, sort);
  }, [user, debouncedSearch, sort, fetchLectures]);

  const handleCreateLecture = async (title: string, file: File | null) => {
    const lecRes = await apiFetch("/api/v1/lectures", {
      method: "POST",
      body: JSON.stringify({ title }),
    });
    const newLec = await lecRes.json();

    if (file) {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("sort_order", "0");

      await apiFetch(`/api/v1/lectures/${newLec.id}/upload`, {
        method: "POST",
        body: formData,
      });
    }

    router.push(`/lecture/${newLec.slug}`);
  };

  const toggleSort = () => {
    setSort((s) => (s === "created_at_desc" ? "created_at_asc" : "created_at_desc"));
  };

  const handleDeleteLectureClick = (slug: string, title: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDeleteConfirm({ slug, title });
  };

  const handleDeleteLectureConfirm = async () => {
    if (!deleteConfirm) return;
    const { slug } = deleteConfirm;
    setDeletingSlug(slug);
    try {
      await apiFetch(`/api/v1/lectures/${slug}`, { method: "DELETE" });
      setLectures((prev) => prev.filter((x) => x.lecture.slug !== slug));
      setTotalCount((c) => Math.max(0, c - 1));
      setDeleteConfirm(null);
    } catch (err) {
      console.error(err);
      alert(getUserMessage(err, "Không thể xóa bài giảng. Vui lòng thử lại."));
    } finally {
      setDeletingSlug(null);
    }
  };

  const emptyLibrary = totalCount === 0 && !loading && !errorMsg && !debouncedSearch.trim();
  const noSearchResults = !loading && !errorMsg && debouncedSearch.trim() && lectures.length === 0 && totalCount > 0;
  const showLibrary = !emptyLibrary;

  return (
    <div style={{ width: "100%", minHeight: "100vh", background: "var(--bg)", color: "var(--text)", fontFamily: "var(--font-sans)", overflowX: "hidden", position: "relative" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap');
        @keyframes snBlink { 0%,100% { opacity:1 } 50% { opacity:0.25 } }
        @keyframes snShimmer { 0% { opacity:0.55 } 50% { opacity:0.85 } 100% { opacity:0.55 } }
        .sn-blink { animation: snBlink 1.1s infinite; }
        .sn-skeleton { background: var(--surface-2); animation: snShimmer 1.4s ease-in-out infinite; }
        .sn-card  { transition: transform .16s, box-shadow .16s, border-color .16s; }
        .sn-card:hover { transform: translateY(-3px); box-shadow: 0 14px 30px -16px rgba(60,40,120,.34); border-color: var(--primary) !important; }
        .sn-zone  { transition: background .16s, border-color .16s; }
        .sn-zone:hover { border-color: var(--primary) !important; }
        .sn-btn   { transition: transform .14s, box-shadow .14s; }
        .sn-btn:hover { transform: translateY(-1px); }
        .sn-search-input { min-width: 0; flex: 1; box-sizing: border-box; }

        @media (max-width: 1024px) { .sn-gallery { grid-template-columns: repeat(3,1fr) !important; } }
        @media (max-width: 768px) {
          .sn-header  { padding: 0 20px !important; gap: 10px !important; }
          .sn-content { padding: 28px 20px 48px !important; }
          .sn-gallery { grid-template-columns: repeat(2,1fr) !important; gap: 12px !important; }
          .sn-step-guide { grid-template-columns: 1fr !important; }
          .sn-toolbar { flex-direction: column !important; align-items: stretch !important; }
          .sn-toolbar-row { width: 100% !important; }
          .sn-search-wrap { width: 100% !important; flex: 1 1 100% !important; }
        }
        @media (max-width: 640px) {
          .sn-header  { padding: 0 16px !important; }
          .sn-content { padding: 20px 16px 40px !important; }
          .sn-h1 { font-size: 22px !important; }
          .sn-gallery { grid-template-columns: repeat(2,1fr) !important; }
          .sn-modal-inner { width: calc(100vw - 32px) !important; border-radius: 18px !important; }
          .sn-chip-label { display: none !important; }
          .sn-cta-wrap { width: 100% !important; padding: 0 4px !important; }
          .sn-cta-wrap .sn-btn { width: 100% !important; }
        }
        @media (max-width: 420px) {
          .sn-gallery { grid-template-columns: 1fr !important; }
        }
      `}</style>

      <header className="sn-header" style={{ height: 60, display: "flex", alignItems: "center", gap: 14, padding: "0 32px", borderBottom: "1px solid var(--border)", background: "var(--surface)", position: "sticky", top: 0, zIndex: 20 }}>
        <Logo size={30} />
        <div style={{ flex: 1 }} />
        <ThemeToggle />
        <UserChip />
      </header>

      <div className="sn-content" style={{ maxWidth: 1080, margin: "0 auto", padding: "40px 32px 56px" }}>
        <div style={{ textAlign: "center", marginBottom: 30 }}>
          <h1 className="sn-h1" style={{ fontSize: 32, fontWeight: 800, letterSpacing: -0.8, margin: "0 0 8px", color: "var(--text)" }}>
            Chào {firstName}, thêm bài giảng mới
          </h1>
          <p style={{ fontSize: 16, color: "var(--text-2)", margin: 0, lineHeight: 1.55 }}>
            Tải tài liệu lên — Synthnote sẽ tóm tắt và tạo ghi chú, flashcard, quiz.
          </p>
        </div>

        <div className="sn-cta-wrap" style={{ display: "flex", justifyContent: "center", marginBottom: 6 }}>
          <button onClick={() => setCreating(true)} className="sn-btn" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 10, border: "none", borderRadius: 16, padding: "15px 32px", cursor: "pointer", fontFamily: "inherit", color: "#fff", background: "linear-gradient(135deg,var(--primary),var(--primary-2))", boxShadow: "0 14px 30px -12px var(--primary)" }}>
            <Icon name="plus" size={20} stroke="#fff" sw={2.4} />
            <span style={{ fontSize: 16, fontWeight: 700 }}>Tạo bài giảng</span>
          </button>
        </div>

        {errorMsg && (
          <div style={{ marginTop: 24, padding: "14px 16px", borderRadius: 12, background: "oklch(0.95 0.04 25)", border: "1px solid oklch(0.85 0.08 25)", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <span style={{ flex: 1, fontSize: 13.5, color: "oklch(0.45 0.12 25)", minWidth: 200 }}>{errorMsg}</span>
            <button onClick={() => fetchLectures(debouncedSearch, sort)} style={{ border: "1px solid oklch(0.75 0.1 25)", borderRadius: 8, padding: "6px 14px", background: "var(--surface)", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 600, color: "oklch(0.45 0.12 25)" }}>
              Thử lại
            </button>
          </div>
        )}

        {emptyLibrary ? (
          <div style={{ marginTop: 40 }}>
            <div style={{ textAlign: "center", marginBottom: 18 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text)" }}>Bắt đầu trong 3 bước</div>
              <div style={{ fontSize: 13.5, color: "var(--text-2)", marginTop: 2 }}>Chưa có bài giảng nào — thêm bài đầu tiên ở trên.</div>
            </div>
            <StepGuide />
          </div>
        ) : showLibrary && (
          <div style={{ marginTop: 42 }}>
            <div className="sn-toolbar" style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
              <div className="sn-toolbar-row" style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0, color: "var(--text)" }}>Thư viện bài giảng</h2>
                <span style={{ fontSize: 13, color: "var(--text-3)" }}>{debouncedSearch.trim() ? lectures.length : totalCount}</span>
              </div>
              <div style={{ flex: 1, minWidth: 12 }} className="sn-toolbar-spacer" />
              <div className="sn-search-wrap sn-toolbar-row" style={{ display: "flex", alignItems: "center", gap: 8, flex: "1 1 240px", maxWidth: 360 }}>
                <div className="sn-search" style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, border: "1px solid var(--border)", borderRadius: 10, padding: "7px 12px", background: "var(--surface)", minWidth: 0 }}>
                  <Icon name="search" size={15} stroke="var(--text-3)" />
                  <input
                    className="sn-search-input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm theo tên bài giảng…"
                    style={{ border: "none", outline: "none", background: "transparent", fontFamily: "inherit", fontSize: 13.5, color: "var(--text)", width: "100%" }}
                  />
                </div>
                <button
                  onClick={toggleSort}
                  style={{ flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 7, border: "1px solid var(--border)", background: "var(--surface)", borderRadius: 9, padding: "7px 12px", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600, color: "var(--text-2)", whiteSpace: "nowrap" }}
                >
                  <Icon name="list" size={14} stroke="var(--text-2)" />
                  {sort === "created_at_desc" ? "Mới nhất" : "Cũ nhất"}
                </button>
              </div>
            </div>

            {loading ? (
              <div className="sn-gallery" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 16 }}>
                {Array.from({ length: 4 }, (_, i) => <LectureCardSkeleton key={i} />)}
              </div>
            ) : noSearchResults ? (
              <div style={{ textAlign: "center", padding: "48px 16px", color: "var(--text-2)", fontSize: 14 }}>
                Không tìm thấy bài giảng phù hợp.
              </div>
            ) : (
              <div className="sn-gallery" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 16 }}>
                {lectures.map((item) => (
                  <Link key={item.lecture.id} href={`/lecture/${item.lecture.slug}`} style={{ textDecoration: "none", display: "block" }}>
                    <LectureCard
                      item={item}
                      deleting={deletingSlug === item.lecture.slug}
                      onDelete={(e) => handleDeleteLectureClick(item.lecture.slug, item.lecture.title, e)}
                    />
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <CreateLectureModal
        open={creating}
        onClose={() => setCreating(false)}
        onConfirm={handleCreateLecture}
      />
      <ConfirmDialog
        open={!!deleteConfirm}
        title="Xóa bài giảng"
        message={
          deleteConfirm ? (
            <>
              Xóa bài giảng{" "}
              <strong style={{ fontWeight: 700, color: "var(--text)" }}>{deleteConfirm.title}</strong>?
              <br />
              <br />
              Mọi bản ghi âm và dữ liệu AI sẽ bị xóa vĩnh viễn.
            </>
          ) : null
        }
        busy={!!deletingSlug}
        onCancel={() => !deletingSlug && setDeleteConfirm(null)}
        onConfirm={handleDeleteLectureConfirm}
      />
    </div>
  );
}
