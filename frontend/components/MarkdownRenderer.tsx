"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";

interface MarkdownRendererProps {
  content: string;
}

const components: Components = {
  p: ({ children }) => (
    <p style={{ margin: "0 0 0.65em", lineHeight: 1.6 }}>{children}</p>
  ),
  ul: ({ children }) => (
    <ul style={{ margin: "0.35em 0 0.65em", paddingLeft: "1.25em", lineHeight: 1.6 }}>{children}</ul>
  ),
  ol: ({ children }) => (
    <ol style={{ margin: "0.35em 0 0.65em", paddingLeft: "1.25em", lineHeight: 1.6 }}>{children}</ol>
  ),
  li: ({ children }) => <li style={{ marginBottom: "0.25em" }}>{children}</li>,
  h1: ({ children }) => (
    <h1 style={{ margin: "0.5em 0 0.35em", fontSize: "1.15em", fontWeight: 700, lineHeight: 1.35 }}>{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 style={{ margin: "0.5em 0 0.35em", fontSize: "1.08em", fontWeight: 700, lineHeight: 1.35 }}>{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 style={{ margin: "0.45em 0 0.3em", fontSize: "1em", fontWeight: 700, lineHeight: 1.35 }}>{children}</h3>
  ),
  strong: ({ children }) => <strong style={{ fontWeight: 700, color: "var(--text)" }}>{children}</strong>,
  em: ({ children }) => <em>{children}</em>,
  blockquote: ({ children }) => (
    <blockquote
      style={{
        margin: "0.5em 0",
        paddingLeft: "0.85em",
        borderLeft: "3px solid var(--border)",
        color: "var(--text-2)",
      }}
    >
      {children}
    </blockquote>
  ),
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      style={{ color: "var(--primary)", textDecoration: "underline" }}
    >
      {children}
    </a>
  ),
  code: ({ className, children, ...props }) => {
    const isBlock = Boolean(className);
    if (isBlock) {
      return (
        <code
          className={className}
          style={{
            display: "block",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
            fontSize: "0.88em",
            lineHeight: 1.5,
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
          }}
          {...props}
        >
          {children}
        </code>
      );
    }
    return (
      <code
        style={{
          background: "var(--bg)",
          borderRadius: 4,
          padding: "0.1em 0.35em",
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
          fontSize: "0.88em",
        }}
        {...props}
      >
        {children}
      </code>
    );
  },
  pre: ({ children }) => (
    <pre
      style={{
        margin: "0.5em 0",
        padding: "0.75em 0.9em",
        borderRadius: 10,
        background: "var(--bg)",
        border: "1px solid var(--border)",
        overflowX: "auto",
      }}
    >
      {children}
    </pre>
  ),
  table: ({ children }) => (
    <div style={{ overflowX: "auto", margin: "0.5em 0" }}>
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          fontSize: "0.92em",
        }}
      >
        {children}
      </table>
    </div>
  ),
  th: ({ children }) => (
    <th
      style={{
        border: "1px solid var(--border)",
        padding: "6px 8px",
        textAlign: "left",
        fontWeight: 700,
        background: "var(--bg)",
      }}
    >
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td style={{ border: "1px solid var(--border)", padding: "6px 8px" }}>{children}</td>
  ),
  hr: () => <hr style={{ margin: "0.75em 0", border: "none", borderTop: "1px solid var(--border)" }} />,
};

export default function MarkdownRenderer({ content }: MarkdownRendererProps) {
  if (!content.trim()) return null;

  return (
    <div style={{ fontSize: "inherit", color: "inherit", wordBreak: "break-word" }}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
