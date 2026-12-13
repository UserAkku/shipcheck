import * as cheerio from "cheerio";
import { promises as dns } from "node:dns";
import * as tls from "node:tls";

export type Status = "pass" | "warn" | "fail" | "info" | "skip";

export type CategoryId =
  | "reachability"
  | "transport"
  | "security"
  | "performance"
  | "content"
  | "resilience";

export interface Fix {
  text: string;
  code?: string;
}

export interface CheckResult {
  id: string;
  category: CategoryId;
  title: string;
  status: Status;
  weight: number;
  detail: string;
  value?: string;
  fix?: Fix;
}

export interface CategoryScore {
  id: CategoryId;
  label: string;
  weight: number;
  score: number;
  pass: number;
  warn: number;
  fail: number;
  total: number;
}

export interface Probe {
  status: number;
  ok: boolean;
  bytes: number;
  text: string;
  error?: string;
}

export interface ScanMeta {
  url: string;
  finalUrl: string;
  status: number;
  ttfbMs: number;
  totalMs: number;
  htmlBytes: number;
  server: string;
  poweredBy: string;
  redirects: { from: string; to: string; status: number }[];
  dns: { a: string[]; aaaa: string[]; cname?: string; error?: string };
  tls: {
    protocol?: string;
    issuer?: string;
    validTo?: string;
    daysLeft?: number;
    valid: boolean;
    error?: string;
  };
  probes: {
    robots?: Probe;
    sitemap?: Probe;
    notFound?: Probe;
    securityTxt?: Probe;
    httpRedirect?: { location?: string; status: number };
  };
}

export interface ScanReport {
  meta: ScanMeta;
  score: number;
  grade: string;
  checks: CheckResult[];
  categories: CategoryScore[];
  counts: { pass: number; warn: number; fail: number; info: number; skip: number };
  blockers: number;
}

const CATEGORIES: { id: CategoryId; label: string; weight: number }[] = [
  { id: "reachability", label: "Reachability", weight: 15 },
  { id: "transport", label: "Transport & TLS", weight: 12 },
  { id: "security", label: "Security headers", weight: 20 },
  { id: "performance", label: "Performance", weight: 18 },
  { id: "content", label: "Crawlability & metadata", weight: 20 },
  { id: "resilience", label: "Resilience & hygiene", weight: 15 },
];

const TIMEOUT_MS = 9000;

export function normalizeUrl(input: string): string {
  let raw = (input || "").trim();
  if (!raw) throw new Error("Enter a URL to scan.");
  if (!/^https?:\/\//i.test(raw)) raw = "https://" + raw;
  const u = new URL(raw);
  if (!u.hostname.includes(".")) throw new Error("That does not look like a hostname.");
  return u.toString();
}

const PRIVATE_HOST =
  /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|169\.254\.|::1|\[::1\]|172\.(1[6-9]|2\d|3[01])\.)/i;

export function assertPublicHost(hostname: string) {
  if (PRIVATE_HOST.test(hostname) || hostname.endsWith(".local") || hostname.endsWith(".internal")) {
    throw new Error("Private and loopback hosts cannot be scanned.");
  }
}

async function timedFetch(
  url: string,
  init: RequestInit = {},
  timeout = TIMEOUT_MS,
): Promise<{ res: Response; ttfbMs: number; totalMs: number; body: string; bytes: number }> {
  const started = Date.now();
  const res = await fetch(url, {
    ...init,
    redirect: "manual",
    signal: AbortSignal.timeout(timeout),
    headers: {
      "user-agent": "ShipCheck/1.0 (+https://shipcheck.vercel.app) pre-deploy scanner",
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "accept-encoding": "gzip, deflate, br",
      ...(init.headers || {}),
    },
  });
  const ttfbMs = Date.now() - started;
  const buf = await res.arrayBuffer();
  const totalMs = Date.now() - started;
  return {
    res,
    ttfbMs,
    totalMs,
    body: new TextDecoder("utf-8").decode(buf),
    bytes: buf.byteLength,
  };
}

async function probe(url: string): Promise<Probe> {
  try {
    const { res, body, bytes } = await timedFetch(url, {}, 6000);
    return { status: res.status, ok: res.ok, bytes, text: body };
  } catch (e) {
    return { status: 0, ok: false, bytes: 0, text: "", error: (e as Error).message };
  }
}

