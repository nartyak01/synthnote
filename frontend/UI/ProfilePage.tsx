"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth, type ProfilePlan } from "@/lib/auth";
import { apiFetch, getUserMessage } from "@/lib/api";
import { ThemeToggle } from "@/lib/theme";

type ProfileData = {
  id: string;
  email: string;
  display_name: string | null;
  plan: ProfilePlan;
  created_at: string;
};

const PLAN_OPTIONS: { value: ProfilePlan; label: string }[] = [
  { value: "free", label: "Free" },
  { value: "demo", label: "Demo (Pilot)" },
  { value: "standard", label: "Standard" },
  { value: "ultra", label: "Ultra" },
];

function SparkleIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2l1.6 5.2L19 9l-5.4 1.8L12 16l-1.6-5.2L5 9l5.4-1.8z M19 14l.8 2.4L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.6z" />
    </svg>
  );
}

export default function ProfilePage() {
  const router = useRouter();
  const { user, ready, updateUser } = useAuth();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [plan, setPlan] = useState<ProfilePlan>("free");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await apiFetch("/api/v1/me/profile");
      const data = (await res.json()) as ProfileData;
      setProfile(data);
      setDisplayName(data.display_name ?? "");
      setPlan(data.plan);
    } catch (err) {
      console.error(err);
      setErrorMsg(getUserMessage(err, "Không thể tải hồ sơ. Vui lòng thử lại."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    fetchProfile();
  }, [ready, user, router, fetchProfile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg("");
    setSuccessMsg("");
    try {
      const res = await apiFetch("/api/v1/me/profile", {
        method: "PATCH",
        body: JSON.stringify({
          display_name: displayName.trim() || null,
          plan,
        }),
      });
      const data = (await res.json()) as ProfileData;
      setProfile(data);
      setDisplayName(data.display_name ?? "");
      setPlan(data.plan);
      updateUser({
        name: data.display_name || user?.email.split("@")[0] || "Bạn",
        plan: data.plan,
      });
      setSuccessMsg("Đã lưu thay đổi.");
    } catch (err) {
      console.error(err);
      setErrorMsg(getUserMessage(err, "Không thể lưu hồ sơ. Vui lòng thử lại."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ width: "100%", minHeight: "100vh", background: "var(--bg)", color: "var(--text)", fontFamily: "var(--font-sans)" }}>
      <header style={{ height: 60, display: "flex", alignItems: "center", gap: 14, padding: "0 32px", borderBottom: "1px solid var(--border)", background: "var(--surface)", position: "sticky", top: 0, zIndex: 20 }}>
        <Link href="/home" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none" }}>
          <div style={{ width: 30, height: 30, borderRadius: 9, background: "linear-gradient(135deg,var(--primary),var(--primary-2))", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff" }}>
            <SparkleIcon size={18} />
          </div>
          <span style={{ fontWeight: 700, fontSize: 15, color: "var(--text)" }}>Synthnote</span>
        </Link>
        <div style={{ flex: 1 }} />
        <ThemeToggle />
      </header>

      <div style={{ maxWidth: 560, margin: "0 auto", padding: "40px 24px 56px" }}>
        <button
          type="button"
          onClick={() => router.push("/home")}
          style={{ background: "transparent", border: "none", color: "var(--text-2)", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 600, marginBottom: 20, padding: 0 }}
        >
          ← Quay lại trang chủ
        </button>

        <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: -0.6, margin: "0 0 8px", color: "var(--text)" }}>
          Hồ sơ
        </h1>
        <p style={{ fontSize: 15, color: "var(--text-2)", margin: "0 0 28px", lineHeight: 1.55 }}>
          Cập nhật tên hiển thị và gói dịch vụ của bạn.
        </p>

        {loading ? (
          <div style={{ padding: 24, borderRadius: 16, background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text-2)", fontSize: 14 }}>
            Đang tải hồ sơ...
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            style={{ padding: 28, borderRadius: 18, background: "var(--surface)", border: "1px solid var(--border)", boxShadow: "0 8px 24px -16px rgba(40,20,90,.2)" }}
          >
            <label style={{ display: "block", marginBottom: 18 }}>
              <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: "var(--text-2)", marginBottom: 7 }}>Email</span>
              <input
                type="email"
                value={profile?.email ?? user?.email ?? ""}
                readOnly
                style={{
                  width: "100%", padding: "13px 15px", borderRadius: 11,
                  border: "1px solid var(--border)", background: "var(--surface-2)",
                  fontFamily: "inherit", fontSize: 14.5, color: "var(--text-3)",
                  boxSizing: "border-box", cursor: "not-allowed",
                }}
              />
            </label>

            <label style={{ display: "block", marginBottom: 18 }}>
              <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: "var(--text-2)", marginBottom: 7 }}>Tên hiển thị</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={120}
                placeholder="Tên của bạn"
                style={{
                  width: "100%", padding: "13px 15px", borderRadius: 11,
                  border: "1px solid var(--border)", background: "var(--surface)",
                  fontFamily: "inherit", fontSize: 14.5, color: "var(--text)",
                  outline: "none", boxSizing: "border-box",
                }}
              />
            </label>

            <label style={{ display: "block", marginBottom: 10 }}>
              <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: "var(--text-2)", marginBottom: 7 }}>Gói dịch vụ</span>
              <select
                value={plan}
                onChange={(e) => setPlan(e.target.value as ProfilePlan)}
                style={{
                  width: "100%", padding: "13px 15px", borderRadius: 11,
                  border: "1px solid var(--border)", background: "var(--surface)",
                  fontFamily: "inherit", fontSize: 14.5, color: "var(--text)",
                  outline: "none", boxSizing: "border-box", cursor: "pointer",
                }}
              >
                {PLAN_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>

            <p style={{ fontSize: 12.5, color: "var(--text-3)", margin: "0 0 22px", lineHeight: 1.5 }}>
              Gói hiện chỉ để hiển thị — chưa áp dụng giới hạn tính năng.
            </p>

            {errorMsg && (
              <div style={{ marginBottom: 16, padding: "12px 14px", borderRadius: 10, background: "oklch(0.95 0.04 25)", border: "1px solid oklch(0.85 0.08 25)", fontSize: 13.5, color: "oklch(0.45 0.12 25)" }}>
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div style={{ marginBottom: 16, padding: "12px 14px", borderRadius: 10, background: "oklch(0.95 0.04 145)", border: "1px solid oklch(0.85 0.08 145)", fontSize: 13.5, color: "oklch(0.4 0.12 145)" }}>
                {successMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              style={{
                width: "100%", border: "none", borderRadius: 12, padding: "14px 20px",
                cursor: saving ? "wait" : "pointer", fontFamily: "inherit", fontSize: 15, fontWeight: 700,
                color: "#fff", background: saving ? "var(--text-3)" : "linear-gradient(135deg,var(--primary),var(--primary-2))",
                boxShadow: saving ? "none" : "0 10px 24px -12px var(--primary)",
              }}
            >
              {saving ? "Đang lưu..." : "Lưu thay đổi"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
