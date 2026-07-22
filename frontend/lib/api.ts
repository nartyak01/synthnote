/** Backend trực tiếp — dùng khi set NEXT_PUBLIC_API_URL hoặc SSR. */
const DIRECT_API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";

function resolveApiBase(): string {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, "");
  }
  // Dev: gọi cùng origin, Next.js rewrite proxy sang FastAPI (tránh CORS).
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  return DIRECT_API_BASE;
}

const STORAGE_KEY = "synthnote.auth";

const TECHNICAL_DETAIL_PATTERNS = [
  /supabase/i,
  /storage error/i,
  /authentication service unavailable/i,
  /configuration is missing/i,
  /^API error \d+/i,
  /^\/api\//,
  /traceback/i,
  /exception/i,
];

function isUserFriendlyMessage(msg: string): boolean {
  const trimmed = msg.trim();
  if (!trimmed || trimmed.length > 400) return false;
  return !TECHNICAL_DETAIL_PATTERNS.some((p) => p.test(trimmed));
}

function statusFallback(status: number): string {
  switch (status) {
    case 400:
      return "Thông tin không hợp lệ. Vui lòng kiểm tra lại.";
    case 401:
      return "Phiên đăng nhập hết hạn. Vui lòng đăng nhập lại.";
    case 403:
      return "Bạn không có quyền thực hiện thao tác này.";
    case 404:
      return "Không tìm thấy nội dung. Có thể đã bị xóa.";
    case 409:
      return "Đang xử lý. Vui lòng thử lại sau vài phút.";
    case 413:
      return "Tệp quá lớn. Vui lòng chọn tệp nhỏ hơn.";
    case 422:
      return "Dữ liệu không hợp lệ. Vui lòng kiểm tra lại.";
    case 502:
    case 503:
      return "Dịch vụ tạm thời không khả dụng. Vui lòng thử lại sau.";
    default:
      if (status >= 500) return "Hệ thống đang gặp sự cố. Vui lòng thử lại sau.";
      return "Đã xảy ra lỗi. Vui lòng thử lại.";
  }
}

function extractDetailMessage(detail: unknown): string | null {
  if (typeof detail === "string" && detail.trim()) return detail.trim();
  if (detail && typeof detail === "object" && !Array.isArray(detail)) {
    const msg = (detail as { message?: string }).message;
    if (typeof msg === "string" && msg.trim()) return msg.trim();
  }
  if (Array.isArray(detail)) {
    const parts = detail
      .map((d: { msg?: string }) => (typeof d?.msg === "string" ? d.msg.trim() : ""))
      .filter(Boolean);
    if (parts.length) return parts.join(" ");
  }
  return null;
}

export class ApiError extends Error {
  status: number;
  path: string;
  userMessage: string;
  rawDetail?: unknown;

  constructor(status: number, path: string, userMessage: string, rawDetail?: unknown) {
    super(userMessage);
    this.name = "ApiError";
    this.status = status;
    this.path = path;
    this.userMessage = userMessage;
    this.rawDetail = rawDetail;
  }
}

export class NetworkError extends Error {
  userMessage: string;

  constructor(url: string, cause?: unknown) {
    super("NetworkError");
    this.name = "NetworkError";
    this.userMessage =
      "Không kết nối được máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.";
    console.error(
      `[Network] Không kết nối backend (${url}). Dev: uvicorn src.main:app --reload --port 8000`,
      cause,
    );
  }
}

async function parseErrorResponse(res: Response, path: string): Promise<ApiError> {
  let rawDetail: unknown;
  let extracted: string | null = null;
  try {
    const data = await res.json();
    rawDetail = data?.detail ?? data;
    extracted = extractDetailMessage(data?.detail ?? data);
  } catch {
    /* body không phải JSON */
  }

  const userMessage =
    extracted && isUserFriendlyMessage(extracted)
      ? extracted
      : statusFallback(res.status);

  if (extracted && !isUserFriendlyMessage(extracted)) {
    console.error(`[API ${res.status}] ${path}:`, extracted);
  }

  return new ApiError(res.status, path, userMessage, rawDetail);
}

