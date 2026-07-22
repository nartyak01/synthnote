"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";

/** Các route công khai — truy cập được khi chưa đăng nhập. */
const PUBLIC_ROUTES = ["/", "/login", "/signup"];

function isPublicRoute(pathname: string): boolean {
  return PUBLIC_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

/**
 * Chặn truy cập client-side: chưa đăng nhập thì đẩy mọi route bảo vệ về /login;
 * đã đăng nhập mà vào /login thì đẩy về /home.
 *
 * Trong lúc chờ quyết định (chưa hydrate xong, hoặc đang chuyển hướng) thì không
 * render gì để tránh "nháy" nội dung trang bảo vệ.
 */
export default function AuthGate({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const publicRoute = isPublicRoute(pathname);

  useEffect(() => {
    if (!ready) return;
    if (!user && !publicRoute) {
      router.replace("/login");
    } else if (user && publicRoute) {
      router.replace("/home");
    }
  }, [ready, user, publicRoute, router]);

  // Chưa biết trạng thái → chờ.
  if (!ready) return null;
  // Sắp bị chuyển hướng → không hiện nội dung.
  if (!user && !publicRoute) return null;
  if (user && publicRoute) return null;

  return <>{children}</>;
}
