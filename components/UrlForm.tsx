"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function UrlForm({ initial = "", label = "Scan" }: { initial?: string; label?: string }) {
  const [url, setUrl] = useState(initial);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  return (
    <form
      className="scan-form"
      onSubmit={(e) => {
        e.preventDefault();
        const value = url.trim();
        if (!value) return;
        setBusy(true);
        router.push(`/scan?url=${encodeURIComponent(value)}`);
      }}
    >
      <input
        className="scan-input mono"
        placeholder="https://your-site.com"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        spellCheck={false}
        autoComplete="off"
        aria-label="URL to scan"
      />
      <button className="btn" type="submit" disabled={busy}>
        {busy ? "Scanning…" : label}
      </button>
    </form>
  );
}
