"use client";

import { useState, useRef } from "react";
import { LECTURE, TAB_DEFS, useIsMobile, L, tx, Lang, Icon, Logo, LangToggle, Tag, Stamp, MindmapView, FlashcardView, QuizView } from "./notes-shared";

function toSec(mmss: string) {
  const [m, s] = mmss.split(":").map(Number);
  return m * 60 + s;
}
function fmt(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const TOTAL = toSec("48:12");
const BARS = 80;

export default function StudioB() {
  const [lang, setLang] = useState<Lang>("vi");
  const [tab, setTab] = useState("notes");
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const isMobile = useIsMobile(768);

  const sectionTimes = LECTURE.sections.map((s) => toSec(s.t));
  const activeIdx = sectionTimes.reduce((best, t, i) => (t <= cur ? i : best), 0);

  const transcript = [
    { t: "28:30", vi: "Vậy để cực tiểu hóa J(θ), ta sử dụng thuật toán Gradient Descent.", en: "So to minimise J(θ), we use the Gradient Descent algorithm." },
    { t: "28:42", vi: "Ý tưởng: đi theo hướng dốc xuống của hàm mất mát.", en: "The idea: walk down the slope of the loss function." },
    { t: "28:55", vi: "Quy tắc cập nhật: θⱼ := θⱼ − α · ∂J/∂θⱼ.", en: "Update rule: θⱼ := θⱼ − α · ∂J/∂θⱼ." },
    { t: "29:10", vi: "Và α chính là learning rate — tốc độ học.", en: "And α is the learning rate — how fast we learn." },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", background: "var(--bg)", fontFamily: "var(--font-sans)", color: "var(--text)" } as React.CSSProperties}>
      {/* Header */}
      <header style={{ height: 56, display: "flex", alignItems: "center", padding: "0 16px", gap: 12, borderBottom: "1px solid var(--border)", background: "var(--surface)", flexShrink: 0 }}>
        <Logo size={28} lang={lang} />
        <div style={{ height: 20, width: 1, background: "var(--border)" }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <span style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "block" }}>{L(LECTURE.title, lang)}</span>
          <span style={{ fontSize: 11, color: "var(--text-3)" }}>{L(LECTURE.course, lang)}</span>
        </div>
        <LangToggle lang={lang} setLang={setLang} />
      </header>

      {/* Body */}
      <div style={{ flex: 1, display: "flex", flexDirection: isMobile ? "column" : "row", overflow: "hidden" }}>

        {/* Left — Media player */}
        <div style={{ width: isMobile ? "100%" : "54%", flexShrink: 0, display: "flex", flexDirection: "column", overflowY: isMobile ? "visible" : "auto", borderRight: isMobile ? "none" : "1px solid var(--border)", borderBottom: isMobile ? "1px solid var(--border)" : "none" }}>
          {/* Video placeholder */}
          <div style={{ position: "relative", width: "100%", aspectRatio: "16/9", background: "oklch(0.13 0.02 286)", flexShrink: 0 }}>
            <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(160deg,oklch(0.22 0.05 286),oklch(0.12 0.015 286))" }}>
              <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
                <div style={{ width: 64, height: 64, borderRadius: "50%", background: "rgba(255,255,255,.08)", backdropFilter: "blur(8px)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", border: "1.5px solid rgba(255,255,255,.12)" }} onClick={() => setPlaying((p) => !p)}>
                  <Icon name={playing ? "pause" : "play"} size={28} stroke="#fff" />
                </div>
                <span style={{ fontSize: 12, color: "rgba(255,255,255,.45)", fontFamily: "var(--font-mono)" }}>{fmt(cur)} / {fmt(TOTAL)}</span>
              </div>
            </div>
            <div style={{ position: "absolute", top: 12, right: 12, display: "flex", gap: 8 }}>
              <button style={{ padding: "5px 10px", borderRadius: 7, background: "rgba(0,0,0,.5)", border: "1px solid rgba(255,255,255,.1)", color: "rgba(255,255,255,.75)", fontSize: 11, cursor: "pointer", fontFamily: "inherit" }}>HD</button>
              <button style={{ padding: "5px", borderRadius: 7, background: "rgba(0,0,0,.5)", border: "1px solid rgba(255,255,255,.1)", color: "rgba(255,255,255,.75)", cursor: "pointer" }}>
                <Icon name="expand" size={14} stroke="currentColor" />
              </button>
            </div>
          </div>

          <div style={{ padding: isMobile ? "14px 14px 16px" : "18px 20px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
            {/* Waveform */}
            <div>
              <div style={{ display: "flex", alignItems: "flex-end", height: 48, gap: 2, cursor: "pointer", overflow: "hidden" }}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const pct = (e.clientX - rect.left) / rect.width;
                  setCur(Math.round(pct * TOTAL));
                }}>
                {Array.from({ length: BARS }, (_, i) => {
                  const pct = i / BARS;
                  const barsec = pct * TOTAL;
                  const past = barsec <= cur;
                  const h = 16 + Math.sin(i * 0.4) * 8 + Math.sin(i * 1.1) * 6 + Math.random() * 4;
                  return <div key={i} style={{ flex: 1, height: `${Math.max(4, h)}px`, borderRadius: 2, background: past ? "var(--primary)" : "var(--surface-2)", opacity: past ? 1 : 0.5, transition: "background .1s" }} />;
                })}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4, fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--text-3)" }}>
                <span>{fmt(0)}</span><span>{fmt(cur)}</span><span>{fmt(TOTAL)}</span>
              </div>
            </div>

            {/* Playback controls */}
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <button onClick={() => setCur((c) => Math.max(0, c - 10))} style={{ padding: "7px 13px", borderRadius: 9, border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-2)", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>-10s</button>
              <button onClick={() => setPlaying((p) => !p)} style={{ width: 44, height: 44, borderRadius: "50%", background: "var(--primary)", border: "none", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                <Icon name={playing ? "pause" : "play"} size={20} stroke="#fff" />
              </button>
              <button onClick={() => setCur((c) => Math.min(TOTAL, c + 10))} style={{ padding: "7px 13px", borderRadius: 9, border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-2)", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>+10s</button>
              <div style={{ flex: 1 }} />
              <Icon name="volume" size={18} stroke="var(--text-3)" />
            </div>

            {/* Chapter chips */}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {LECTURE.sections.map((s, i) => (
                <button key={i} onClick={() => setCur(toSec(s.t))} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 11px", borderRadius: 999, border: `1px solid ${activeIdx === i ? "var(--primary)" : "var(--border)"}`, background: activeIdx === i ? "var(--primary-soft)" : "transparent", color: activeIdx === i ? "var(--primary)" : "var(--text-3)", fontSize: 11.5, fontWeight: 500, cursor: "pointer", fontFamily: "inherit", transition: "all .14s" }}>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: 10 }}>{s.t}</span>
                  {L(s.h, lang)}
                </button>
              ))}
            </div>

            {/* Transcript */}
            <div style={{ background: "var(--surface-2)", borderRadius: 12, padding: "12px 14px" }}>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.7, color: "var(--text-3)", marginBottom: 10 }}>{tx(lang, "PHIÊN ÂM TRỰC TIẾP", "LIVE TRANSCRIPT")}</div>
              {transcript.map((line, i) => (
                <div key={i} style={{ display: "flex", gap: 10, marginBottom: 7 }}>
                  <Stamp>{line.t}</Stamp>
                  <span style={{ fontSize: 13, color: "var(--text-2)", lineHeight: 1.5 }}>{L(line, lang)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right — Notes panel */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {/* Tabs */}
          <div style={{ display: "flex", gap: 2, overflowX: "auto", padding: "10px 16px 0", borderBottom: "1px solid var(--border)", flexShrink: 0 }}>
            {TAB_DEFS.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: "9px 9px 0 0", border: "none", borderBottom: tab === t.id ? "2px solid var(--primary)" : "2px solid transparent", background: "transparent", color: tab === t.id ? "var(--primary)" : "var(--text-3)", fontSize: 13, fontWeight: tab === t.id ? 700 : 500, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap", flexShrink: 0, transition: "color .14s" }}>
                <Icon name={t.icon} size={14} stroke="currentColor" />
                {!isMobile && L(t, lang)}
              </button>
            ))}
          </div>

          {/* Tab content */}
          <div style={{ flex: 1, overflowY: "auto", padding: isMobile ? "14px 14px 32px" : "18px 20px 40px" }}>
            {tab === "notes" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {LECTURE.sections.map((s, i) => (
                  <div key={i} style={{ background: activeIdx === i ? "var(--primary-soft)" : "var(--surface)", borderRadius: 13, border: `1.5px solid ${activeIdx === i ? "var(--primary)" : "var(--border)"}`, padding: "14px 16px", cursor: "pointer", transition: "all .15s" }} onClick={() => setCur(toSec(s.t))}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 8 }}>
                      <Stamp active={activeIdx === i}>{s.t}</Stamp>
                      <span style={{ fontSize: 13.5, fontWeight: 700 }}>{L(s.h, lang)}</span>
                    </div>
                    <p style={{ fontSize: 13, color: "var(--text-2)", lineHeight: 1.6, margin: 0 }}>{L(s.body, lang)}</p>
                  </div>
                ))}
              </div>
            )}
            {tab === "summary" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ background: "linear-gradient(135deg,var(--primary),var(--primary-2))", borderRadius: 14, padding: "18px 20px", color: "#fff" }}>
                  <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.8, textTransform: "uppercase", letterSpacing: 0.7, marginBottom: 8 }}>{tx(lang, "TÓM TẮT", "SUMMARY")}</div>
                  <p style={{ fontSize: 13.5, lineHeight: 1.65, margin: 0 }}>{L(LECTURE.summary, lang)}</p>
                </div>
                {LECTURE.keyPoints.map((k, i) => (
                  <div key={i} style={{ display: "flex", gap: 10, padding: "12px 14px", background: "var(--surface)", borderRadius: 11, border: "1px solid var(--border)" }}>
                    <Stamp>{k.t}</Stamp>
                    <span style={{ fontSize: 13, color: "var(--text-2)", lineHeight: 1.5 }}>{L(k, lang)}</span>
                  </div>
                ))}
              </div>
            )}
            {tab === "mindmap" && <div style={{ overflowX: "auto" }}><MindmapView lang={lang} compact /></div>}
            {tab === "cards" && <FlashcardView lang={lang} />}
            {tab === "quiz" && <QuizView lang={lang} />}
          </div>
        </div>
      </div>
    </div>
  );
}