/** Lấy câu thông báo thân thiện để hiển thị cho người dùng. */
export function getUserMessage(err: unknown, fallback = "Đã xảy ra lỗi. Vui lòng thử lại."): string {
  if (err instanceof ApiError) return err.userMessage;
  if (err instanceof NetworkError) return err.userMessage;
  if (err instanceof Error) {
    if (err.message.includes("Phiên đăng nhập hết hạn")) return err.message;
    if (
      err.message.includes("API error") ||
      err.message.includes("/api/") ||
      err.message.includes("backend (") ||
      err.message.includes("Không kết nối được backend")
    ) {
      return fallback;
    }
    if (isUserFriendlyMessage(err.message)) return err.message;
  }
  return fallback;
}

/** Thông báo lỗi đăng nhập / đăng ký — không lộ endpoint hay JSON. */
export function getAuthErrorMessage(
  err: unknown,
  mode: "login" | "register",
  lang: "vi" | "en" = "vi",
): string {
  const vi = lang === "vi";
  if (err instanceof ApiError) {
    if (mode === "login" && err.status === 401) {
      return vi
        ? "Mật khẩu hoặc tài khoản không chính xác."
        : "Incorrect email or password.";
    }
    if (mode === "register" && (err.status === 400 || err.status === 422)) {
      if (isUserFriendlyMessage(err.userMessage)) {
        return err.userMessage;
      }
      return vi
        ? "Email đã được sử dụng hoặc thông tin không hợp lệ."
        : "Email already registered or invalid information.";
    }
    return err.userMessage;
  }
  return getUserMessage(
    err,
    vi
      ? mode === "login"
        ? "Đăng nhập thất bại. Vui lòng kiểm tra lại thông tin."
        : "Đăng ký thất bại. Vui lòng kiểm tra lại thông tin."
      : mode === "login"
        ? "Login failed. Please check your credentials."
        : "Registration failed. Please try again.",
  );
}

// Đảm bảo chỉ có một lần refresh token đang chạy tại một thời điểm.
let refreshingPromise: Promise<string | null> | null = null;

async function tryRefreshToken(): Promise<string | null> {
  if (refreshingPromise) return refreshingPromise;

  refreshingPromise = (async () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const auth = JSON.parse(raw);
      if (!auth?.refreshToken) return null;

      const res = await fetch(`${resolveApiBase()}/api/v1/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: auth.refreshToken }),
      });
      if (!res.ok) return null;

      const data = await res.json();
      const updated = {
        ...auth,
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      return data.access_token as string;
    } catch {
      return null;
    } finally {
      refreshingPromise = null;
    }
  })();

  return refreshingPromise;
}

function forceLogout() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // bỏ qua
  }
  if (typeof window !== "undefined") {
    window.location.href = "/login";
  }
}

function buildHeaders(options?: RequestInit): Record<string, string> {
  const headers: Record<string, string> = {};

  if (!(options?.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  if (typeof window !== "undefined") {
    try {
      const authRaw = localStorage.getItem(STORAGE_KEY);
      if (authRaw) {
        const auth = JSON.parse(authRaw);
        if (auth?.accessToken) {
          headers["Authorization"] = `Bearer ${auth.accessToken}`;
        }
      }
    } catch (e) {
      console.error("Failed to parse auth from localStorage", e);
    }
  }

  return headers;
}

export async function apiFetch(path: string, options?: RequestInit) {
  const url = `${resolveApiBase()}${path}`;

  const doFetch = (token?: string) => {
    const headers = buildHeaders(options);
    if (token) headers["Authorization"] = `Bearer ${token}`;
    return fetch(url, {
      ...options,
      headers: { ...headers, ...(options?.headers as Record<string, string>) },
    });
  };

  let res: Response;
  try {
    res = await doFetch();
  } catch (err) {
    throw new NetworkError(url, err);
  }

  if (res.status === 401 && typeof window !== "undefined") {
    const newToken = await tryRefreshToken();
    if (newToken) {
      try {
        res = await doFetch(newToken);
      } catch (err) {
        throw new NetworkError(url, err);
      }
    }
    if (res.status === 401) {
      forceLogout();
      throw new ApiError(401, path, "Phiên đăng nhập hết hạn. Vui lòng đăng nhập lại.");
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res, path);
  }
  return res;
}

export function getApiBaseUrl(): string {
  return resolveApiBase();
}
