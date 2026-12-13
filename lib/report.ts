import * as cheerio from "cheerio";
import { collect, type CategoryScore, type CheckResult, type ScanReport, type Status } from "./scan";
import { CHECKS, type Ctx } from "./checks";

export const CATEGORY_META: { id: CategoryScore["id"]; label: string; weight: number; blurb: string }[] = [
  { id: "reachability", label: "Reachability", weight: 15, blurb: "Can a client find and open the site at all." },
  { id: "transport", label: "Transport & TLS", weight: 12, blurb: "Encryption in transit, certificates, HSTS." },
  { id: "security", label: "Security headers", weight: 20, blurb: "The response headers that limit XSS, clickjacking and leakage." },
  { id: "performance", label: "Performance", weight: 18, blurb: "Compression, caching and what blocks first paint." },
  { id: "content", label: "Crawlability & metadata", weight: 20, blurb: "Titles, canonicals, robots and share previews." },
  { id: "resilience", label: "Resilience & hygiene", weight: 15, blurb: "404s, third-party blast radius, integrity, mixed content." },
];

const VALUE: Record<Status, number | null> = {
  pass: 1,
  warn: 0.5,
  fail: 0,
  info: null,
  skip: null,
};

function gradeFor(score: number): string {
  if (score >= 92) return "A";
  if (score >= 84) return "B";
  if (score >= 74) return "C";
  if (score >= 64) return "D";
  if (score >= 50) return "E";
  return "F";
}

export async function scanSite(target: string): Promise<ScanReport> {
  const meta = await collect(target);
  const $ = cheerio.load(meta.html);
  const ctx: Ctx = { meta, html: meta.html, headers: meta.headers, $ };

  const checks: CheckResult[] = CHECKS.map((def) => {
    let out;
    try {
      out = def.run(ctx);
    } catch (e) {
      out = { status: "warn" as Status, detail: `This check could not complete: ${(e as Error).message}` };
    }
    return {
      id: def.id,
      category: def.category,
      title: def.title,
      weight: def.weight,
      status: out.status,
      detail: out.detail,
      value: out.value,
      fix: out.fix,
    };
  });

  const categories: CategoryScore[] = CATEGORY_META.map((c) => {
    const rows = checks.filter((k) => k.category === c.id);
    const scored = rows.filter((k) => VALUE[k.status] !== null);
    const totalWeight = scored.reduce((s, k) => s + k.weight, 0);
    const earned = scored.reduce((s, k) => s + k.weight * (VALUE[k.status] as number), 0);
    return {
      id: c.id,
      label: c.label,
      weight: c.weight,
      score: totalWeight ? Math.round((earned / totalWeight) * 100) : 0,
      pass: rows.filter((k) => k.status === "pass").length,
      warn: rows.filter((k) => k.status === "warn").length,
      fail: rows.filter((k) => k.status === "fail").length,
      total: rows.length,
    };
  });

  const score = Math.round(
    categories.reduce((s, c) => s + c.score * (c.weight / 100), 0),
  );

  return {
    meta: {
      url: meta.url,
      finalUrl: meta.finalUrl,
      status: meta.status,
      ttfbMs: meta.ttfbMs,
      totalMs: meta.totalMs,
      htmlBytes: meta.htmlBytes,
      server: meta.server,
      poweredBy: meta.poweredBy,
      redirects: meta.redirects,
      dns: meta.dns,
      tls: meta.tls,
      probes: meta.probes,
    },
    score,
    grade: gradeFor(score),
    checks,
    categories,
    counts: {
      pass: checks.filter((k) => k.status === "pass").length,
      warn: checks.filter((k) => k.status === "warn").length,
      fail: checks.filter((k) => k.status === "fail").length,
      info: checks.filter((k) => k.status === "info").length,
      skip: checks.filter((k) => k.status === "skip").length,
    },
    blockers: checks.filter((k) => k.status === "fail").length,
  };
}
