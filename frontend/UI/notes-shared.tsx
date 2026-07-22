"use client";

import { useState, useSyncExternalStore, useCallback, useEffect } from "react";
import Link from "next/link";

// ── Types ──
export type Lang = "vi" | "en";
export type Bilingual = { vi: string; en: string };
export type MindmapBranch = Bilingual & { kids: Bilingual[] };
export function L(obj: Bilingual, lang: Lang): string {
  return obj[lang] ?? obj.vi;
}
export const tx = (lang: Lang, vi: string, en: string) => (lang === "vi" ? vi : en);

// ── Responsive hook ──
export function useIsMobile(breakpoint = 768) {
  const subscribe = useCallback((cb: () => void) => {
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`);
    mq.addEventListener("change", cb);
    return () => mq.removeEventListener("change", cb);
  }, [breakpoint]);

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(`(max-width: ${breakpoint}px)`).matches,
    () => false,
  );
}

// ── Lecture data ──
export const LECTURE = {
  course: { vi: "CS229 · Nhập môn Học máy", en: "CS229 · Intro to Machine Learning" },
  title: { vi: "Hồi quy tuyến tính & Gradient Descent", en: "Linear Regression & Gradient Descent" },
  meta: { lecture: 4, duration: "48:12", date: { vi: "6 Th6, 2026", en: "Jun 6, 2026" } },
  summary: {
    vi: "Bài giảng xây dựng mô hình hồi quy tuyến tính từ trực giác hình học đến công thức toán, sau đó giới thiệu Gradient Descent như thuật toán tối ưu hàm mất mát. Trọng tâm là cách chọn learning rate và điều kiện hội tụ.",
    en: "The lecture builds linear regression from geometric intuition to its closed form, then introduces Gradient Descent as the optimiser for the loss. The focus is choosing the learning rate and the conditions for convergence.",
  },
  keyPoints: [
    { t: "02:14", vi: "Hồi quy dự đoán giá trị liên tục, khác với phân loại.", en: "Regression predicts continuous values, unlike classification." },
    { t: "08:40", vi: "Hàm giả thuyết hθ(x) = θ₀ + θ₁x là một đường thẳng.", en: "The hypothesis hθ(x) = θ₀ + θ₁x is a straight line." },
    { t: "17:05", vi: "Hàm mất mát MSE đo bình phương sai số trung bình.", en: "The MSE loss measures the mean squared error." },
    { t: "28:30", vi: "Gradient Descent cập nhật θ ngược hướng đạo hàm.", en: "Gradient Descent steps θ against the gradient." },
    { t: "39:50", vi: "Learning rate quá lớn gây phân kỳ, quá nhỏ thì chậm.", en: "Too large a learning rate diverges; too small is slow." },
  ],
  sections: [
    { t: "02:14", h: { vi: "Đặt vấn đề", en: "Problem setup" }, body: { vi: "Cho tập dữ liệu giá nhà theo diện tích, mục tiêu là tìm một hàm dự đoán giá từ diện tích. Đây là bài toán học có giám sát với đầu ra liên tục.", en: "Given house prices versus area, the goal is a function predicting price from area — a supervised problem with a continuous output." }, tags: [{ vi: "Giám sát", en: "Supervised" }, { vi: "Liên tục", en: "Continuous" }] },
    { t: "08:40", h: { vi: "Hàm giả thuyết", en: "The hypothesis" }, body: { vi: "Mô hình tuyến tính giả định quan hệ đường thẳng hθ(x) = θ₀ + θ₁x. Hai tham số θ₀ (chệch) và θ₁ (độ dốc) hoàn toàn xác định đường thẳng.", en: "The linear model assumes hθ(x) = θ₀ + θ₁x. The two parameters θ₀ (bias) and θ₁ (slope) fully define the line." }, tags: [{ vi: "Tham số", en: "Parameters" }] },
    { t: "17:05", h: { vi: "Hàm mất mát (MSE)", en: "The loss (MSE)" }, body: { vi: "J(θ) = ½m · Σ(hθ(xᵢ) − yᵢ)². Bình phương sai số phạt nặng các điểm lệch xa và tạo bề mặt mất mát lồi.", en: "J(θ) = ½m · Σ(hθ(xᵢ) − yᵢ)². Squaring penalises far-off points and yields a convex loss surface." }, tags: [{ vi: "Lồi", en: "Convex" }, { vi: "Cực tiểu", en: "Minimum" }] },
    { t: "28:30", h: { vi: "Gradient Descent", en: "Gradient Descent" }, body: { vi: "Lặp lại θⱼ := θⱼ − α · ∂J/∂θⱼ cho đến khi hội tụ. Mỗi bước đi ngược hướng dốc nhất của bề mặt mất mát.", en: "Repeat θⱼ := θⱼ − α · ∂J/∂θⱼ until convergence. Each step moves against the steepest slope of the loss surface." }, tags: [{ vi: "Lặp", en: "Iterative" }, { vi: "α", en: "α" }] },
  ],
  terms: [
    { term: { vi: "Learning rate (α)", en: "Learning rate (α)" }, def: { vi: "Độ lớn mỗi bước cập nhật tham số.", en: "The size of each parameter update step." } },
    { term: { vi: "Hội tụ", en: "Convergence" }, def: { vi: "Khi mất mát gần như không đổi qua các bước.", en: "When the loss barely changes between steps." } },
    { term: { vi: "Bề mặt lồi", en: "Convex surface" }, def: { vi: "Hàm có duy nhất một cực tiểu toàn cục.", en: "A function with a single global minimum." } },
  ],
  flashcards: [
    { q: { vi: "Gradient Descent tối ưu cái gì?", en: "What does Gradient Descent optimise?" }, a: { vi: "Hàm mất mát J(θ), bằng cách đi ngược hướng gradient.", en: "The loss J(θ), by stepping against the gradient." } },
    { q: { vi: "Learning rate quá lớn dẫn đến?", en: "A too-large learning rate causes?" }, a: { vi: "Dao động hoặc phân kỳ, không hội tụ.", en: "Oscillation or divergence — no convergence." } },
    { q: { vi: "Vì sao MSE dùng bình phương?", en: "Why does MSE square the error?" }, a: { vi: "Phạt nặng sai số lớn và tạo hàm lồi khả vi.", en: "It penalises large errors and gives a smooth convex function." } },
  ],
  quiz: {
    q: { vi: "Điều gì xảy ra khi learning rate α quá lớn?", en: "What happens when the learning rate α is too large?" },
    options: [
      { vi: "Hội tụ nhanh và ổn định", en: "Fast, stable convergence" },
      { vi: "Mất mát dao động hoặc phân kỳ", en: "The loss oscillates or diverges", correct: true },
      { vi: "Mô hình bị thiếu khớp", en: "The model underfits" },
      { vi: "Không ảnh hưởng gì", en: "No effect at all" },
    ],
  },
  mindmap: {
    root: { vi: "Hồi quy tuyến tính", en: "Linear Regression" },
    branches: [
      { vi: "Giả thuyết", en: "Hypothesis", kids: [{ vi: "θ₀, θ₁", en: "θ₀, θ₁" }, { vi: "Đường thẳng", en: "Line" }] },
      { vi: "Mất mát", en: "Loss", kids: [{ vi: "MSE", en: "MSE" }, { vi: "Lồi", en: "Convex" }] },
      { vi: "Tối ưu", en: "Optimise", kids: [{ vi: "Gradient Descent", en: "Gradient Descent" }, { vi: "α", en: "α" }] },
    ],
  },
};

// ── Tab defs ──
export const TAB_DEFS = [
  { id: "notes", icon: "doc", vi: "Ghi chú", en: "Notes" },
  { id: "summary", icon: "list", vi: "Tóm tắt", en: "Summary" },
  { id: "mindmap", icon: "map", vi: "Mindmap", en: "Mindmap" },
  { id: "cards", icon: "cards", vi: "Flashcard", en: "Flashcards" },
  { id: "quiz", icon: "quiz", vi: "Quiz", en: "Quiz" },
];

// ── Icons ──
const ICONS: Record<string, string> = {
  sparkle: "M12 2l1.6 5.2L19 9l-5.4 1.8L12 16l-1.6-5.2L5 9l5.4-1.8z M19 14l.8 2.4L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.6z",
  clock: "M12 7v5l3 2 M12 21a9 9 0 100-18 9 9 0 000 18z",
  play: "M8 5v14l11-7z",
  pause: "M8 5v14 M16 5v14",
  list: "M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01",
  doc: "M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z M14 3v6h6",
  cards: "M4 8h12v12H4z M8 4h12v12",
  map: "M9 6l-6 3v12l6-3 6 3 6-3V6l-6 3-6-3z M9 6v12 M15 9v12",
  quiz: "M9.1 9a3 3 0 115.8 1c0 2-3 3-3 3 M12 17h.01 M12 21a9 9 0 100-18 9 9 0 000 18z",
  chat: "M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z",
  search: "M21 21l-4.3-4.3 M11 18a7 7 0 100-14 7 7 0 000 14z",
  share: "M4 12v8h16v-8 M12 3v13 M8 7l4-4 4 4",
  mic: "M12 2a3 3 0 00-3 3v6a3 3 0 006 0V5a3 3 0 00-3-3z M19 10a7 7 0 01-14 0 M12 17v4",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
  bookmark: "M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z",
  plus: "M12 5v14 M5 12h14",
  check: "M20 6L9 17l-5-5",
  arrowRight: "M5 12h14 M13 6l6 6-6 6",
  refresh: "M21 12a9 9 0 11-3-6.7L21 8 M21 3v5h-5",
  grid: "M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z",
  upload: "M12 16V4 M8 8l4-4 4 4 M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2",
  volume: "M11 5L6 9H3v6h3l5 4z M16 9a4 4 0 010 6",
  dots: "M5 12h.01 M12 12h.01 M19 12h.01",
  expand: "M4 14v6h6 M20 10V4h-6 M14 10l6-6 M10 14l-6 6",
  close: "M18 6L6 18 M6 6l12 12",
  menu: "M3 6h18 M3 12h18 M3 18h18",
  bulb: "M9 18h6 M10 22h4 M12 2a7 7 0 017 7c0 2.43-1.25 4.57-3.13 5.8L15.5 17h-7l-.37-2.2A7 7 0 0112 2z",
  highlight: "M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7 M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4z",
};

export function Icon({ name, size = 18, stroke = "currentColor", sw = 1.7, fill = "none", style }: {
  name: string; size?: number; stroke?: string; sw?: number; fill?: string; style?: React.CSSProperties;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={stroke}
      strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, ...style }}>
      <path d={ICONS[name] ?? ""} />
    </svg>
  );
}

export function Logo({ size = 28, lang }: { size?: number; lang: Lang }) {
  return (
    <Link href="/home" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none" }}>
      <div style={{ width: size, height: size, borderRadius: size * 0.3, background: "linear-gradient(135deg,var(--primary),var(--primary-2))", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 14px -4px var(--primary)" }}>
        <Icon name="sparkle" size={size * 0.62} stroke="#fff" sw={1.6} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", lineHeight: 1 }}>
        <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: -0.3, color: "var(--text)" }}>Synthnote</span>
        <span style={{ fontSize: 10, color: "var(--text-3)", fontWeight: 500, marginTop: 2 }}>
          {lang === "vi" ? "AI tóm tắt bài giảng" : "AI lecture notes"}
        </span>
      </div>
    </Link>
  );
}

export function LangToggle({ lang, setLang, size = "md" }: { lang: Lang; setLang: (l: Lang) => void; size?: "sm" | "md" }) {
  const pad = size === "sm" ? "3px 9px" : "5px 11px";
  return (
    <div style={{ display: "inline-flex", background: "var(--surface-2)", borderRadius: 8, padding: 2, border: "1px solid var(--border)" }}>
      {(["vi", "en"] as Lang[]).map((l) => (
        <button key={l} onClick={() => setLang(l)} style={{ padding: pad, fontSize: 11, fontWeight: 600, borderRadius: 6, border: "none", cursor: "pointer", fontFamily: "inherit", letterSpacing: 0.3, background: lang === l ? "var(--surface)" : "transparent", color: lang === l ? "var(--primary)" : "var(--text-3)", boxShadow: lang === l ? "0 1px 3px rgba(0,0,0,.12)" : "none", transition: "all .14s" }}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

export function Tag({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "primary" }) {
  const c = tone === "primary" ? "var(--primary)" : "var(--text-2)";
  const bg = tone === "primary" ? "var(--primary-soft)" : "var(--surface-2)";
  return <span style={{ fontSize: 11, fontWeight: 600, color: c, background: bg, borderRadius: 999, padding: "3px 9px", lineHeight: 1.3, letterSpacing: 0.1 }}>{children}</span>;
}

export function Stamp({ children, active, onClick }: { children: React.ReactNode; active?: boolean; onClick?: () => void }) {
  return (
    <button onClick={onClick} style={{ fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 500, color: active ? "#fff" : "var(--primary)", background: active ? "var(--primary)" : "var(--primary-soft)", border: "none", borderRadius: 6, padding: "3px 7px", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4, lineHeight: 1.2, whiteSpace: "nowrap", transition: "all .14s" }}>
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M12 7v5l3 2" /><circle cx="12" cy="12" r="9" /></svg>
      {children}
    </button>
  );
}

// ── MindmapView ──
type MindmapSel = { branchIdx: number; kidIdx: number | null; px: number; py: number } | null;

export function MindmapView({ lang, mindmap, compact = false }: { lang: Lang; mindmap?: any; compact?: boolean }) {
  const mm = mindmap ?? LECTURE.mindmap;
  const branchColors = ["oklch(0.62 0.19 292)", "oklch(0.6 0.17 230)", "oklch(0.62 0.16 165)", "oklch(0.6 0.18 45)", "oklch(0.55 0.18 320)"];
  const H = compact ? 280 : 320;
  const [sel, setSel] = useState<MindmapSel>(null);

  if (!mm || !mm.root || !mm.branches) {
    return <div style={{ textAlign: "center", padding: 20, color: "var(--text-3)", fontSize: 13 }}>{lang === "vi" ? "Không có sơ đồ tư duy" : "No mindmap available"}</div>;
  }

  const selectedBranch: MindmapBranch | null = sel !== null ? (mm.branches[sel.branchIdx] ?? null) : null;
  const selectedLabel: string | null = selectedBranch
    ? sel!.kidIdx !== null
      ? L(selectedBranch.kids[sel!.kidIdx] ?? selectedBranch, lang)
      : L(selectedBranch, lang)
    : null;
  const selectedColor = sel !== null ? branchColors[sel.branchIdx % branchColors.length] : null;

  const handleSelect = (branchIdx: number, kidIdx: number | null, e: React.MouseEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const px = rect.right + 10;
    const py = rect.top + rect.height / 2;
    setSel((prev) => {
      if (prev && prev.branchIdx === branchIdx && prev.kidIdx === kidIdx) return null;
      return { branchIdx, kidIdx, px, py };
    });
  };

  const POPUP_W = 272;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const popupLeft = sel ? (sel.px + POPUP_W + 8 > vw ? sel.px - POPUP_W - (sel.kidIdx === null ? 160 : 110) : sel.px) : 0;
  const popupTop = sel ? Math.max(10, Math.min(sel.py - 40, vh - 220)) : 0;

  return (
    <div style={{ display: "flex", alignItems: "center", minHeight: H, justifyContent: "center", padding: "8px 0", overflow: "auto" }}>
      <style>{`@keyframes mmViewPopIn { from { opacity:0;transform:scale(0.93) } to { opacity:1;transform:scale(1) } }`}</style>

      <div style={{ display: "flex", alignItems: "center", gap: 0 }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", flexShrink: 0 }}>
          <div style={{ background: "linear-gradient(135deg,var(--primary),var(--primary-2))", color: "#fff", padding: "14px 18px", borderRadius: 14, fontWeight: 700, fontSize: 15, textAlign: "center", boxShadow: "0 8px 24px -8px var(--primary)", maxWidth: 130 }}>{L(mm.root, lang)}</div>
        </div>
        <svg width="48" height={H} style={{ flexShrink: 0 }}>
          {mm.branches.map((_: unknown, i: number) => {
            const y = (H / (mm.branches.length + 1)) * (i + 1);
            return <path key={i} d={`M0 ${H / 2} C24 ${H / 2}, 24 ${y}, 48 ${y}`} fill="none" stroke={branchColors[i % branchColors.length]} strokeWidth="2" opacity="0.5" />;
          })}
        </svg>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, flexShrink: 0 }}>
          {mm.branches.map((b: MindmapBranch, i: number) => {
            const c = branchColors[i % branchColors.length];
            const branchActive = sel?.branchIdx === i && sel?.kidIdx === null;
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <button
                  onClick={(e) => handleSelect(i, null, e)}
                  style={{
                    background: branchActive ? c : "var(--surface)",
                    border: `1.5px solid ${c}`,
                    color: branchActive ? "#fff" : "var(--text)",
                    padding: "9px 14px", borderRadius: 10, fontWeight: 600, fontSize: 13,
                    whiteSpace: "nowrap", cursor: "pointer", fontFamily: "inherit",
                    boxShadow: branchActive ? `0 4px 12px ${c}44` : "none",
                    transition: "all .15s",
                  }}
                >{L(b, lang)}</button>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {b.kids.map((k: Bilingual, j: number) => {
                    const kidActive = sel?.branchIdx === i && sel?.kidIdx === j;
                    return (
                      <div key={j} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ width: 14, height: 1.5, background: c, opacity: 0.5, flexShrink: 0 }} />
                        <button
                          onClick={(e) => handleSelect(i, j, e)}
                          style={{
                            fontSize: 12, color: kidActive ? c : "var(--text-2)",
                            background: kidActive ? `${c}14` : "var(--surface-2)",
                            border: `1px solid ${kidActive ? c : "transparent"}`,
                            padding: "4px 9px", borderRadius: 7, whiteSpace: "nowrap",
                            fontFamily: "var(--font-mono)", cursor: "pointer",
                            fontWeight: kidActive ? 700 : 400,
                            transition: "all .15s",
                          }}
                        >{L(k, lang)}</button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Floating popup */}
      {sel !== null && selectedBranch && (
        <>
          <div style={{ position: "fixed", inset: 0, zIndex: 998 }} onClick={() => setSel(null)} />
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed", left: popupLeft, top: popupTop, width: POPUP_W, zIndex: 999,
              background: "var(--surface, #fff)", borderRadius: 13,
              boxShadow: "0 12px 40px rgba(0,0,0,0.16), 0 2px 8px rgba(0,0,0,0.07)",
              border: `1.5px solid ${selectedColor!}55`,
              overflow: "hidden",
              animation: "mmViewPopIn 0.15s cubic-bezier(0.34,1.56,0.64,1)",
            }}
          >
            <div style={{ height: 3, background: selectedColor! }} />
            <div style={{ padding: "13px 15px 15px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7, flex: 1, minWidth: 0 }}>
                  <div style={{ width: 8, height: 8, borderRadius: "50%", background: selectedColor!, flexShrink: 0 }} />
                  <span style={{ fontWeight: 700, fontSize: 13.5, color: "var(--text, #111)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{selectedLabel}</span>
                </div>
                <button onClick={() => setSel(null)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 18, color: "#bbb", lineHeight: 1, paddingLeft: 8, flexShrink: 0 }}>×</button>
              </div>
              <div style={{ fontSize: 13, lineHeight: 1.7, color: "var(--text-2, #555)" }}>
                {sel.kidIdx === null
                  ? (lang === "vi"
                      ? `Nhánh này gồm ${selectedBranch.kids.length} mục: ${selectedBranch.kids.map((k: Bilingual) => L(k, lang)).join(", ")}.`
                      : `This branch has ${selectedBranch.kids.length} subtopics: ${selectedBranch.kids.map((k: Bilingual) => L(k, lang)).join(", ")}.`)
                  : (lang === "vi"
                      ? `Thuộc nhánh: ${L(selectedBranch, lang)}`
                      : `Under branch: ${L(selectedBranch, lang)}`)
                }
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ── FlashcardView ──
export function FlashcardView({ lang, cards: customCards }: { lang: Lang; cards?: any[] }) {
  const cards = customCards ?? LECTURE.flashcards;
  const [idx, setIdx] = useState(0);
  const [flip, setFlip] = useState(false);
  const go = (d: number) => {
    if (!cards || cards.length === 0) return;
    setFlip(false);
    setIdx((x) => (x + d + cards.length) % cards.length);
  };
  if (!cards || cards.length === 0) {
    return <div style={{ textAlign: "center", padding: 20, color: "var(--text-3)", fontSize: 13 }}>{lang === "vi" ? "Chưa có thẻ ghi nhớ." : "No flashcards available."}</div>;
  }
  const c = cards[idx];
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", width: "100%", alignItems: "center" }}>
        <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>{tx(lang, "Thẻ ghi nhớ", "Flashcards")}</h2>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--text-3)" }}>{idx + 1} / {cards.length}</span>
      </div>
      <div onClick={() => setFlip((f) => !f)} style={{ width: "100%", maxWidth: 460, height: 220, cursor: "pointer", perspective: 1200 }}>
        <div style={{ position: "relative", width: "100%", height: "100%", transition: "transform .5s", transformStyle: "preserve-3d", transform: flip ? "rotateY(180deg)" : "none" }}>
          <div style={{ position: "absolute", inset: 0, backfaceVisibility: "hidden", borderRadius: 18, background: "var(--surface)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 28, textAlign: "center", gap: 14, boxShadow: "0 8px 30px -12px rgba(0,0,0,.2)" }}>
            <Tag tone="primary">{tx(lang, "Câu hỏi", "Question")}</Tag>
            <div style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.4 }}>{L(c.q, lang)}</div>
            <span style={{ fontSize: 12, color: "var(--text-3)" }}>{tx(lang, "Chạm để xem đáp án", "Tap to flip")}</span>
          </div>
          <div style={{ position: "absolute", inset: 0, backfaceVisibility: "hidden", transform: "rotateY(180deg)", borderRadius: 18, background: "linear-gradient(150deg,var(--primary),var(--primary-2))", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 28, textAlign: "center", gap: 12, boxShadow: "0 8px 30px -10px var(--primary)" }}>
            <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.8, letterSpacing: 0.6, textTransform: "uppercase" }}>{tx(lang, "Đáp án", "Answer")}</span>
            <div style={{ fontSize: 15, fontWeight: 500, lineHeight: 1.5 }}>{L(c.a, lang)}</div>
          </div>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <button onClick={() => go(-1)} style={{ width: 40, height: 40, borderRadius: 10, border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-2)", cursor: "pointer", fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center" }}>←</button>
        <div style={{ display: "flex", gap: 6 }}>
          {cards.map((_: unknown, j: number) => <span key={j} style={{ width: 7, height: 7, borderRadius: 4, background: j === idx ? "var(--primary)" : "var(--border)" }} />)}
        </div>
        <button onClick={() => go(1)} style={{ width: 40, height: 40, borderRadius: 10, border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-2)", cursor: "pointer", fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center" }}>→</button>
      </div>
    </div>
  );
}

// ── QuizView ──
export function QuizView({ lang, quiz: customQuiz }: { lang: Lang; quiz?: any }) {
  // If customQuiz has a questions array, we use it. Otherwise, we wrap the customQuiz or fallback in an array.
  const questions = customQuiz?.questions || (customQuiz ? [customQuiz] : [LECTURE.quiz]);
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, { sel: number | null, checked: boolean }>>({});

  const q = questions[idx];
  const state = answers[idx] || { sel: null, checked: false };
  const sel = state.sel;
  const checked = state.checked;

  const setSel = (val: number | null) => {
    setAnswers(prev => ({
      ...prev,
      [idx]: { ...prev[idx], sel: val }
    }));
  };

  const setChecked = (val: boolean) => {
    setAnswers(prev => ({
      ...prev,
      [idx]: { ...prev[idx], checked: val }
    }));
  };

  // Reset index when quiz changes
  useEffect(() => {
    setIdx(0);
    setAnswers({});
  }, [customQuiz]);

  if (!q) {
    return <div style={{ textAlign: "center", padding: 20, color: "var(--text-3)", fontSize: 13 }}>{lang === "vi" ? "Chưa có câu hỏi trắc nghiệm." : "No quiz available."}</div>;
  }

  // Format question label and options dynamically if they are from backend
  const questionText = q.q ? L(q.q, lang) : (q.question || "");
  const options = q.options || [];

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>
          {customQuiz?.title || tx(lang, "Kiểm tra nhanh", "Quick quiz")}
        </h2>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--text-3)" }}>{idx + 1} / {questions.length}</span>
      </div>
      <p style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.5, margin: "0 0 16px" }}>{questionText}</p>
      <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
        {options.map((o: any, i: number) => {
          const isSel = sel === i;
          // Option can be a string (backend) or an object (mock)
          const optionText = typeof o === "string" ? o : L(o, lang);
          const correct = typeof o === "string" ? o === q.answer : o.correct;
          
          let bd = "var(--border)", bg = "var(--surface)", cc = "var(--text)";
          if (checked && correct) { bd = "oklch(0.6 0.16 150)"; bg = "oklch(0.95 0.05 150)"; cc = "oklch(0.4 0.12 150)"; }
          else if (checked && isSel && !correct) { bd = "oklch(0.6 0.18 25)"; bg = "oklch(0.96 0.04 25)"; cc = "oklch(0.45 0.15 25)"; }
          else if (isSel) { bd = "var(--primary)"; bg = "var(--primary-soft)"; }
          
          return (
            <button key={i} onClick={() => !checked && setSel(i)} style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left", padding: "12px 14px", borderRadius: 11, border: `1.5px solid ${bd}`, background: bg, color: cc, cursor: checked ? "default" : "pointer", fontFamily: "inherit", fontSize: 13.5, fontWeight: 500, transition: "all .15s" }}>
              <span style={{ width: 22, height: 22, flexShrink: 0, borderRadius: "50%", border: `1.5px solid ${isSel || (checked && correct) ? "currentColor" : "var(--border)"}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700 }}>
                {checked && correct ? "✓" : String.fromCharCode(65 + i)}
              </span>
              {optionText}
            </button>
          );
        })}
      </div>
      
      {checked && q.explanation && (
        <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: "var(--surface-2)", fontSize: 13.5, lineHeight: 1.5, color: "var(--text-2)", borderLeft: "3.5px solid var(--primary)" }}>
          <strong>{tx(lang, "Giải thích: ", "Explanation: ")}</strong>{q.explanation}
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16 }}>
        <button onClick={() => sel != null && setChecked(true)} disabled={sel == null} style={{ background: sel == null ? "var(--surface-2)" : "var(--primary)", color: sel == null ? "var(--text-3)" : "#fff", border: "none", borderRadius: 10, padding: "11px 20px", cursor: sel == null ? "default" : "pointer", fontFamily: "inherit", fontSize: 14, fontWeight: 600 }}>
          {checked ? tx(lang, "Đã kiểm tra", "Checked") : tx(lang, "Kiểm tra đáp án", "Check answer")}
        </button>
        
        {questions.length > 1 && (
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => setIdx(i => Math.max(0, i - 1))} disabled={idx === 0} style={{ padding: "8px 12px", border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-2)", borderRadius: 8, cursor: idx === 0 ? "default" : "pointer", opacity: idx === 0 ? 0.5 : 1 }}>
              {tx(lang, "Trước", "Prev")}
            </button>
            <button onClick={() => setIdx(i => Math.min(questions.length - 1, i + 1))} disabled={idx === questions.length - 1} style={{ padding: "8px 12px", border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-2)", borderRadius: 8, cursor: idx === questions.length - 1 ? "default" : "pointer", opacity: idx === questions.length - 1 ? 0.5 : 1 }}>
              {tx(lang, "Sau", "Next")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

