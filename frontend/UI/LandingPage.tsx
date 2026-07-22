"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { ThemeToggle } from "@/lib/theme";

const DETAIL_TAB_ICONS = ["mic", "sparkle", "map", "quiz", "chat", "doc"] as const;

/* ── Icons ── */
const ICONS: Record<string, string> = {
  sparkle: "M12 2l1.6 5.2L19 9l-5.4 1.8L12 16l-1.6-5.2L5 9l5.4-1.8z M19 14l.8 2.4L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.6z",
  upload:  "M12 16V4 M8 8l4-4 4 4 M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2",
  mic:     "M12 2a3 3 0 00-3 3v6a3 3 0 006 0V5a3 3 0 00-3-3z M19 10a7 7 0 01-14 0 M12 17v4",
  doc:     "M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z M14 3v6h6",
  volume:  "M11 5L6 9H3v6h3l5 4z M16 9a4 4 0 010 6",
  bolt:    "M13 2L4 14h7l-1 8 9-12h-7z",
  list:    "M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01",
  map:     "M9 6l-6 3v12l6-3 6 3 6-3V6l-6 3-6-3z M9 6v12 M15 9v12",
  cards:   "M4 8h12v12H4z M8 4h12v12",
  quiz:    "M9.1 9a3 3 0 115.8 1c0 2-3 3-3 3 M12 17h.01 M12 21a9 9 0 100-18 9 9 0 000 18z",
  clock:   "M12 7v5l3 2 M12 21a9 9 0 100-18 9 9 0 000 18z",
  share:   "M4 12v8h16v-8 M12 3v13 M8 7l4-4 4 4",
  refresh: "M21 12a9 9 0 11-3-6.7L21 8 M21 3v5h-5",
  arrowRight: "M5 12h14 M13 6l6 6-6 6",
  check:   "M20 6L9 17l-5-5",
  play:    "M8 5v14l11-7z",
  grid:    "M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z",
  bookmark: "M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z",
  chat:    "M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z",
  plus:    "M12 5v14 M5 12h14",
  home:    "M3 9.5L12 3l9 6.5V20a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1V9.5z",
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

function Logo({ size = 30 }: { size?: number }) {
  return (
    <Link href="/" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", minWidth: 0, flexShrink: 1 }}>
      <div style={{ width: size, height: size, borderRadius: size * 0.3, background: "linear-gradient(135deg,var(--primary),var(--primary-2))", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 14px -4px var(--primary)" }}>
        <Icon name="sparkle" size={size * 0.62} stroke="#fff" sw={1.6} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", lineHeight: 1 }}>
        <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: -0.3, color: "var(--text)" }}>Synthnote</span>
        <span className="sn-logo-tagline" style={{ fontSize: 10, color: "var(--text-3)", fontWeight: 500, marginTop: 2 }}>AI tóm tắt bài giảng</span>
      </div>
    </Link>
  );
}

function SectionTag({ label }: { label: string }) {
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "var(--primary-soft)", color: "var(--primary)", borderRadius: 999, padding: "6px 14px", fontSize: 12.5, fontWeight: 600, marginBottom: 16 }}>
      <Icon name="sparkle" size={13} stroke="var(--primary)" />{label}
    </div>
  );
}

