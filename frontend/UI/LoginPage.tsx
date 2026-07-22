"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { getAuthErrorMessage } from "@/lib/api";
import { ThemeToggle } from "@/lib/theme";

function useIsMobile(breakpoint = 720) {
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`);
    setIsMobile(mq.matches);
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [breakpoint]);
  return isMobile;
}

const COLORS = {
  primary: "var(--primary)",
  primary2: "var(--primary-2)",
  primarySoft: "var(--primary-soft)",
  bg: "var(--bg)",
  surface: "var(--surface)",
  surface2: "var(--surface-2)",
  border: "var(--border)",
  text: "var(--text)",
  text2: "var(--text-2)",
  text3: "var(--text-3)",
  leftBg1: "oklch(0.32 0.11 288)",
  leftBg2: "oklch(0.2 0.07 296)",
  leftText: "oklch(0.88 0.03 290)",
};

type Lang = "vi" | "en";

const t = (lang: Lang, vi: string, en: string) => (lang === "vi" ? vi : en);

function SparkleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2l1.6 5.2L19 9l-5.4 1.8L12 16l-1.6-5.2L5 9l5.4-1.8z M19 14l.8 2.4L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.6z" />
    </svg>
  );
}

function CheckIcon({ size = 14, color = "currentColor" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

function Logo({ lang }: { lang: Lang }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div style={{
        width: 32, height: 32, borderRadius: 10, position: "relative",
        background: `linear-gradient(135deg, ${COLORS.primary}, ${COLORS.primary2})`,
        display: "flex", alignItems: "center", justifyContent: "center",
        boxShadow: `0 4px 14px -4px ${COLORS.primary}`,
        color: "#fff",
      }}>
        <SparkleIcon />
      </div>
      <div style={{ display: "flex", flexDirection: "column", lineHeight: 1 }}>
        <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: -0.3, color: "#fff" }}>Synthnote</span>
        <span style={{ fontSize: 10, color: "rgba(255,255,255,0.6)", fontWeight: 500, marginTop: 2 }}>
          {t(lang, "AI tóm tắt bài giảng", "AI lecture notes")}
        </span>
      </div>
    </div>
  );
}

function EyeIcon({ visible, size = 18 }: { visible: boolean; size?: number }) {
  return visible ? (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ) : (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6a2 2 0 002.8 2.8" />
      <path d="M9.9 5.1A10.8 10.8 0 0112 5c5 0 9.1 4.3 9.9 7a10.2 10.2 0 01-4.1 4.6" />
      <path d="M6.1 6.1A10.8 10.8 0 002 12c.8 2.7 4.9 7 9.9 7 1.1 0 2.1-.2 3.1-.5" />
    </svg>
  );
}

function InputField({
  label, placeholder, type, value, onChange, lang = "vi",
}: {
  label: string; placeholder: string; type: string;
  value?: string; onChange?: (v: string) => void;
  lang?: Lang;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === "password";
  const inputType = isPassword && showPassword ? "text" : type;

  return (
    <label style={{ display: "block", marginBottom: 16 }}>
      <span style={{
        display: "block", fontSize: 13, fontWeight: 600,
        color: COLORS.text2, marginBottom: 7,
      }}>{label}</span>
      <div style={{ position: "relative" }}>
        <input
          type={inputType}
          placeholder={placeholder}
          value={value}
          onChange={onChange ? (e) => onChange(e.target.value) : undefined}
          style={{
            width: "100%", padding: isPassword ? "13px 44px 13px 15px" : "13px 15px", borderRadius: 11,
            border: `1px solid ${COLORS.border}`,
            background: COLORS.surface,
            fontFamily: "inherit", fontSize: 14.5,
            color: COLORS.text, outline: "none",
            transition: "border-color .15s",
            boxSizing: "border-box",
          }}
          onFocus={(e) => (e.currentTarget.style.borderColor = COLORS.primary)}
          onBlur={(e) => (e.currentTarget.style.borderColor = COLORS.border)}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? t(lang, "Ẩn mật khẩu", "Hide password") : t(lang, "Hiện mật khẩu", "Show password")}
            style={{
              position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)",
              width: 32, height: 32, border: "none", borderRadius: 8,
              background: "transparent", cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: COLORS.text3,
            }}
          >
            <EyeIcon visible={showPassword} />
          </button>
        )}
      </div>
    </label>
  );
}

export default function LoginPage() {
  const [lang] = useState<Lang>("vi");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const isMobile = useIsMobile();
  const router = useRouter();
  const { login, register } = useAuth();

  const features = [
    t(lang, "Tóm tắt & ghi chú có cấu trúc", "Summaries & structured notes"),
    t(lang, "Mindmap, flashcard, quiz tự động", "Auto mindmaps, cards & quizzes"),
    t(lang, "Trích dẫn theo timestamp", "Timestamp citations"),
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setLoading(true);
    try {
      const emailAddr = email.trim();
      const pw = password;
      if (!emailAddr || !pw) {
        throw new Error(lang === "vi" ? "Vui lòng nhập đầy đủ email và mật khẩu." : "Please enter email and password.");
      }
      if (mode === "login") {
        await login(emailAddr, pw);
      } else {
        await register(emailAddr, pw);
      }
      router.push("/home");
    } catch (err: unknown) {
      console.error(err);
      setErrorMsg(getAuthErrorMessage(err, mode === "login" ? "login" : "register", lang));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      width: "100%", minHeight: "100vh",
      display: "flex",
      fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
      color: COLORS.text,
      background: COLORS.bg,
      overflow: isMobile ? "auto" : "hidden",
    }}>
      {/* ── LEFT brand panel — hidden on mobile ── */}
      {!isMobile && <div style={{
        width: "46%", flexShrink: 0,
        position: "relative", overflow: "hidden",
        background: `linear-gradient(150deg, ${COLORS.leftBg1}, ${COLORS.leftBg2})`,
        color: "#fff",
        padding: "56px 52px",
        display: "flex", flexDirection: "column",
      }}>
        {/* glow blobs */}
        <div style={{
          position: "absolute", width: 360, height: 360, borderRadius: "50%",
          top: -120, right: -100,
          background: "radial-gradient(circle, oklch(0.6 0.2 300 / 0.5), transparent 70%)",
          pointerEvents: "none",
        }} />
        <div style={{
          position: "absolute", width: 300, height: 300, borderRadius: "50%",
          bottom: -90, left: -60,
          background: "radial-gradient(circle, oklch(0.55 0.18 270 / 0.45), transparent 70%)",
          pointerEvents: "none",
        }} />

        {/* header row */}
        <div style={{ display: "flex", alignItems: "center", position: "relative", zIndex: 1 }}>
          <Logo lang={lang} />
        </div>

        {/* body copy */}
        <div style={{
          flex: 1, display: "flex", flexDirection: "column",
          justifyContent: "center", position: "relative", zIndex: 1,
        }}>
          <h2 style={{
            fontSize: 34, fontWeight: 800, lineHeight: 1.2,
            letterSpacing: -0.8, margin: "0 0 18px",
          }}>
            {t(lang, "Học ít giờ hơn,\nnhớ lâu hơn.", "Study fewer hours,\nremember more.")}
          </h2>
          <p style={{
            fontSize: 16, lineHeight: 1.65,
            color: COLORS.leftText,
            margin: "0 0 32px", maxWidth: 380,
          }}>
            {t(
              lang,
              "Đăng nhập để truy cập thư viện bài giảng, ghi chú và bộ flashcard của bạn ở mọi thiết bị.",
              "Sign in to reach your lecture library, notes and flashcards on every device.",
            )}
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {features.map((f, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 15 }}>
                <span style={{
                  width: 24, height: 24, flexShrink: 0, borderRadius: 7,
                  background: "rgba(255,255,255,0.15)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  <CheckIcon size={14} color="#fff" />
                </span>
                {f}
              </div>
            ))}
          </div>
        </div>

        {/* bottom tagline */}
        <div style={{ position: "relative", zIndex: 1, fontSize: 12, color: "rgba(255,255,255,0.4)" }}>
          © 2026 Synthnote
        </div>
      </div>}

      {/* ── RIGHT form panel ── */}
      <div style={{
        flex: 1, display: "flex", flexDirection: "column",
        padding: isMobile ? "24px 20px" : "32px 40px",
        background: COLORS.bg,
        overflowY: "auto",
      }}>
        {/* mobile logo */}
        {isMobile && (
          <div style={{
            display: "flex", alignItems: "center",
            marginBottom: 24,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <div style={{
                width: 30, height: 30, borderRadius: 9,
                background: `linear-gradient(135deg, ${COLORS.primary}, ${COLORS.primary2})`,
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                <SparkleIcon />
              </div>
              <span style={{ fontWeight: 700, fontSize: 15, color: COLORS.text }}>Synthnote</span>
            </div>
          </div>
        )}
        {/* top row */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 14, marginBottom: 8 }}>
          <ThemeToggle />
          <span style={{ fontSize: 13.5, color: COLORS.text3 }}>
            {mode === "login"
              ? t(lang, "Chưa có tài khoản?", "No account yet?")
              : t(lang, "Đã có tài khoản?", "Have an account?")}
          </span>
          <button
            onClick={() => setMode(mode === "login" ? "signup" : "login")}
            style={{
              background: COLORS.surface,
              border: `1px solid ${COLORS.border}`,
              borderRadius: 9, padding: "8px 15px",
              fontFamily: "inherit", fontSize: 13.5,
              fontWeight: 600, color: COLORS.primary, cursor: "pointer",
            }}
          >
            {mode === "login" ? t(lang, "Đăng ký", "Sign up") : t(lang, "Đăng nhập", "Log in")}
          </button>
        </div>

        {/* centered form */}
        <div style={{
          flex: 1, display: "flex", flexDirection: "column",
          justifyContent: "center",
          maxWidth: 380, width: "100%", margin: "0 auto",
        }}>
          <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: -0.6, margin: "0 0 8px", color: COLORS.text }}>
            {mode === "login"
              ? t(lang, "Chào mừng trở lại", "Welcome back")
              : t(lang, "Tạo tài khoản", "Create account")}
          </h1>
          <p style={{ fontSize: 14.5, color: COLORS.text3, margin: "0 0 28px" }}>
            {mode === "login"
              ? t(lang, "Đăng nhập để tiếp tục học.", "Sign in to keep studying.")
              : t(lang, "Bắt đầu miễn phí trong 30 giây.", "Start free in 30 seconds.")}
          </p>

          {/* error box */}
          {errorMsg && (
            <div style={{
              color: "oklch(0.45 0.15 25)",
              background: "oklch(0.96 0.04 25)",
              border: "1px solid oklch(0.85 0.1 25)",
              padding: "10px 12px",
              borderRadius: 9,
              fontSize: 13,
              fontWeight: 500,
              marginBottom: 16,
            }}>
              {errorMsg}
            </div>
          )}

          {/* form */}
          <form onSubmit={handleSubmit}>
            {mode === "signup" && (
              <InputField
                label={t(lang, "Họ và tên", "Full name")}
                placeholder={t(lang, "Nguyễn Văn A", "Jane Doe")}
                type="text"
              />
            )}

            <InputField
              label="Email"
              placeholder="ban@email.com"
              type="email"
              value={email}
              onChange={setEmail}
            />

            <InputField
              label={t(lang, "Mật khẩu", "Password")}
              placeholder="••••••••"
              type="password"
              value={password}
              onChange={setPassword}
              lang={lang}
            />

            {mode === "login" && (
              <div style={{
                display: "flex", justifyContent: "space-between",
                alignItems: "center", marginBottom: 22, marginTop: -4,
              }}>
                <label style={{
                  display: "flex", alignItems: "center", gap: 8,
                  fontSize: 13.5, color: COLORS.text2, cursor: "pointer",
                }}>
                  <span
                    onClick={() => setRemember(!remember)}
                    style={{
                      width: 17, height: 17, borderRadius: 5, flexShrink: 0,
                      border: `1.5px solid ${remember ? COLORS.primary : COLORS.border}`,
                      background: remember ? COLORS.primary : COLORS.surface,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      cursor: "pointer", transition: "all .14s",
                    }}
                  >
                    {remember && <CheckIcon size={11} color="#fff" />}
                  </span>
                  {t(lang, "Ghi nhớ tôi", "Remember me")}
                </label>
                <a href="#" style={{ fontSize: 13.5, fontWeight: 600, color: COLORS.primary, textDecoration: "none" }}>
                  {t(lang, "Quên mật khẩu?", "Forgot password?")}
                </a>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              style={{
                width: "100%",
                background: loading ? COLORS.border : COLORS.primary,
                color: "#fff", border: "none",
                borderRadius: 11, padding: "14px",
                fontFamily: "inherit", fontSize: 15,
                fontWeight: 700, cursor: loading ? "default" : "pointer",
                marginTop: mode === "signup" ? 8 : 0,
                boxShadow: loading ? "none" : `0 10px 26px -10px ${COLORS.primary}`,
                transition: "opacity .15s",
              }}
              onMouseEnter={(e) => { if (!loading) e.currentTarget.style.opacity = "0.88"; }}
              onMouseLeave={(e) => { if (!loading) e.currentTarget.style.opacity = "1"; }}
            >
              {loading ? (lang === "vi" ? "Đang xử lý..." : "Processing...") : (mode === "login"
                ? t(lang, "Đăng nhập", "Log in")
                : t(lang, "Tạo tài khoản", "Create account"))}
            </button>

          </form>

          <p style={{
            fontSize: 12, color: COLORS.text3,
            textAlign: "center", lineHeight: 1.5,
            margin: "20px 0 0",
          }}>
            {t(lang, "Khi tiếp tục, bạn đồng ý với ", "By continuing you agree to Synthnote's ")}
            <a href="#" style={{ color: COLORS.primary, fontWeight: 600, textDecoration: "none" }}>
              {t(lang, "Điều khoản dịch vụ", "Terms of Service")}
            </a>
            {t(lang, " và ", " and ")}
            <a href="#" style={{ color: COLORS.primary, fontWeight: 600, textDecoration: "none" }}>
              {t(lang, "Chính sách bảo mật", "Privacy Policy")}
            </a>
            {t(lang, " của Synthnote.", ".")}
          </p>
        </div>
      </div>
    </div>
  );
}