function certInfo(hostname: string): Promise<ScanMeta["tls"]> {
  return new Promise((resolve) => {
    const done = (v: ScanMeta["tls"]) => {
      try {
        socket.destroy();
      } catch {
        /* ignore */
      }
      resolve(v);
    };
    const socket = tls.connect(
      { host: hostname, port: 443, servername: hostname, timeout: 6000, rejectUnauthorized: false },
      () => {
        const cert = socket.getPeerCertificate();
        if (!cert || !cert.valid_to) {
          done({ valid: false, error: "No certificate returned" });
          return;
        }
        const validTo = new Date(cert.valid_to);
        const daysLeft = Math.round((validTo.getTime() - Date.now()) / 86400000);
        const issuer =
          (cert.issuer && (cert.issuer.O || cert.issuer.CN)) || cert.issuer?.CN || "unknown";
        done({
          protocol: socket.getProtocol() || undefined,
          issuer: String(issuer),
          validTo: validTo.toISOString(),
          daysLeft,
          valid: socket.authorized === true && daysLeft > 0,
          error: socket.authorized ? undefined : String(socket.authorizationError || ""),
        });
      },
    );
    socket.on("error", (e) => done({ valid: false, error: e.message }));
    socket.on("timeout", () => done({ valid: false, error: "TLS handshake timed out" }));
  });
}

export async function collect(target: string): Promise<ScanMeta & { html: string; headers: Headers }> {
  const url = normalizeUrl(target);
  const start = new URL(url);
  assertPublicHost(start.hostname);

  const redirects: ScanMeta["redirects"] = [];
  let current = url;
  let res: Response | null = null;
  let html = "";
  let bytes = 0;
  let ttfb = 0;
  let total = 0;

  for (let hop = 0; hop < 5; hop++) {
    const r = await timedFetch(current);
    if (r.res.status >= 300 && r.res.status < 400 && r.res.headers.get("location")) {
      const next = new URL(r.res.headers.get("location") as string, current).toString();
      redirects.push({ from: current, to: next, status: r.res.status });
      current = next;
      continue;
    }
    res = r.res;
    html = r.body;
    bytes = r.bytes;
    ttfb = r.ttfbMs;
    total = r.totalMs;
    break;
  }

  if (!res) throw new Error("Too many redirects (more than 5).");

  const finalUrl = new URL(current);
  assertPublicHost(finalUrl.hostname);

  const [dnsResult, tlsResult, robots, sitemap, notFound, securityTxt, httpProbe] =
    await Promise.all([
      (async () => {
        try {
          const [a, aaaa] = await Promise.all([
            dns.resolve4(finalUrl.hostname).catch(() => [] as string[]),
            dns.resolve6(finalUrl.hostname).catch(() => [] as string[]),
          ]);
          return { a, aaaa };
        } catch (e) {
          return { a: [], aaaa: [], error: (e as Error).message };
        }
      })(),
      finalUrl.protocol === "https:" ? certInfo(finalUrl.hostname) : Promise.resolve({ valid: false, error: "Not served over HTTPS" }),
      probe(new URL("/robots.txt", finalUrl.origin).toString()),
      probe(new URL("/sitemap.xml", finalUrl.origin).toString()),
      probe(new URL("/shipcheck-404-probe-" + Date.now(), finalUrl.origin).toString()),
      probe(new URL("/.well-known/security.txt", finalUrl.origin).toString()),
      (async () => {
        if (finalUrl.protocol !== "https:") return { status: 0 };
        try {
          const r = await timedFetch("http://" + finalUrl.host + finalUrl.pathname, {}, 6000);
          return { status: r.res.status, location: r.res.headers.get("location") || undefined };
        } catch {
          return { status: 0 };
        }
      })(),
    ]);

  return {
    url,
    finalUrl: current,
    status: res.status,
    ttfbMs: ttfb,
    totalMs: total,
    htmlBytes: bytes,
    server: res.headers.get("server") || "",
    poweredBy: res.headers.get("x-powered-by") || "",
    redirects,
    dns: dnsResult,
    tls: tlsResult,
    probes: { robots, sitemap, notFound, securityTxt, httpRedirect: httpProbe },
    html,
    headers: res.headers,
  };
}
