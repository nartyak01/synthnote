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

const C = {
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
  leftMuted: "oklch(0.82 0.03 290)",
};

const STRENGTH_COLORS = [
  C.border,
  "oklch(0.65 0.2 25)",
  "oklch(0.78 0.15 85)",
  "oklch(0.62 0.16 150)",
];

type Lang = "vi" | "en";
type Role = "student" | "pro" | "teacher";

const tx = (lang: Lang, vi: string, en: string) => (lang === "vi" ? vi : en);

// ── Icons ────────────────────────────────────────────────────────
function SparkleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2l1.6 5.2L19 9l-5.4 1.8L12 16l-1.6-5.2L5 9l5.4-1.8z M19 14l.8 2.4L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.6z" />
    </svg>
  );
}

function CheckIcon({ size = 13, color = "currentColor" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

function DocIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z M14 3v6h6" />
    </svg>
  );
}

function BoltIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13 2L4 14h7l-1 8 9-12h-7z" />
    </svg>
  );
}

function MapIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 6l-6 3v12l6-3 6 3 6-3V6l-6 3-6-3z M9 6v12 M15 9v12" />
    </svg>
  );
}

// ── Shared atoms ─────────────────────────────────────────────────
function Logo({ lang }: { lang: Lang }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div style={{
        width: 32, height: 32, borderRadius: 10,
        background: `linear-gradient(135deg, ${C.primary}, ${C.primary2})`,
        display: "flex", alignItems: "center", justifyContent: "center",
        boxShadow: `0 4px 14px -4px ${C.primary}`, color: "#fff",
      }}>
        <SparkleIcon />
      </div>
      <div style={{ display: "flex", flexDirection: "column", lineHeight: 1 }}>
        <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: -0.3, color: "#fff" }}>Synthnote</span>
        <span style={{ fontSize: 10, color: "rgba(255,255,255,0.55)", fontWeight: 500, marginTop: 2 }}>
          {tx(lang, "AI tóm tắt bài giảng", "AI lecture notes")}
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
  label, placeholder, type, value, onChange,
}: {
  label: string; placeholder: string; type: string;
  value?: string; onChange?: (v: string) => void;
}) {
  return (
    <label style={{ display: "block", marginBottom: 15 }}>
      <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: C.text2, marginBottom: 7 }}>
        {label}
      </span>
      <input
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={onChange ? (e) => onChange(e.target.value) : undefined}
        style={{
          width: "100%", padding: "13px 15px", borderRadius: 11,
          border: `1px solid ${C.border}`,
          background: C.surface, fontFamily: "inherit",
          fontSize: 14.5, color: C.text, outline: "none",
          transition: "border-color .15s", boxSizing: "border-box",
        }}
        onFocus={(e) => (e.currentTarget.style.borderColor = C.primary)}
        onBlur={(e) => (e.currentTarget.style.borderColor = C.border)}
      />
    </label>
  );
}

// ── Password strength ────────────────────────────────────────────
function calcStrength(pw: string): number {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/[0-9]/.test(pw) || /[^A-Za-z0-9]/.test(pw)) s++;
  return s;
}

const STRENGTH_LABELS: { vi: string; en: string }[] = [
  { vi: "Quá ngắn", en: "Too short" },
  { vi: "Yếu", en: "Weak" },
  { vi: "Khá", en: "Fair" },
  { vi: "Mạnh", en: "Strong" },
];

// ── Role definitions ─────────────────────────────────────────────
const ROLES: { id: Role; icon: React.ReactNode; vi: string; en: string }[] = [
  { id: "student", icon: <DocIcon />, vi: "Sinh viên", en: "Student" },
  { id: "pro", icon: <BoltIcon />, vi: "Đi làm / học online", en: "Professional" },
  { id: "teacher", icon: <MapIcon />, vi: "Giảng viên", en: "Educator" },
];

