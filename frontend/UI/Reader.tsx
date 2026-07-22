"use client";

import { useState } from "react";
import { LECTURE, TAB_DEFS, useIsMobile, L, tx, Lang, Icon, Logo, LangToggle, Tag, Stamp, MindmapView, FlashcardView, QuizView } from "./notes-shared";

export default function ReaderA() {
  const [lang, setLang] = useState<Lang>("vi");
  const [tab, setTab] = useState("notes");
  const [activeSection, setActiveSection] = useState(0);
  const [showOutline, setShowOutline] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const isMobile = useIsMobile(900);

  const OutlineRail = () => (
    <aside style={{ width: isMobile ? "100%" : 236, flexShrink: 0, height: "100%", overflowY: "auto", padding: "20px 0", background: "var(--surface)", borderRight: "1px solid var(--border)" }}>
      <div style={{ padding: "0 16px 12px", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.8, color: "var(--text-3)" }}>
        {tx(lang, "NỘI DUNG", "OUTLINE")}
      </div>
      {LECTURE.sections.map((s, i) => (
        <div key={i} role="button" tabIndex={0} onClick={() => { setActiveSection(i); if (isMobile) setShowOutline(false); }} onKeyDown={(e) => e.key === "Enter" && setActiveSection(i)} style={{ display: "flex", width: "100%", alignItems: "flex-start", gap: 10, padding: "9px 16px", background: activeSection === i ? "var(--primary-soft)" : "transparent", borderLeft: `3px solid ${activeSection === i ? "var(--primary)" : "transparent"}`, cursor: "pointer", textAlign: "left", fontFamily: "inherit" }}>
          <Stamp>{s.t}</Stamp>
          <span style={{ fontSize: 13, fontWeight: activeSection === i ? 600 : 400, color: activeSection === i ? "var(--primary)" : "var(--text-2)", lineHeight: 1.4 }}>{L(s.h, lang)}</span>
        </div>
      ))}
      <div style={{ height: 16 }} />
      <div style={{ padding: "0 16px 12px", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.8, color: "var(--text-3)", marginTop: 8 }}>
        {tx(lang, "TỪ KHÓA", "TERMS")}
      </div>
      {LECTURE.terms.map((t, i) => (
        <div key={i} style={{ padding: "7px 16px" }}>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text)", display: "block" }}>{L(t.term, lang)}</span>
          <span style={{ fontSize: 11.5, color: "var(--text-3)", lineHeight: 1.4 }}>{L(t.def, lang)}</span>
        </div>
      ))}
    </aside>
  );

  const AIPanel = () => (
    <aside style={{ width: isMobile ? "100%" : 290, flexShrink: 0, height: "100%", overflowY: "auto", padding: 18, borderLeft: "1px solid var(--border)", background: "var(--surface)", display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.8, color: "var(--text-3)" }}>{tx(lang, "CÔNG CỤ AI", "AI TOOLS")}</div>
      <div style={{ background: "linear-gradient(135deg,var(--primary),var(--primary-2))", borderRadius: 14, padding: 16, color: "#fff" }}>
        <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, opacity: 0.85 }}>{tx(lang, "TÓM TẮT 60 GIÂY", "60s GIST")}</div>
        <p style={{ fontSize: 13, lineHeight: 1.55, margin: 0, opacity: 0.95 }}>{L(LECTURE.summary, lang)}</p>
      </div>
      <div style={{ background: "var(--surface-2)", borderRadius: 12, padding: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-3)", marginBottom: 10, textTransform: "uppercase", letterSpacing: 0.6 }}>{tx(lang, "ĐIỂM CHÍNH", "KEY POINTS")}</div>
        {LECTURE.keyPoints.map((k, i) => (
          <div key={i} style={{ display: "flex", gap: 10, marginBottom: 10, alignItems: "flex-start" }}>
            <Stamp>{k.t}</Stamp>
            <span style={{ fontSize: 13, color: "var(--text-2)", lineHeight: 1.45 }}>{L(k, lang)}</span>
          </div>
        ))}
      </div>
      <div style={{ background: "var(--surface-2)", borderRadius: 12, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: 0.6 }}>{tx(lang, "HỎI AI", "ASK AI")}</span>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {[tx(lang, "Giải thích learning rate", "Explain learning rate"), tx(lang, "Tóm tắt phần Gradient Descent", "Summarise Gradient Descent")].map((q, i) => (
            <button key={i} style={{ textAlign: "left", padding: "8px 11px", borderRadius: 8, border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-2)", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>{q}</button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          <input placeholder={tx(lang, "Hỏi về bài giảng...", "Ask about the lecture...")} style={{ flex: 1, padding: "8px 10px", borderRadius: 8, border: "1px solid var(--border)", background: "var(--bg)", fontSize: 12.5, fontFamily: "inherit", color: "var(--text)", outline: "none" }} />
          <button style={{ padding: "8px 12px", borderRadius: 8, background: "var(--primary)", border: "none", color: "#fff", cursor: "pointer" }}>
            <Icon name="arrowRight" size={15} stroke="#fff" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", background: "var(--bg)", fontFamily: "var(--font-sans)", color: "var(--text)" } as React.CSSProperties}>
      {/* Header */}
      <header style={{ height: 56, display: "flex", alignItems: "center", padding: "0 16px", gap: 12, borderBottom: "1px solid var(--border)", background: "var(--surface)", flexShrink: 0 }}>
        <Logo size={28} lang={lang} />
        <div style={{ height: 20, width: 1, background: "var(--border)" }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "block" }}>{L(LECTURE.title, lang)}</span>
          <span style={{ fontSize: 11, color: "var(--text-3)" }}>{L(LECTURE.course, lang)}</span>
        </div>
        {isMobile && (
          <>
            <button onClick={() => { setShowOutline((v) => !v); setShowAI(false); }} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid var(--border)", background: showOutline ? "var(--primary-soft)" : "var(--surface)", color: showOutline ? "var(--primary)" : "var(--text-2)", fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
              {tx(lang, "Mục lục", "Outline")}
            </button>
            <button onClick={() => { setShowAI((v) => !v); setShowOutline(false); }} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid var(--border)", background: showAI ? "var(--primary-soft)" : "var(--surface)", color: showAI ? "var(--primary)" : "var(--text-2)", fontSize: 11, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
              AI
            </button>
          </>
        )}
        <div style={{ marginLeft: isMobile ? 0 : "auto" }}>
          <LangToggle lang={lang} setLang={setLang} />
        </div>
      </header>

      {/* Mobile panel overlays */}
      {isMobile && showOutline && (
        <div style={{ position: "fixed", inset: "56px 0 0", zIndex: 50, background: "var(--surface)", overflowY: "auto" }}>
          <OutlineRail />
        </div>
      )}
      {isMobile && showAI && (
        <div style={{ position: "fixed", inset: "56px 0 0", zIndex: 50, background: "var(--surface)", overflowY: "auto" }}>
          <AIPanel />
        </div>
      )}

      {/* Body */}
      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
        {!isMobile && <OutlineRail />}

        {/* Main content */}
        <main style={{ flex: 1, overflowY: "auto", padding: isMobile ? "16px 16px 32px" : "24px 32px 48px" }}>
          {/* Lecture header */}
          <div style={{ marginBottom: 24 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
              <Tag tone="primary">{tx(lang, "Bài giảng", "Lecture")} {LECTURE.meta.lecture}</Tag>
              <Tag>{LECTURE.meta.duration}</Tag>
              <Tag>{L(LECTURE.meta.date, lang)}</Tag>
            </div>
            <h1 style={{ fontSize: isMobile ? 20 : 24, fontWeight: 800, margin: "0 0 4px", lineHeight: 1.3 }}>{L(LECTURE.title, lang)}</h1>
            <p style={{ fontSize: 13.5, color: "var(--text-3)", margin: 0 }}>{L(LECTURE.course, lang)}</p>
          </div>

          {/* Tabs */}
          <div style={{ display: "flex", gap: 4, overflowX: "auto", paddingBottom: 2, marginBottom: 24 }}>
            {TAB_DEFS.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 9, border: "none", background: tab === t.id ? "var(--primary)" : "var(--surface-2)", color: tab === t.id ? "#fff" : "var(--text-2)", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap", flexShrink: 0, transition: "all .14s" }}>
                <Icon name={t.icon} size={14} stroke="currentColor" />
                {L(t, lang)}
              </button>
            ))}
          </div>

          {/* Tab: Notes */}
          {tab === "notes" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {LECTURE.sections.map((s, i) => (
                <div key={i} onClick={() => setActiveSection(i)} style={{ background: "var(--surface)", borderRadius: 14, border: `1.5px solid ${activeSection === i ? "var(--primary)" : "var(--border)"}`, padding: "18px 20px", cursor: "pointer", borderLeft: activeSection === i ? "4px solid var(--primary)" : undefined, transition: "border-color .15s" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                    <Stamp active={activeSection === i}>{s.t}</Stamp>
                    <span style={{ fontSize: 14.5, fontWeight: 700 }}>{L(s.h, lang)}</span>
                    {s.tags.map((tg, j) => <Tag key={j}>{L(tg, lang)}</Tag>)}
                  </div>
                  <p style={{ fontSize: 13.5, color: "var(--text-2)", lineHeight: 1.65, margin: 0 }}>{L(s.body, lang)}</p>
                </div>
              ))}
            </div>
          )}

          {/* Tab: Summary */}
          {tab === "summary" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ background: "linear-gradient(135deg,var(--primary),var(--primary-2))", borderRadius: 16, padding: "20px 22px", color: "#fff" }}>
                <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.8, textTransform: "uppercase", letterSpacing: 0.7, marginBottom: 10 }}>{tx(lang, "TÓM TẮT BÀI GIẢNG", "LECTURE SUMMARY")}</div>
                <p style={{ fontSize: 14.5, lineHeight: 1.65, margin: 0 }}>{L(LECTURE.summary, lang)}</p>
              </div>
              <div style={{ background: "var(--surface)", borderRadius: 14, border: "1px solid var(--border)", padding: "18px 20px" }}>
                <div style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.7, color: "var(--text-3)", marginBottom: 14 }}>{tx(lang, "ĐIỂM CHÍNH", "KEY POINTS")}</div>
                {LECTURE.keyPoints.map((k, i) => (
                  <div key={i} style={{ display: "flex", gap: 12, marginBottom: 12, alignItems: "flex-start" }}>
                    <span style={{ width: 22, height: 22, borderRadius: "50%", background: "var(--primary-soft)", color: "var(--primary)", fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{i + 1}</span>
                    <div>
                      <span style={{ display: "block", marginBottom: 4 }}><Stamp>{k.t}</Stamp></span>
                      <p style={{ fontSize: 13.5, color: "var(--text)", lineHeight: 1.5, margin: 0 }}>{L(k, lang)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tab: Mindmap */}
          {tab === "mindmap" && (
            <div style={{ background: "var(--surface)", borderRadius: 16, border: "1px solid var(--border)", padding: "20px", overflowX: "auto" }}>
              <MindmapView lang={lang} />
            </div>
          )}

          {/* Tab: Flashcards */}
          {tab === "cards" && (
            <div style={{ background: "var(--surface)", borderRadius: 16, border: "1px solid var(--border)", padding: "24px" }}>
              <FlashcardView lang={lang} />
            </div>
          )}

          {/* Tab: Quiz */}
          {tab === "quiz" && (
            <div style={{ background: "var(--surface)", borderRadius: 16, border: "1px solid var(--border)", padding: "24px" }}>
              <QuizView lang={lang} />
            </div>
          )}
        </main>

        {!isMobile && <AIPanel />}
      </div>
    </div>
  );
}
