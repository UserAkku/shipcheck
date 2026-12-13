import { scanSite } from "@/lib/report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const COLORS: Record<string, string> = {
  A: "#3ddc97",
  B: "#3ddc97",
  C: "#ffc247",
  D: "#ffc247",
  E: "#ff5d5d",
  F: "#ff5d5d",
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const url = searchParams.get("url") || "";
  let label = "error";
  let color = "#6b7480";
  try {
    const report = await scanSite(url);
    label = `${report.score}/100 ${report.grade}`;
    color = COLORS[report.grade] || "#6b7480";
  } catch {
    label = "unreachable";
  }
  const left = "shipcheck";
  const lw = 74;
  const rw = Math.max(52, label.length * 7.4 + 18);
  const width = lw + rw;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${left}: ${label}">
  <linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>
  <rect width="${width}" height="20" rx="3" fill="#0e1013"/>
  <rect x="${lw}" width="${rw}" height="20" rx="3" fill="${color}"/>
  <rect width="${width}" height="20" rx="3" fill="url(#s)"/>
  <g fill="#eef1f5" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
    <text x="${lw / 2}" y="14">${left}</text>
    <text x="${lw + rw / 2}" y="14" fill="#0b0d0f" font-weight="700">${label}</text>
  </g>
</svg>`;
  return new Response(svg, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=600",
    },
  });
}