function Arrow() {
  return (
    <div className="sn-pipeline-arrow" style={{ width: 44, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", alignSelf: "center" }}>
      <Icon name="arrowRight" size={22} stroke="var(--primary)" sw={1.8} style={{ opacity: 0.75 }} />
    </div>
  );
}

/* ── Mini mock: Home dashboard (/home) ── */
function DashboardScreenshot() {
  const cards = [
    { title: "Toán cao cấp — Buổi 5", badge: "2 bản ghi", status: "Đã tóm tắt", wave: true },
    { title: "Lý ĐTTT — Chương 3", badge: "1 bản ghi", status: "Chưa phiên âm", wave: true },
    { title: "Slide giới thiệu môn", badge: "1 tài liệu", status: "Đã lưu", wave: false },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "var(--bg)", overflow: "hidden" }}>
      <div style={{ height: 28, display: "flex", alignItems: "center", gap: 8, padding: "0 12px", borderBottom: "1px solid var(--border)", background: "var(--surface)", flexShrink: 0 }}>
        <div style={{ width: 16, height: 16, borderRadius: 5, background: "linear-gradient(135deg,var(--primary),var(--primary-2))", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon name="sparkle" size={9} stroke="#fff" sw={1.6} />
        </div>
        <span style={{ fontSize: 8, fontWeight: 700, color: "var(--text)" }}>Synthnote</span>
        <div style={{ flex: 1 }} />
        <div style={{ width: 18, height: 18, borderRadius: "50%", background: "linear-gradient(135deg,#a78bfa,#7c3aed)" }} />
      </div>
      <div style={{ flex: 1, padding: "14px 16px", overflow: "hidden" }}>
        <div style={{ textAlign: "center", marginBottom: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: -0.3, color: "var(--text)" }}>Chào bạn, thêm bài giảng mới</div>
          <div style={{ fontSize: 7.5, color: "var(--text-2)", marginTop: 3 }}>Tải tài liệu hoặc ghi âm trực tiếp</div>
        </div>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 5, borderRadius: 10, padding: "5px 12px", background: "linear-gradient(135deg,var(--primary),var(--primary-2))", color: "#fff", fontSize: 8, fontWeight: 700 }}>
            <Icon name="plus" size={10} stroke="#fff" sw={2.4} />Tạo bài giảng
          </div>
        </div>
        <div style={{ fontSize: 8, fontWeight: 700, color: "var(--text)", marginBottom: 8 }}>Thư viện bài giảng</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
          {cards.map((c, i) => (
            <div key={i} style={{ borderRadius: 8, border: "1px solid var(--border)", background: "var(--surface)", overflow: "hidden" }}>
              <div style={{ height: 44, background: "oklch(0.965 0.03 286)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                {c.wave ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 2, height: 24 }}>
                    {[10, 18, 28, 14, 22, 12, 26].map((h, j) => (
                      <span key={j} style={{ width: 3, height: h, borderRadius: 2, background: "var(--primary)", opacity: 0.75 }} />
                    ))}
                  </div>
                ) : (
                  <div style={{ width: 22, height: 28, borderRadius: 4, border: "1.5px solid var(--primary)", background: "var(--surface)", padding: "4px 3px", display: "flex", flexDirection: "column", gap: 2 }}>
                    {[1, 0.7, 0.85].map((w, j) => (
                      <span key={j} style={{ height: 2, borderRadius: 1, background: "var(--primary)", opacity: 0.6, width: `${w * 100}%` }} />
                    ))}
                  </div>
                )}
              </div>
              <div style={{ padding: "6px 7px 7px" }}>
                <div style={{ fontSize: 7, fontWeight: 700, lineHeight: 1.3, color: "var(--text)", marginBottom: 4 }}>{c.title}</div>
                <div style={{ fontSize: 6, color: "var(--text-3)" }}>{c.badge}</div>
                <div style={{ fontSize: 6, fontWeight: 600, color: c.status === "Đã tóm tắt" ? "var(--primary)" : "var(--text-3)", marginTop: 3 }}>{c.status}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Mini mock: Lecture detail (/lecture/[slug]) ── */
function DetailScreenshot() {
  const transcript = [
    { t: "02:14", text: "Hôm nay chúng ta bắt đầu với bài toán hồi quy tuyến tính..." },
    { t: "08:40", text: "Hàm giả thuyết hθ(x) = θ₀ + θ₁x mô tả quan hệ tuyến tính." },
    { t: "17:05", text: "Hàm mất mát J(θ) đo sai số giữa dự đoán và thực tế." },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: "var(--bg)", overflow: "hidden" }}>
      <div style={{ height: 28, display: "flex", alignItems: "center", gap: 6, padding: "0 10px", borderBottom: "1px solid var(--border)", background: "var(--surface)", flexShrink: 0 }}>
        <span style={{ fontSize: 7, color: "var(--text-3)" }}>Thư viện</span>
        <span style={{ fontSize: 7, color: "var(--text-3)" }}>/</span>
        <span style={{ fontSize: 8, fontWeight: 700, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Hồi quy tuyến tính — Buổi 4</span>
      </div>
      <div style={{ flex: 1, display: "flex", minHeight: 0, overflow: "hidden" }}>
        <div style={{ width: 36, flexShrink: 0, borderRight: "1px solid var(--border)", background: "var(--surface)", padding: "8px 4px", display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
          {DETAIL_TAB_ICONS.map((icon, i) => (
            <div key={icon} style={{ width: 28, height: 28, borderRadius: 8, background: i === 0 ? "var(--primary-soft)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon name={icon} size={12} stroke={i === 0 ? "var(--primary)" : "var(--text-3)"} />
            </div>
          ))}
        </div>
        <div style={{ flex: 1, display: "flex", minWidth: 0, overflow: "hidden" }}>
          <div style={{ width: 88, flexShrink: 0, borderRight: "1px solid var(--border)", background: "var(--surface)", padding: "8px 6px", display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontSize: 6, fontWeight: 700, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: 0.4 }}>Bản ghi</div>
            <div style={{ padding: "5px 6px", borderRadius: 6, background: "var(--primary-soft)", border: "1px solid var(--primary)", fontSize: 6.5, fontWeight: 600, color: "var(--primary)" }}>buoi4-p1.m4a</div>
            <div style={{ padding: "5px 6px", borderRadius: 6, border: "1px solid var(--border)", fontSize: 6.5, color: "var(--text-2)" }}>buoi4-p2.m4a</div>
            <div style={{ marginTop: 4, display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ fontSize: 6, fontWeight: 600, padding: "4px 5px", borderRadius: 5, border: "1px solid var(--border)", textAlign: "center", color: "var(--text-2)" }}>Chuyển văn bản</div>
              <div style={{ fontSize: 6, fontWeight: 600, padding: "4px 5px", borderRadius: 5, background: "var(--primary)", textAlign: "center", color: "#fff" }}>Tạo tóm tắt</div>
            </div>
          </div>
          <div style={{ flex: 1, padding: "8px 10px", overflow: "hidden", display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ padding: "6px 8px", borderRadius: 8, background: "var(--surface)", border: "1px solid var(--border)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <div style={{ width: 18, height: 18, borderRadius: "50%", background: "var(--primary)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Icon name="play" size={8} fill="#fff" stroke="#fff" sw={0} />
                </div>
                <div style={{ flex: 1, height: 3, borderRadius: 2, background: "var(--surface-2)" }}>
                  <div style={{ width: "35%", height: "100%", borderRadius: 2, background: "var(--primary)" }} />
                </div>
                <span style={{ fontSize: 6, fontFamily: "var(--font-mono)", color: "var(--text-3)" }}>17:05</span>
              </div>
            </div>
            <div style={{ flex: 1, overflow: "hidden" }}>
              {transcript.map((ln, i) => (
                <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6, padding: "4px 0", borderLeft: i === 0 ? "2px solid var(--primary)" : "2px solid transparent", paddingLeft: 6 }}>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: 6, color: "var(--primary)", flexShrink: 0 }}>{ln.t}</span>
                  <span style={{ fontSize: 6.5, color: i === 0 ? "var(--text)" : "var(--text-2)", lineHeight: 1.45 }}>{ln.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

type PreviewTab = "detail" | "home";

function HeroPreview() {
  const [tab, setTab] = useState<PreviewTab>("detail");
  const tabs: { id: PreviewTab; label: string }[] = [
    { id: "detail", label: "Chi tiết bài giảng" },
    { id: "home", label: "Thư viện" },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div className="sn-preview-tabs" style={{ display: "flex", gap: 4, padding: "8px 10px", borderBottom: "1px solid var(--border)", background: "var(--surface-2)", flexShrink: 0 }}>
        {tabs.map((tb) => (
          <button
            key={tb.id}
            type="button"
            onClick={() => setTab(tb.id)}
            style={{
              flex: 1,
              padding: "5px 8px",
              borderRadius: 7,
              border: "none",
              cursor: "pointer",
              fontFamily: "inherit",
              fontSize: 9,
              fontWeight: 600,
              background: tab === tb.id ? "var(--surface)" : "transparent",
              color: tab === tb.id ? "var(--primary)" : "var(--text-3)",
              boxShadow: tab === tb.id ? "0 1px 3px rgba(0,0,0,.08)" : "none",
            }}
          >
            {tb.label}
          </button>
        ))}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
        {tab === "home" ? <DashboardScreenshot /> : <DetailScreenshot />}
      </div>
    </div>
  );
}

/* ════════════════════ Main Component ════════════════════ */
export default function LandingPage() {
  const { user, ready } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (ready && user) router.replace("/home");
  }, [user, ready, router]);

  if (ready && user) return null;

  const lectureInputs = [
    { icon: "volume", title: "Ghi âm (MP3/WAV/M4A)", desc: "Tải file ghi âm buổi học lên Synthnote" },
    { icon: "doc", title: "PDF / Slide / Tài liệu", desc: "Đính kèm slide, PDF hoặc link — dùng cho retrieval Q&A & Quiz" },
    { icon: "mic", title: "Ghi âm trực tiếp", desc: "Ghi âm ngay trên trình duyệt, lưu vào bài giảng" },
  ];
  const pipelineInputs = [
    { icon: "volume", title: "Tải file ghi âm", desc: "MP3, WAV hoặc M4A — tab Bản ghi & Học tập, qua STT → tóm tắt" },
    { icon: "mic", title: "Ghi âm trực tiếp", desc: "Ghi trên trình duyệt rồi upload như bản ghi thường" },
    { icon: "doc", title: "PDF / Slide / Tài liệu", desc: "Tab Tài liệu học tập — index cho retrieval Q&A & Quiz" },
  ];
  const engine = [
    { icon: "volume", title: "Chuyển văn bản", desc: "Bấm nút trên tab Bản ghi — phiên âm bất đồng bộ, transcript kèm timestamp" },
    { icon: "sparkle", title: "Tạo tóm tắt", desc: "Sau khi có transcript — sinh tóm tắt, mindmap, ghi chú và quiz" },
    { icon: "chat", title: "Hỏi đáp (Lecture Q&A)", desc: "Tab Q&A — retrieval từ transcript, ghi chú và tài liệu đính kèm" },
  ];
  const outputs = [
    { icon: "list", title: "Transcript", desc: "Văn bản có timestamp từng đoạn" },
    { icon: "sparkle", title: "Tóm tắt", desc: "Ý chính và khái niệm trọng tâm" },
    { icon: "map", title: "Mindmap & ghi chú", desc: "Sơ đồ và ghi chú có cấu trúc" },
    { icon: "quiz", title: "Quiz & luyện tập", desc: "Câu hỏi và flashcard — có thể dùng retrieval tài liệu" },
    { icon: "chat", title: "Hỏi đáp AI", desc: "Chat RAG từ transcript, ghi chú và PDF/slide" },
  ];
  const features = [
    { icon: "mic", title: "Bản ghi & học tập", desc: "Quản lý file ghi âm, nghe lại và xem transcript có timestamp." },
    { icon: "sparkle", title: "Tóm tắt", desc: "Ý chính buổi học và khái niệm trọng tâm — rút gọn trong vài đoạn." },
    { icon: "map", title: "Mindmap & ghi chú", desc: "Sơ đồ tư duy và ghi chú có cấu trúc theo từng phần bài giảng." },
    { icon: "quiz", title: "Luyện tập (Quiz)", desc: "Câu hỏi trắc nghiệm và thẻ ghi nhớ sinh tự động để tự kiểm tra." },
    { icon: "chat", title: "Hỏi đáp (Q&A)", desc: "Chat AI theo nội dung bài — trả lời dựa trên transcript và ghi chú." },
    { icon: "doc", title: "Tài liệu học tập", desc: "PDF, slide và link tài liệu gắn cạnh bài giảng để tra cứu." },
  ];
  const screens = [
    { k: "01", icon: "grid", route: "/", title: "Trang giới thiệu", desc: "Marketing và dùng thử miễn phí" },
    { k: "02", icon: "bookmark", route: "/login", title: "Đăng nhập", desc: "Xác thực tài khoản sinh viên" },
    { k: "03", icon: "home", route: "/home", title: "Thư viện", desc: "Tạo, tìm và quản lý bài giảng" },
    { k: "04", icon: "doc", route: "/lecture/…", title: "Chi tiết bài giảng", desc: "Upload, phiên âm, generate và học tập" },
  ];
  const steps = [
    { n: "01", title: "Đưa bài giảng vào", desc: "Tải PDF, slide, audio MP3/WAV/M4A — hoặc ghi âm trực tiếp tại lớp." },
    { n: "02", title: "AI phiên âm & tóm tắt", desc: "Bấm Chuyển văn bản, rồi Tạo tóm tắt — theo dõi tiến trình trên màn hình." },
    { n: "03", title: "Học chủ động", desc: "Ôn lại với ghi chú, mindmap, flashcard, quiz và hỏi đáp AI." },
  ];
  const caps = [
    { icon: "clock", title: "Truy vết theo timestamp", desc: "Mỗi đoạn transcript và ghi chú liên kết về đúng phút trong bài gốc." },
    { icon: "refresh", title: "Xử lý bất đồng bộ", desc: "File dài không treo trình duyệt — làm mới trạng thái khi pipeline chạy xong." },
    { icon: "check", title: "Chỉ lưu cũng được", desc: "Upload file ghi âm và thoát — chạy Chuyển văn bản / Tạo tóm tắt khi bạn sẵn sàng." },
    { icon: "share", title: "Riêng tư theo tài khoản", desc: "Mỗi sinh viên chỉ thấy thư viện bài giảng của mình." },
  ];

  const navLink: React.CSSProperties = { fontSize: 14, fontWeight: 500, color: "var(--text-2)", cursor: "pointer", textDecoration: "none" };

  return (
    <div style={{ width: "100%", minHeight: "100vh", background: "var(--bg)", color: "var(--text)", fontFamily: "var(--font-sans)", overflowX: "hidden" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap');
        ::selection { background: oklch(0.72 0.17 290 / 0.25); }
        @media (max-width: 900px) {
          .sn-hero { flex-direction: column !important; padding: 40px 24px 40px !important; }
          .sn-hero-text { flex: none !important; width: 100% !important; }
          .sn-hero-shot { width: 100% !important; max-width: 100% !important; }
          .sn-section { padding-left: 24px !important; padding-right: 24px !important; }
          .sn-3col { grid-template-columns: 1fr !important; }
          .sn-2col { grid-template-columns: 1fr !important; }
          .sn-pipeline { flex-direction: column !important; }
          .sn-pipeline-arrow { transform: rotate(90deg); }
          .sn-steps { grid-template-columns: 1fr !important; }
          .sn-screens { flex-direction: column !important; }
          .sn-cta-inner { flex-direction: column !important; gap: 20px !important; text-align: center; }
          .sn-nav-links { display: none !important; }
          .sn-h1 { font-size: 36px !important; }
          .sn-header { padding: 0 24px !important; gap: 10px !important; }
          .sn-logo-tagline { display: none !important; }
          .sn-footer { padding: 26px 24px !important; }
        }
        @media (max-width: 640px) {
          .sn-header { padding: 0 16px !important; gap: 8px !important; }
          .sn-header-login { display: none !important; }
          .sn-header-cta { padding: 10px 14px !important; font-size: 13px !important; }
        }
      `}</style>

      {/* ── NAV ── */}
      <header className="sn-header" style={{ height: 68, display: "flex", alignItems: "center", gap: 28, padding: "0 56px", borderBottom: "1px solid var(--border)", background: "color-mix(in oklch, var(--surface) 88%, transparent)", backdropFilter: "blur(8px)", position: "sticky", top: 0, zIndex: 20 }}>
        <Logo size={30} />
        <nav className="sn-nav-links" style={{ display: "flex", gap: 26, marginLeft: 24 }}>
          {["Tính năng", "Cách dùng", "Hệ thống"].map((x, i) => (
            <a key={i} href={`#section-${i}`} style={navLink}>{x}</a>
          ))}
        </nav>
        <div style={{ flex: 1, minWidth: 0 }} />
        <div className="sn-header-actions" style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
          <ThemeToggle />
          <Link href="/login" className="sn-header-login" style={{ ...navLink, fontWeight: 600, whiteSpace: "nowrap" }}>Đăng nhập</Link>
          <Link href="/signup" className="sn-header-cta" style={{ background: "var(--primary)", color: "#fff", border: "none", borderRadius: 10, padding: "10px 18px", fontFamily: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer", textDecoration: "none", display: "inline-block", whiteSpace: "nowrap", flexShrink: 0 }}>
            Dùng thử miễn phí
          </Link>
        </div>
      </header>

      {/* ── HERO ── */}
      <section className="sn-hero" style={{ display: "flex", alignItems: "center", gap: 48, padding: "64px 56px 56px" }}>
        <div className="sn-hero-text" style={{ flex: "0 0 460px", maxWidth: "100%" }}>
          <SectionTag label="Trợ lý học tập bằng AI" />
          <h1 className="sn-h1" style={{ fontSize: 52, fontWeight: 800, lineHeight: 1.08, letterSpacing: -1.4, margin: "0 0 20px" }}>
            Biến mọi bài giảng thành{" "}
            <span style={{ background: "linear-gradient(120deg,var(--primary),var(--primary-2))", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>
              ghi chú thông minh
            </span>
          </h1>
          <p style={{ fontSize: 18, lineHeight: 1.6, color: "var(--text-2)", margin: "0 0 30px", maxWidth: 420 }}>
            Tải ghi âm hoặc tài liệu → phiên âm → tóm tắt, mindmap, quiz và hỏi đáp AI — tất cả trong một bài giảng.
          </p>
          <div style={{ display: "flex", gap: 12, marginBottom: 22, flexWrap: "wrap" }}>
            <Link href="/signup" style={{ background: "var(--primary)", color: "#fff", border: "none", borderRadius: 12, padding: "15px 26px", fontFamily: "inherit", fontSize: 15, fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 9, boxShadow: "0 10px 26px -10px var(--primary)", textDecoration: "none" }}>
              Bắt đầu miễn phí<Icon name="arrowRight" size={17} stroke="#fff" />
            </Link>
            <a href="#section-0" style={{ background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 12, padding: "15px 22px", fontFamily: "inherit", fontSize: 15, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 9, textDecoration: "none" }}>
              <Icon name="play" size={15} fill="var(--text)" stroke="var(--text)" sw={0} />Xem tính năng
            </a>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 13, color: "var(--text-3)" }}>
            <Icon name="check" size={14} stroke="oklch(0.55 0.15 150)" sw={2.5} />
            Không cần thẻ tín dụng · MP3, WAV, M4A
          </div>
        </div>

        <div className="sn-hero-shot" style={{ flex: 1, minWidth: 0 }}>
          <div style={{ borderRadius: 16, overflow: "hidden", border: "1px solid var(--border)", background: "var(--surface)", boxShadow: "0 30px 70px -24px rgba(60,40,120,0.35)" }}>
            <div style={{ height: 38, display: "flex", alignItems: "center", gap: 7, padding: "0 14px", background: "var(--surface-2)", borderBottom: "1px solid var(--border)" }}>
              <span style={{ width: 11, height: 11, borderRadius: 6, background: "#f0625b" }} />
              <span style={{ width: 11, height: 11, borderRadius: 6, background: "#f7bd4f" }} />
              <span style={{ width: 11, height: 11, borderRadius: 6, background: "#5fc466" }} />
              <div style={{ marginLeft: 12, flex: 1, height: 22, borderRadius: 6, background: "var(--surface)", border: "1px solid var(--border)", display: "flex", alignItems: "center", padding: "0 10px", fontSize: 11, color: "var(--text-3)", fontFamily: "var(--font-mono)" }}>app.synthnote.ai</div>
            </div>
            <div style={{ height: 380, overflow: "hidden", position: "relative" }}>
              <HeroPreview />
            </div>
          </div>
        </div>
      </section>

      {/* ── INPUTS ── */}
      <section className="sn-section" style={{ padding: "0 56px 60px" }}>
        <div className="sn-3col" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 16 }}>
          {lectureInputs.map((c, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 16, padding: "20px 22px", borderRadius: 16, background: "var(--surface)", border: "1px solid var(--border)" }}>
              <div style={{ width: 46, height: 46, flexShrink: 0, borderRadius: 12, background: "var(--primary-soft)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Icon name={c.icon} size={22} stroke="var(--primary)" />
              </div>
              <div>
                <div style={{ fontSize: 15.5, fontWeight: 700 }}>{c.title}</div>
                <div style={{ fontSize: 13, color: "var(--text-3)", marginTop: 2 }}>{c.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── AI PIPELINE ── */}
      <section id="section-2" className="sn-section" style={{ padding: "0 56px 72px" }}>
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          <SectionTag label="Bộ xử lý AI" />
          <h2 style={{ fontSize: 36, fontWeight: 800, letterSpacing: -0.9, margin: "0 0 12px" }}>
            Một bài giảng vào — bộ tài liệu học ra
          </h2>
          <p style={{ fontSize: 17, color: "var(--text-2)", margin: "0 auto", maxWidth: 600 }}>
            Upload ghi âm và tài liệu — phiên âm, tóm tắt, rồi Q&A/Quiz retrieval từ toàn bộ nguồn bài giảng.
          </p>
        </div>
        <div className="sn-pipeline" style={{ display: "flex", alignItems: "stretch", gap: 0 }}>
          <div style={{ flex: 1, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 20, padding: 22 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 16 }}>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, fontWeight: 600, color: "var(--primary)", background: "var(--primary-soft)", borderRadius: 7, padding: "3px 9px" }}>01</span>
              <span style={{ fontSize: 15, fontWeight: 700 }}>Đầu vào pipeline</span>
            </div>
            <div style={{ fontSize: 11.5, color: "var(--text-3)", marginBottom: 10, lineHeight: 1.45 }}>
              Ghi âm qua STT → tóm tắt. PDF/tài liệu bổ sung ngữ cảnh cho Lecture Q&A và Quiz (retrieval).
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {pipelineInputs.map((c, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 13px", borderRadius: 12, background: "var(--surface-2)" }}>
                  <div style={{ width: 38, height: 38, flexShrink: 0, borderRadius: 10, background: "var(--surface)", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Icon name={c.icon} size={18} stroke="var(--primary)" />
                  </div>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>{c.title}</div>
                    <div style={{ fontSize: 11.5, color: "var(--text-3)", marginTop: 1 }}>{c.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <Arrow />

          <div style={{ flex: 1.2, background: "linear-gradient(160deg, oklch(0.3 0.1 288), oklch(0.22 0.07 296))", borderRadius: 20, padding: 22, color: "#fff", position: "relative", overflow: "hidden" }}>
            <div style={{ position: "absolute", width: 200, height: 200, borderRadius: "50%", top: -70, right: -50, background: "radial-gradient(circle, oklch(0.6 0.2 300 / 0.5), transparent 70%)", pointerEvents: "none" }} />
            <div style={{ position: "relative", zIndex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 16 }}>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, fontWeight: 600, color: "#fff", background: "rgba(255,255,255,0.18)", borderRadius: 7, padding: "3px 9px" }}>02</span>
                <span style={{ fontSize: 15, fontWeight: 700 }}>Bộ xử lý AI</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {engine.map((c, i) => (
                  <div key={i}>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "12px 13px", borderRadius: 12, background: "rgba(255,255,255,0.10)", border: "1px solid rgba(255,255,255,0.14)" }}>
                      <Icon name={c.icon} size={19} stroke="#fff" style={{ marginTop: 2 }} />
                      <div>
                        <div style={{ fontSize: 14.5, fontWeight: 700 }}>{c.title}</div>
                        <div style={{ fontSize: 12.5, color: "oklch(0.85 0.03 290)", marginTop: 3, lineHeight: 1.4 }}>{c.desc}</div>
                      </div>
                    </div>
                    {i < engine.length - 1 && <div style={{ textAlign: "center", color: "oklch(0.75 0.1 295)", fontSize: 14, lineHeight: "18px" }}>↓</div>}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <Arrow />

          <div style={{ flex: 1, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 20, padding: 22 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 16 }}>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, fontWeight: 600, color: "var(--primary)", background: "var(--primary-soft)", borderRadius: 7, padding: "3px 9px" }}>03</span>
              <span style={{ fontSize: 15, fontWeight: 700 }}>Đầu ra</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {outputs.map((c, i) => (
                <div key={i} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "13px 12px", borderRadius: 12, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                  <Icon name={c.icon} size={18} stroke="var(--primary)" />
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{c.title}</span>
                  <span style={{ fontSize: 11, color: "var(--text-3)", lineHeight: 1.4 }}>{c.desc}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── FEATURES ── */}
      <section id="section-0" className="sn-section" style={{ padding: "0 56px 72px" }}>
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          <SectionTag label="Tính năng" />
          <h2 style={{ fontSize: 36, fontWeight: 800, letterSpacing: -0.9, margin: "0 0 12px" }}>
            Mọi thứ bạn cần để học hiệu quả
          </h2>
          <p style={{ fontSize: 17, color: "var(--text-2)", margin: 0 }}>
            Sáu tab trong mỗi bài giảng — khớp giao diện app thật.
          </p>
        </div>
        <div className="sn-3col" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 18 }}>
          {features.map((f, i) => (
            <div key={i} style={{ padding: 26, borderRadius: 18, background: "var(--surface)", border: "1px solid var(--border)" }}>
              <div style={{ width: 48, height: 48, borderRadius: 13, background: "linear-gradient(140deg,var(--primary-soft),var(--surface))", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 16 }}>
                <Icon name={f.icon} size={22} stroke="var(--primary)" />
              </div>
              <h3 style={{ fontSize: 17.5, fontWeight: 700, margin: "0 0 8px" }}>{f.title}</h3>
              <p style={{ fontSize: 14.5, lineHeight: 1.6, color: "var(--text-2)", margin: 0 }}>{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── SCREEN FLOW ── */}
      <section className="sn-section" style={{ padding: "0 56px 72px" }}>
        <div style={{ marginBottom: 28 }}>
          <SectionTag label="Luồng màn hình" />
          <h2 style={{ fontSize: 32, fontWeight: 800, letterSpacing: -0.7, margin: "0 0 8px" }}>Hành trình người dùng</h2>
          <p style={{ fontSize: 15.5, color: "var(--text-2)", margin: 0 }}>Bốn màn hình chính — từ landing đến học tập trong bài giảng.</p>
        </div>
        <div className="sn-screens" style={{ display: "flex", alignItems: "stretch", gap: 0 }}>
          {screens.map((s, i) => (
            <div key={i} style={{ display: "contents" }}>
              <div style={{ flex: 1, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 16, padding: 22 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
                  <div style={{ width: 42, height: 42, borderRadius: 12, background: "var(--primary-soft)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Icon name={s.icon} size={20} stroke="var(--primary)" />
                  </div>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: 13, fontWeight: 600, color: "var(--text-3)" }}>{s.k}</span>
                </div>
                <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{s.title}</div>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--primary)", marginBottom: 6 }}>{s.route}</div>
                <div style={{ fontSize: 13, color: "var(--text-3)", lineHeight: 1.45 }}>{s.desc}</div>
              </div>
              {i < screens.length - 1 && <Arrow />}
            </div>
          ))}
        </div>
      </section>

      {/* ── HOW IT WORKS ── */}
      <section id="section-1" className="sn-section" style={{ padding: "0 56px 72px" }}>
        <div style={{ background: "linear-gradient(135deg, oklch(0.28 0.09 286), oklch(0.22 0.07 296))", borderRadius: 28, padding: "52px 48px", color: "#fff" }}>
          <div style={{ textAlign: "center", marginBottom: 36 }}>
            <h2 style={{ fontSize: 30, fontWeight: 800, letterSpacing: -0.6, margin: "0 0 10px" }}>Ba bước để bắt đầu</h2>
            <p style={{ fontSize: 16, color: "oklch(0.85 0.02 286)", margin: 0 }}>Không cần cài đặt — chỉ cần trình duyệt và file bài giảng.</p>
          </div>
          <div className="sn-steps" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 32 }}>
            {steps.map((s, i) => (
              <div key={i}>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 14, fontWeight: 600, color: "oklch(0.82 0.13 300)", marginBottom: 12 }}>{s.n}</div>
                <h3 style={{ fontSize: 20, fontWeight: 700, margin: "0 0 10px" }}>{s.title}</h3>
                <p style={{ fontSize: 15, lineHeight: 1.6, margin: 0, color: "oklch(0.85 0.02 286)" }}>{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CAPABILITIES ── */}
      <section className="sn-section" style={{ padding: "0 56px 72px" }}>
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          <SectionTag label="Năng lực lõi" />
          <h2 style={{ fontSize: 32, fontWeight: 800, letterSpacing: -0.7, margin: 0 }}>Được xây để đáng tin cậy</h2>
        </div>
        <div className="sn-2col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
          {caps.map((c, i) => (
            <div key={i} style={{ display: "flex", gap: 16, padding: 24, borderRadius: 18, background: "var(--surface)", border: "1px solid var(--border)" }}>
              <div style={{ width: 48, height: 48, flexShrink: 0, borderRadius: 13, background: "linear-gradient(140deg,var(--primary-soft),var(--surface))", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Icon name={c.icon} size={22} stroke="var(--primary)" />
              </div>
              <div>
                <h3 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 7px" }}>{c.title}</h3>
                <p style={{ fontSize: 14.5, lineHeight: 1.55, color: "var(--text-2)", margin: 0 }}>{c.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── CTA ── */}
      <section className="sn-section" style={{ padding: "0 56px 72px" }}>
        <div className="sn-cta-inner" style={{ display: "flex", alignItems: "center", gap: 28, background: "linear-gradient(135deg, var(--primary), var(--primary-2))", borderRadius: 24, padding: "40px 48px", color: "#fff" }}>
          <div style={{ flex: 1 }}>
            <h2 style={{ fontSize: 30, fontWeight: 800, letterSpacing: -0.6, margin: "0 0 10px" }}>
              Sẵn sàng học thông minh hơn?
            </h2>
            <p style={{ fontSize: 16, margin: 0, color: "oklch(0.94 0.03 300)" }}>
              Tạo bài giảng đầu tiên, upload file ghi âm và chạy pipeline AI. Miễn phí, không cần thẻ.
            </p>
          </div>
          <Link href="/signup" style={{ background: "#fff", color: "var(--primary)", border: "none", borderRadius: 13, padding: "16px 30px", fontFamily: "inherit", fontSize: 15.5, fontWeight: 700, cursor: "pointer", flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 9, boxShadow: "0 8px 24px -8px rgba(40,20,90,0.3)", textDecoration: "none" }}>
            Bắt đầu miễn phí<Icon name="arrowRight" size={17} stroke="var(--primary)" />
          </Link>
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer className="sn-footer" style={{ borderTop: "1px solid var(--border)", padding: "26px 56px", display: "flex", alignItems: "center", gap: 16 }}>
        <Logo size={26} />
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 13, color: "var(--text-3)" }}>© 2026 Synthnote</span>
      </footer>
    </div>
  );
}
