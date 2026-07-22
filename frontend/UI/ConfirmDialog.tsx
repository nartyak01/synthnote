"use client";

import type { ReactNode } from "react";

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  busyLabel?: string;
  confirmVariant?: "destructive" | "primary";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Xóa",
  cancelLabel = "Huỷ",
  busyLabel = "Đang xóa…",
  confirmVariant = "destructive",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  const confirmBg = confirmVariant === "primary" ? "var(--primary)" : "oklch(0.55 0.2 25)";
  const confirmShadow = confirmVariant === "primary"
    ? "0 8px 18px -8px var(--primary)"
    : "0 8px 18px -8px oklch(0.55 0.2 25)";

  return (
    <div
      onClick={busy ? undefined : onCancel}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 70,
        background: "oklch(0.2 0.04 286 / 0.42)",
        backdropFilter: "blur(3px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        style={{
          width: 420,
          maxWidth: "100%",
          background: "var(--surface)",
          borderRadius: 20,
          border: "1px solid var(--border)",
          boxShadow: "0 30px 80px -20px rgba(40,20,90,0.5)",
          overflow: "hidden",
        }}
      >
        <div style={{ padding: "22px 22px 16px" }}>
          <div id="confirm-dialog-title" style={{ fontSize: 17, fontWeight: 700, color: "var(--text)", marginBottom: 10 }}>
            {title}
          </div>
          <div style={{ fontSize: 14, lineHeight: 1.55, color: "var(--text-2)", whiteSpace: "pre-line" }}>
            {message}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            gap: 10,
            justifyContent: "flex-end",
            padding: "0 22px 20px",
          }}
        >
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            style={{
              border: "1px solid var(--border)",
              background: "var(--surface)",
              color: "var(--text-2)",
              borderRadius: 11,
              padding: "10px 18px",
              cursor: busy ? "default" : "pointer",
              fontFamily: "inherit",
              fontSize: 13.5,
              fontWeight: 600,
              opacity: busy ? 0.6 : 1,
            }}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            style={{
              border: "none",
              background: confirmBg,
              color: "#fff",
              borderRadius: 11,
              padding: "10px 18px",
              cursor: busy ? "default" : "pointer",
              fontFamily: "inherit",
              fontSize: 13.5,
              fontWeight: 700,
              opacity: busy ? 0.75 : 1,
              boxShadow: confirmShadow,
            }}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
