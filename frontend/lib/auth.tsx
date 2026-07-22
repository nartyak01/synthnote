"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { apiFetch } from "./api";

/**
 * Cổng gác đăng nhập bằng cách gọi API thật và lưu JWT token ở localStorage.
 */

export type ProfilePlan = "demo" | "free" | "standard" | "ultra";

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  plan?: ProfilePlan;
  accessToken: string;
  refreshToken?: string;
};

type AuthContextValue = {
  /** Người dùng hiện tại, hoặc null nếu chưa đăng nhập. */
  user: AuthUser | null;
  /** true sau khi đã đọc xong trạng thái từ localStorage (tránh nháy nội dung). */
  ready: boolean;
  /** Đăng nhập qua API backend. */
  login: (email: string, password: string) => Promise<void>;
  /** Đăng ký tài khoản mới qua API backend. */
  register: (email: string, password: string) => Promise<void>;
  /** Cập nhật một phần thông tin user trong state và localStorage. */
  updateUser: (partial: Partial<AuthUser>) => void;
  /** Đăng xuất và xoá trạng thái lưu trữ. */
  logout: () => void;
};

const STORAGE_KEY = "synthnote.auth";

const AuthContext = createContext<AuthContextValue | null>(null);

/** Suy ra tên hiển thị từ phần trước dấu @ của email. */
function deriveName(email: string): string {
  const raw = email.split("@")[0]?.trim() || "Bạn";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

async function syncProfileFromApi(current: AuthUser): Promise<AuthUser> {
  try {
    const res = await apiFetch("/api/v1/me/profile");
    const data = await res.json();
    return {
      ...current,
      name: data.display_name || deriveName(data.email || current.email),
      plan: data.plan,
    };
  } catch {
    return current;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);

  const persistUser = useCallback((next: AuthUser | null) => {
    if (next) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Bỏ qua.
      }
    }
    setUser(next);
  }, []);

  // Khôi phục phiên đăng nhập sau khi mount (localStorage chỉ có ở client).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setUser(JSON.parse(raw) as AuthUser);
    } catch {
      // Bỏ qua dữ liệu hỏng.
    }
    setReady(true);
  }, []);

  const updateUser = useCallback((partial: Partial<AuthUser>) => {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...partial };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Bỏ qua.
      }
      return next;
    });
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiFetch("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    let next: AuthUser = {
      id: data.user.id,
      email: data.user.email,
      name: data.user.user_metadata?.full_name || deriveName(data.user.email),
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Bỏ qua.
    }
    next = await syncProfileFromApi(next);
    persistUser(next);
  }, [persistUser]);

  const register = useCallback(async (email: string, password: string) => {
    await apiFetch("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    // Đăng ký xong tự động đăng nhập luôn
    await login(email, password);
  }, [login]);

  const logout = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Bỏ qua.
    }
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, ready, login, register, updateUser, logout }),
    [user, ready, login, register, updateUser, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth phải được dùng bên trong <AuthProvider>");
  }
  return ctx;
}