// ── Main component ───────────────────────────────────────────────
export default function SignUpPage() {
  const lang: Lang = "vi";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<Role>("student");
  const [agree, setAgree] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const isMobile = useIsMobile();
  const { register } = useAuth();
  const router = useRouter();

  const strength = calcStrength(password);
  const strengthLabel = STRENGTH_LABELS[strength];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agree) return;
    setErrorMsg("");
    setLoading(true);
    try {
      const emailAddr = email.trim();
      const pw = password;
      if (!emailAddr || !pw) {
        throw new Error(lang === "vi" ? "Vui lòng nhập đầy đủ email và mật khẩu." : "Please enter email and password.");
      }
      await register(emailAddr, pw);
      router.push("/home");
    } catch (err: unknown) {
      console.error(err);
      setErrorMsg(getAuthErrorMessage(err, "register", lang));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      width: "100%", minHeight: "100vh",
      display: "flex",
      fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, sans-serif",
      color: C.text,
      background: C.bg,
      overflow: isMobile ? "auto" : "hidden",
    }}>

      {/* ── LEFT brand panel — hidden on mobile ── */}
      {!isMobile && <div style={{
        width: "44%", flexShrink: 0,
        position: "relative", overflow: "hidden",
        background: `linear-gradient(150deg, ${C.leftBg1}, ${C.leftBg2})`,
        color: "#fff",
        padding: "52px 48px",
        display: "flex", flexDirection: "column",
      }}>
        {/* glow blobs */}
        <div style={{
          position: "absolute", width: 340, height: 340, borderRadius: "50%",
          top: -110, right: -90,
          background: "radial-gradient(circle, oklch(0.6 0.2 300 / 0.5), transparent 70%)",
          pointerEvents: "none",
        }} />
        <div style={{
          position: "absolute", width: 280, height: 280, borderRadius: "50%",
          bottom: -80, left: -50,
          background: "radial-gradient(circle, oklch(0.55 0.18 270 / 0.45), transparent 70%)",
          pointerEvents: "none",
        }} />

        {/* header row */}
        <div style={{ position: "relative", zIndex: 1 }}>
          <Logo lang={lang} />
        </div>

        {/* body */}
        <div style={{
          flex: 1, display: "flex", flexDirection: "column",
          justifyContent: "center", position: "relative", zIndex: 1,
        }}>
          <h2 style={{ fontSize: 32, fontWeight: 800, lineHeight: 1.2, letterSpacing: -0.7, margin: "0 0 16px" }}>
            {tx(lang, "Bắt đầu học thông minh hơn ngay hôm nay.", "Start studying smarter today.")}
          </h2>
          <p style={{ fontSize: 15.5, lineHeight: 1.65, color: C.leftText, margin: "0 0 28px", maxWidth: 360 }}>
            {tx(
              lang,
              "Tạo tài khoản miễn phí và biến bài giảng đầu tiên thành ghi chú thông minh chỉ trong vài giây.",
              "Create a free account and turn your first lecture into smart notes in seconds.",
            )}
          </p>

          {/* social proof */}
          <div style={{
            display: "flex", alignItems: "center", gap: 14,
            padding: "16px 18px", borderRadius: 14,
            background: "rgba(255,255,255,0.08)",
            border: "1px solid rgba(255,255,255,0.14)",
          }}>
            {/* avatar stack */}
            <div style={{ display: "flex" }}>
              {["#a78bfa", "#7c3aed", "#c084fc", "#8b5cf6"].map((color, i) => (
                <span key={i} style={{
                  width: 32, height: 32, borderRadius: "50%",
                  background: color,
                  border: "2px solid oklch(0.26 0.08 290)",
                  marginLeft: i ? -10 : 0,
                  display: "inline-block",
                }} />
              ))}
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>
                {tx(lang, "12.000+ người học", "12,000+ learners")}
              </div>
              <div style={{ fontSize: 12, color: C.leftMuted }}>
                {tx(lang, "đang dùng Synthnote mỗi tuần", "use Synthnote every week")}
              </div>
            </div>
          </div>
        </div>

        <div style={{ position: "relative", zIndex: 1, fontSize: 12, color: "rgba(255,255,255,0.35)" }}>
          © 2026 Synthnote
        </div>
      </div>}

      {/* ── RIGHT form panel ─────────────────────────────────────── */}
      <div style={{
        flex: 1, display: "flex", flexDirection: "column",
        padding: isMobile ? "24px 20px" : "28px 40px",
        background: C.bg,
        overflowY: "auto",
      }}>
        {/* mobile logo */}
        {isMobile && (
          <div style={{ display: "flex", alignItems: "center", marginBottom: 24 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <div style={{
                width: 30, height: 30, borderRadius: 9,
                background: `linear-gradient(135deg, ${C.primary}, ${C.primary2})`,
                display: "flex", alignItems: "center", justifyContent: "center",
                color: "#fff",
              }}>
                <SparkleIcon />
              </div>
              <span style={{ fontWeight: 700, fontSize: 15, color: C.text }}>Synthnote</span>
            </div>
          </div>
        )}
        {/* top row */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 14, marginBottom: 8 }}>
          <ThemeToggle />
          <span style={{ fontSize: 13.5, color: C.text3 }}>
            {tx(lang, "Đã có tài khoản?", "Have an account?")}
          </span>
          <a href="/login" style={{
            background: C.surface, border: `1px solid ${C.border}`,
            borderRadius: 9, padding: "8px 15px",
            fontFamily: "inherit", fontSize: 13.5,
            fontWeight: 600, color: C.primary,
            cursor: "pointer", textDecoration: "none",
          }}>
            {tx(lang, "Đăng nhập", "Log in")}
          </a>
        </div>

        {/* centered form */}
        <div style={{
          flex: 1, display: "flex", flexDirection: "column",
          justifyContent: "center",
          maxWidth: 400, width: "100%", margin: "0 auto",
        }}>
          <h1 style={{ fontSize: 27, fontWeight: 800, letterSpacing: -0.6, margin: "0 0 6px", color: C.text }}>
            {tx(lang, "Tạo tài khoản", "Create your account")}
          </h1>
          <p style={{ fontSize: 14.5, color: C.text3, margin: "0 0 22px" }}>
            {tx(lang, "Miễn phí, không cần thẻ tín dụng.", "Free, no credit card needed.")}
          </p>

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
          <form onSubmit={handleSubmit}>
            <InputField
              label={tx(lang, "Họ và tên", "Full name")}
              placeholder={tx(lang, "Nguyễn Văn A", "Jane Doe")}
              type="text"
              value={name}
              onChange={setName}
            />

            <InputField
              label="Email"
              placeholder="ban@email.com"
              type="email"
              value={email}
              onChange={setEmail}
            />

            {/* password + strength meter */}
            <label style={{ display: "block", marginBottom: 8 }}>
              <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: C.text2, marginBottom: 7 }}>
                {tx(lang, "Mật khẩu", "Password")}
              </span>
              <div style={{ position: "relative" }}>
                <input
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  style={{
                    width: "100%", padding: "13px 44px 13px 15px", borderRadius: 11,
                    border: `1px solid ${C.border}`,
                    background: C.surface, fontFamily: "inherit",
                    fontSize: 14.5, color: C.text, outline: "none",
                    transition: "border-color .15s", boxSizing: "border-box",
                  }}
                  onFocus={(e) => (e.currentTarget.style.borderColor = C.primary)}
                  onBlur={(e) => (e.currentTarget.style.borderColor = C.border)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? tx(lang, "Ẩn mật khẩu", "Hide password") : tx(lang, "Hiện mật khẩu", "Show password")}
                  style={{
                    position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)",
                    width: 32, height: 32, border: "none", borderRadius: 8,
                    background: "transparent", cursor: "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    color: C.text3,
                  }}
                >
                  <EyeIcon visible={showPassword} />
                </button>
              </div>
            </label>

            {/* strength bar */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
              <div style={{ flex: 1, display: "flex", gap: 5 }}>
                {[0, 1, 2].map((i) => (
                  <span key={i} style={{
                    flex: 1, height: 5, borderRadius: 3,
                    background: i < strength ? STRENGTH_COLORS[strength] : C.border,
                    transition: "background .2s",
                  }} />
                ))}
              </div>
              <span style={{
                fontSize: 12, fontWeight: 600, minWidth: 56, textAlign: "right",
                color: strength > 0 ? STRENGTH_COLORS[strength] : C.text3,
                transition: "color .2s",
              }}>
                {password ? (lang === "vi" ? strengthLabel.vi : strengthLabel.en) : ""}
              </span>
            </div>

            {/* role selector */}
            <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: C.text2, marginBottom: 8 }}>
              {tx(lang, "Bạn là?", "You are a?")}
            </span>
            <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
              {ROLES.map((r) => {
                const on = role === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRole(r.id)}
                    style={{
                      flex: 1, display: "flex", flexDirection: "column",
                      alignItems: "center", gap: 7,
                      padding: "12px 6px", borderRadius: 12, cursor: "pointer",
                      fontFamily: "inherit",
                      border: `1.5px solid ${on ? C.primary : C.border}`,
                      background: on ? C.primarySoft : C.surface,
                      color: on ? C.primary : C.text3,
                      transition: "all .14s",
                    }}
                  >
                    {r.icon}
                    <span style={{ fontSize: 12, fontWeight: 600, textAlign: "center", lineHeight: 1.25 }}>
                      {tx(lang, r.vi, r.en)}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* terms checkbox */}
            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 20, cursor: "pointer" }}>
              <span
                onClick={() => setAgree(!agree)}
                style={{
                  width: 19, height: 19, flexShrink: 0, borderRadius: 6, marginTop: 1,
                  border: `1.5px solid ${agree ? C.primary : C.border}`,
                  background: agree ? C.primary : C.surface,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  cursor: "pointer", transition: "all .14s",
                }}
              >
                {agree && <CheckIcon size={12} color="#fff" />}
              </span>
              <span style={{ fontSize: 13, lineHeight: 1.5, color: C.text2 }}>
                {tx(lang, "Tôi đồng ý với ", "I agree to the ")}
                <a href="#" style={{ color: C.primary, fontWeight: 600, textDecoration: "none" }}>
                  {tx(lang, "Điều khoản dịch vụ", "Terms of Service")}
                </a>
                {tx(lang, " và ", " and ")}
                <a href="#" style={{ color: C.primary, fontWeight: 600, textDecoration: "none" }}>
                  {tx(lang, "Chính sách bảo mật", "Privacy Policy")}
                </a>
                {tx(lang, ".", ".")}
              </span>
            </label>

            {/* submit */}
            <button
              type="submit"
              disabled={!agree || loading}
              style={{
                width: "100%",
                background: (!agree || loading) ? C.surface2 : C.primary,
                color: (!agree || loading) ? C.text3 : "#fff",
                border: "none", borderRadius: 11, padding: "14px",
                fontFamily: "inherit", fontSize: 15, fontWeight: 700,
                cursor: (!agree || loading) ? "default" : "pointer",
                boxShadow: (!agree || loading) ? "none" : `0 10px 26px -10px ${C.primary}`,
                transition: "all .15s",
              }}
              onMouseEnter={(e) => { if (agree && !loading) e.currentTarget.style.opacity = "0.88"; }}
              onMouseLeave={(e) => { e.currentTarget.style.opacity = "1"; }}
            >
              {loading ? (lang === "vi" ? "Đang xử lý..." : "Processing...") : tx(lang, "Tạo tài khoản", "Create account")}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
