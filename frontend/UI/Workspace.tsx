"use client";

import { useState } from "react";
import { LECTURE, useIsMobile, L, tx, Lang, Icon, Logo, LangToggle, Tag, Stamp, MindmapView, FlashcardView, QuizView } from "./notes-shared";

type CardId = "summary" | "notes" | "mindmap" | "cards" | "terms" | "quiz";

const CARDS: { id: CardId; icon: string; vi: string; en: string; span2?: boolean; rowspan?: boolean; accent?: boolean }[] = [
  { id: "summary", icon: "list", vi: "Tóm tắt", en: "Summary", span2: true, accent: true },
  { id: "notes", icon: "doc", vi: "Ghi chú", en: "Notes", rowspan: true },
  { id: "mindmap", icon: "map", vi: "Mindmap", en: "Mindmap" },
  { id: "cards", icon: "cards", vi: "Flashcard", en: "Flashcards" },
  { id: "terms", icon: "bookmark", vi: "Từ khóa", en: "Key terms" },
  { id: "quiz", icon: "quiz", vi: "Quiz", en: "Quiz" },
];

interface CCardProps {
  card: (typeof CARDS)[0];
  lang: Lang;
  active: boolean;
  onClick: () => void;
}

function CCard({ card, lang, active, onClick }: CCardProps) {
  const isAccent = card.accent && !active;
  return (
    <div onClick={onClick} style={{ background: isAccent ? "linear-gradient(140deg,var(--primary),var(--primary-2))" : active ? "var(--primary-soft)" : "var(--surface)", border: `1.5px solid ${active ? "var(--primary)" : isAccent ? "transparent" : "var(--border)"}`, borderRadius: 16, padding: "16px 18px", cursor: "pointer", display: "flex", flexDirection: "column", gap: 8, transition: "all .15s", gridRow: card.rowspan ? "span 2" : undefined, gridColumn: card.span2 ? "span 2" : undefined, minHeight: card.rowspan ? 280 : card.span2 ? 140 : 130 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 32, height: 32, borderRadius: 9, background: isAccent ? "rgba(255,255,255,.18)" : active ? "var(--primary)" : "var(--primary-soft)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon name={card.icon} size={16} stroke={isAccent || active ? "#fff" : "var(--primary)"} />
          </div>
          <span style={{ fontSize: 13.5, fontWeight: 700, color: isAccent ? "#fff" : active ? "var(--primary)" : "var(--text)" }}>{L(card, lang)}</span>
        </div>
        <div style={{ width: 20, height: 20, borderRadius: 6, background: isAccent ? "rgba(255,255,255,.15)" : "var(--surface-2)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2 }}>
          {[0, 1, 2].map((j) => <span key={j} style={{ width: 3, height: 3, borderRadius: "50%", background: isAccent ? "rgba(255,255,255,.5)" : "var(--text-3)" }} />)}
        </div>
      </div>
      {card.id === "summary" && (
        <p style={{ fontSize: 13.5, lineHeight: 1.55, margin: 0, color: isAccent ? "rgba(255,255,255,.9)" : "var(--text-2)", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical" }}>
          {L(LECTURE.summary, lang)}
        </p>
      )}
      {card.id === "notes" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1, overflow: "hidden" }}>
          {LECTURE.sections.slice(0, 3).map((s, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
              <Stamp>{s.t}</Stamp>
              <span style={{ fontSize: 12.5, color: "var(--text-2)", lineHeight: 1.4 }}>{L(s.h, lang)}</span>
            </div>
          ))}
        </div>
      )}
      {card.id === "mindmap" && <div style={{ fontSize: 12, color: "var(--text-3)" }}>{LECTURE.mindmap.branches.map(b => L(b, lang)).join("  ·  ")}</div>}
      {card.id === "cards" && <div style={{ fontSize: 12, color: "var(--text-3)" }}>{LECTURE.flashcards.length} {tx(lang, "thẻ", "cards")}</div>}
      {card.id === "terms" && <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 2 }}>{LECTURE.terms.slice(0, 3).map((t, i) => <Tag key={i}>{L(t.term, lang)}</Tag>)}</div>}
      {card.id === "quiz" && <div style={{ fontSize: 12, color: "var(--text-3)" }}>1 {tx(lang, "câu hỏi", "question")}</div>}
    </div>
  );
}

const CHAT_MSGS = [
  { role: "user" as const, vi: "Tại sao cần chuẩn hóa đặc trưng trước khi chạy Gradient Descent?", en: "Why do we need to normalise features before running Gradient Descent?" },
  { role: "ai" as const, vi: "Nếu các đặc trưng có khoảng giá trị rất khác nhau, bề mặt mất mát sẽ rất dài và hẹp theo một hướng. Gradient Descent sẽ phải dùng bước rất nhỏ để tránh dao động, dẫn đến hội tụ rất chậm. Chuẩn hóa giúp bề mặt đối xứng hơn.", en: "If features have very different ranges, the loss surface is elongated in one direction. Gradient Descent needs tiny steps to avoid oscillating, so it converges very slowly. Normalising makes the surface more symmetric." },
];

export default function WorkspaceC() {
  const [lang, setLang] = useState<Lang>("vi");
  const [activeCard, setActiveCard] = useState<CardId>("summary");
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMsg, setChatMsg] = useState("");
  const isMobile = useIsMobile(768);

  const ModalContent = () => (
    <div style={{ display: "flex", flexDirection: "column", gap: 20, padding: "4px 0 16px" }}>
      {activeCard === "summary" && (
        <>
          <div style={{ background: "linear-gradient(135deg,var(--primary),var(--primary-2))", borderRadius: 16, padding: "20px 22px", color: "#fff" }}>
            <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.8, textTransform: "uppercase", letterSpacing: 0.7, marginBottom: 10 }}>{tx(lang, "TÓM TẮT BÀI GIẢNG", "LECTURE SUMMARY")}</div>
            <p style={{ fontSize: 14.5, lineHeight: 1.65, margin: 0 }}>{L(LECTURE.summary, lang)}</p>
          </div>
          {LECTURE.keyPoints.map((k, i) => (
            <div key={i} style={{ display: "flex", gap: 12, padding: "12px 14px", background: "var(--surface)", borderRadius: 12, border: "1px solid var(--border)" }}>
              <Stamp>{k.t}</Stamp>
              <span style={{ fontSize: 13, color: "var(--text-2)", lineHeight: 1.5 }}>{L(k, lang)}</span>
            </div>
          ))}
        </>
      )}
      {activeCard === "notes" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {LECTURE.sections.map((s, i) => (
            <div key={i} style={{ background: "var(--surface)", borderRadius: 13, border: "1px solid var(--border)", padding: "16px 18px" }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginBottom: 9 }}>
                <Stamp>{s.t}</Stamp>
                <span style={{ fontSize: 14, fontWeight: 700 }}>{L(s.h, lang)}</span>
                {s.tags.map((tg, j) => <Tag key={j}>{L(tg, lang)}</Tag>)}
              </div>
              <p style={{ fontSize: 13.5, color: "var(--text-2)", lineHeight: 1.65, margin: 0 }}>{L(s.body, lang)}</p>
            </div>
          ))}
        </div>
      )}
      {activeCard === "mindmap" && <MindmapView lang={lang} />}
      {activeCard === "cards" && <FlashcardView lang={lang} />}
      {activeCard === "quiz" && <QuizView lang={lang} />}
      {activeCard === "terms" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {LECTURE.terms.map((t, i) => (
            <div key={i} style={{ background: "var(--surface)", borderRadius: 12, border: "1px solid var(--border)", padding: "14px 16px" }}>
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{L(t.term, lang)}</div>
              <div style={{ fontSize: 13.5, color: "var(--text-2)", lineHeight: 1.5 }}>{L(t.def, lang)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const ChatPanel = ({ fullHeight = false }: { fullHeight?: boolean }) => (
    <div style={{ width: fullHeight ? "100%" : 330, flexShrink: 0, display: "flex", flexDirection: "column", height: fullHeight ? "100%" : "auto", background: "var(--surface)", borderLeft: fullHeight ? "none" : "1px solid var(--border)", borderTop: fullHeight ? "1px solid var(--border)" : "none" }}>
      <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 28, height: 28, borderRadius: 8, background: "linear-gradient(135deg,var(--primary),var(--primary-2))", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon name="sparkle" size={15} stroke="#fff" />
        </div>
        <span style={{ fontSize: 13.5, fontWeight: 700 }}>AI Chat</span>
        {fullHeight && <button onClick={() => setChatOpen(false)} style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer", color: "var(--text-3)", display: "flex" }}><Icon name="close" size={18} stroke="currentColor" /></button>}
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "14px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
        {CHAT_MSGS.map((m, i) => (
          <div key={i} style={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start" }}>
            <div style={{ maxWidth: "85%", background: m.role === "user" ? "var(--primary)" : "var(--surface-2)", color: m.role === "user" ? "#fff" : "var(--text)", padding: "10px 13px", borderRadius: m.role === "user" ? "13px 13px 4px 13px" : "13px 13px 13px 4px", fontSize: 13, lineHeight: 1.55 }}>
              {L(m, lang)}
            </div>
          </div>
        ))}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginTop: 4 }}>
          {[tx(lang, "Giải thích thêm?", "Explain more?"), tx(lang, "Ví dụ thực tế?", "Real example?")].map((c, i) => (
            <button key={i} style={{ padding: "6px 11px", borderRadius: 999, border: "1px solid var(--border)", background: "var(--bg)", color: "var(--text-2)", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>{c}</button>
          ))}
        </div>
      </div>
      <div style={{ padding: "10px 12px", borderTop: "1px solid var(--border)", display: "flex", gap: 8 }}>
        <input value={chatMsg} onChange={(e) => setChatMsg(e.target.value)} placeholder={tx(lang, "Hỏi về bài giảng...", "Ask about the lecture...")} style={{ flex: 1, padding: "9px 12px", borderRadius: 10, border: "1px solid var(--border)", background: "var(--bg)", fontSize: 13, fontFamily: "inherit", color: "var(--text)", outline: "none" }} />
        <button style={{ padding: "9px 13px", borderRadius: 10, background: "var(--primary)", border: "none", color: "#fff", cursor: "pointer", display: "flex", alignItems: "center" }}>
          <Icon name="arrowRight" size={16} stroke="#fff" />
        </button>
      </div>
    </div>
  );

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
      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
        {/* Bento grid area */}
        <div style={{ flex: 1, overflowY: "auto", padding: isMobile ? "14px 14px 80px" : "20px 24px" }}>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1.25fr 1fr", gap: 14, maxWidth: 900 }}>
            {CARDS.map((card) => (
              <CCard key={card.id} card={isMobile ? { ...card, span2: false, rowspan: false } : card} lang={lang} active={activeCard === card.id} onClick={() => setActiveCard(card.id)} />
            ))}
          </div>

          {/* Expanded card content (desktop inline, below bento) */}
          {!isMobile && (
            <div style={{ marginTop: 20, maxWidth: 900 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
                <div style={{ fontSize: 16, fontWeight: 800 }}>{L(CARDS.find((c) => c.id === activeCard)!, lang)}</div>
                <div style={{ height: 2, flex: 1, background: "var(--border)" }} />
              </div>
              <ModalContent />
            </div>
          )}
        </div>

        {/* Chat dock — desktop */}
        {!isMobile && <ChatPanel />}
      </div>

      {/* Mobile: floating chat button */}
      {isMobile && !chatOpen && (
        <button onClick={() => setChatOpen(true)} style={{ position: "fixed", bottom: 20, right: 20, width: 52, height: 52, borderRadius: "50%", background: "linear-gradient(135deg,var(--primary),var(--primary-2))", border: "none", boxShadow: "0 6px 20px -6px var(--primary)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", zIndex: 40 }}>
          <Icon name="chat" size={22} stroke="#fff" />
        </button>
      )}

      {/* Mobile: card expand modal */}
      {isMobile && activeCard && (
        <div style={{ position: "fixed", inset: "56px 0 0", zIndex: 30, background: "var(--bg)", overflowY: "auto", padding: "16px 16px 40px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
            <span style={{ fontSize: 16, fontWeight: 800 }}>{L(CARDS.find((c) => c.id === activeCard)!, lang)}</span>
            <button onClick={() => setActiveCard("summary")} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-3)" }}>
              <Icon name="close" size={20} stroke="currentColor" />
            </button>
          </div>
          <ModalContent />
        </div>
      )}

      {/* Mobile: chat overlay */}
      {isMobile && chatOpen && (
        <div style={{ position: "fixed", inset: "56px 0 0", zIndex: 50 }}>
          <ChatPanel fullHeight />
        </div>
      )}
    </div>
  );
}
