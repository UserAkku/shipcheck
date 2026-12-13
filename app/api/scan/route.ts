import { NextResponse } from "next/server";
import { scanSite } from "@/lib/report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const url = searchParams.get("url");
  const min = Number(searchParams.get("min") || 0);

  if (!url) {
    return NextResponse.json({ error: "Pass ?url=" }, { status: 400 });
  }

  try {
    const report = await scanSite(url);
    const payload = {
      url: report.meta.finalUrl,
      score: report.score,
      grade: report.grade,
      passed: report.counts.pass,
      warned: report.counts.warn,
      failed: report.counts.fail,
      threshold: min,
      gate: report.score >= min ? "pass" : "fail",
      categories: report.categories.map((c) => ({ id: c.id, score: c.score, weight: c.weight })),
      blockers: report.checks
        .filter((k) => k.status === "fail")
        .map((k) => ({ id: k.id, title: k.title, detail: k.detail, fix: k.fix?.text })),
      warnings: report.checks
        .filter((k) => k.status === "warn")
        .map((k) => ({ id: k.id, title: k.title, detail: k.detail })),
    };
    return NextResponse.json(payload, {
      status: report.score >= min ? 200 : 412,
      headers: { "cache-control": "no-store" },
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 });
  }
}
