"use client";

import { useEffect } from "react";
import { report } from "@/shared/report";

/** Сломалась сама оболочка: ни стилей, ни перевода здесь может не быть. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => void report(error), [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", alignContent: "center", gap: 20, padding: "0 6vw", background: "#17100d", color: "#f6ecdd", font: "18px/1.5 system-ui, sans-serif" }}>
        <h1 style={{ margin: 0, fontSize: "clamp(48px, 9vw, 130px)", lineHeight: 0.9 }}>Something broke</h1>
        <p style={{ margin: 0 }}>Your data is safe. Try opening the page again.</p>
        <button type="button" onClick={() => retry()} style={{ width: "fit-content", padding: "14px 24px", border: 0, borderRadius: 4, background: "#f6ecdd", color: "#17100d", font: "600 18px system-ui, sans-serif", cursor: "pointer" }}>Try again</button>
      </body>
    </html>
  );
}
