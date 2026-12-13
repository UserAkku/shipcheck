import * as cheerio from "cheerio";
import type { CategoryId, CheckResult, ScanMeta, Status } from "./scan";

export interface Ctx {
  meta: ScanMeta;
  html: string;
  headers: Headers;
  $: cheerio.CheerioAPI;
}

type Out = { status: Status; detail: string; value?: string; fix?: CheckResult["fix"] };

interface Def {
  id: string;
  category: CategoryId;
  title: string;
  weight: number;
  run: (c: Ctx) => Out;
}

const h = (c: Ctx, name: string) => (c.headers.get(name) || "").trim();

const NEXT_HEADERS = `// next.config.ts
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Content-Security-Policy", value: "default-src 'self'; img-src 'self' data: https:; script-src 'self'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "X-Frame-Options", value: "DENY" },
];

export default {
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};`;

const NGINX_HEADERS = `# nginx
add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
add_header X-Frame-Options "DENY" always;
add_header Content-Security-Policy "default-src 'self'; script-src 'self'" always;`;

const pass = (detail: string, value?: string): Out => ({ status: "pass", detail, value });
const warn = (detail: string, value?: string, fix?: Out["fix"]): Out => ({ status: "warn", detail, value, fix });
const fail = (detail: string, value?: string, fix?: Out["fix"]): Out => ({ status: "fail", detail, value, fix });
const info = (detail: string, value?: string): Out => ({ status: "info", detail, value });
const skip = (detail: string): Out => ({ status: "skip", detail });

export const CHECKS: Def[] = [
  // ---------------- reachability ----------------
  {
    id: "r-https",
    category: "reachability",
    title: "Served over HTTPS",
    weight: 20,
    run: (c) =>
      c.meta.finalUrl.startsWith("https://")
        ? pass("The final response is served over TLS.", "https")
        : fail("The page is served over plain HTTP. Every modern browser marks it as not secure.", "http", {
            text: "Terminate TLS at the edge and redirect all HTTP traffic to HTTPS.",
            code: NGINX_HEADERS,
          }),
  },
  {
    id: "r-status",
    category: "reachability",
    title: "Root URL answers 2xx",
    weight: 20,
    run: (c) =>
      c.meta.status >= 200 && c.meta.status < 300
        ? pass(`The server answered ${c.meta.status}.`, String(c.meta.status))
        : fail(`The server answered ${c.meta.status}. Visitors and uptime checks see an error.`, String(c.meta.status)),
  },
  {
    id: "r-redirect-http",
    category: "reachability",
    title: "HTTP redirects to HTTPS",
    weight: 15,
    run: (c) => {
      const p = c.meta.probes.httpRedirect;
      if (!p || !p.status) return skip("Could not reach the site over HTTP to test the redirect.");
      const to = p.location || "";
      if (p.status >= 300 && p.status < 400 && to.startsWith("https://"))
        return pass("Plain HTTP requests are redirected to the HTTPS URL.", `${p.status} → ${to}`);
      if (p.status >= 200 && p.status < 300)
        return fail("Plain HTTP serves the page directly instead of redirecting. Cookies and content travel unencrypted.", `${p.status}`, {
          text: "Add a permanent redirect from http to https at the edge.",
          code: `# nginx\nserver {\n  listen 80;\n  server_name example.com;\n  return 301 https://$host$request_uri;\n}`,
        });
      return warn("The HTTP redirect answered with an unexpected status.", String(p.status));
    },
  },
  {
    id: "r-redirect-chain",
    category: "reachability",
    title: "Short redirect chain",
    weight: 10,
    run: (c) => {
      const n = c.meta.redirects.length;
      if (n === 0) return pass("The URL resolves in a single request.", "0 redirects");
      if (n <= 2) return pass(`Resolved in ${n} redirect${n === 1 ? "" : "s"}.`, `${n} redirects`);
      return warn(
        `The URL takes ${n} redirects to resolve. Each hop costs a round trip before the first byte.`,
        `${n} redirects`,
        { text: "Point the URL directly at its canonical host and path; collapse duplicate hops." },
      );
    },
  },
  {
    id: "r-dns",
    category: "reachability",
    title: "DNS resolves",
    weight: 10,
    run: (c) => {
      const { a, aaaa } = c.meta.dns;
      if (a.length || aaaa.length)
        return pass(
          `Resolves to ${a.length} IPv4 and ${aaaa.length} IPv6 address${aaaa.length === 1 ? "" : "es"}.`,
          [...a, ...aaaa].slice(0, 4).join(", "),
        );
      return fail("No A or AAAA records were returned for the hostname.", c.meta.dns.error || "no records");
    },
  },
  {
    id: "r-ipv6",
    category: "reachability",
    title: "IPv6 reachable",
    weight: 10,
    run: (c) =>
      c.meta.dns.aaaa.length
        ? pass("An AAAA record is published, so IPv6-only clients can connect.", c.meta.dns.aaaa[0])
        : warn("No AAAA record. IPv6-only mobile networks fall back to translation.", "IPv4 only", {
            text: "Publish an AAAA record on your host or CDN.",
          }),
  },
  {
    id: "r-ttfb",
    category: "reachability",
    title: "First byte under 800 ms",
    weight: 15,
    run: (c) => {
      const t = c.meta.ttfbMs;
      if (t < 800) return pass(`First byte arrived in ${t} ms.`, `${t} ms`);
      if (t < 1500) return warn(`First byte took ${t} ms. Above 800 ms starts to feel slow on mobile.`, `${t} ms`, {
        text: "Cache the HTML at the edge, or move rendering closer to your users.",
      });
      return fail(`First byte took ${t} ms.`, `${t} ms`, {
        text: "Look at server render time and database calls before the first byte; add edge caching.",
      });
    },
  },

  // ---------------- transport ----------------
  {
    id: "t-tls-version",
    category: "transport",
    title: "TLS 1.2 or newer",
    weight: 25,
    run: (c) => {
      const p = c.meta.tls.protocol;
      if (!p) return fail("No TLS handshake could be completed.", c.meta.tls.error || "handshake failed");
      if (p === "TLSv1.3") return pass("The handshake negotiated TLS 1.3.", p);
      if (p === "TLSv1.2") return pass("The handshake negotiated TLS 1.2.", p);
      return fail(`The handshake negotiated ${p}, which browsers no longer accept.`, p);
    },
  },
  {
    id: "t-cert",
    category: "transport",
    title: "Certificate is trusted and current",
    weight: 20,
    run: (c) => {
      const t = c.meta.tls;
      if (t.valid) return pass(`Certificate from ${t.issuer} is valid for this host.`, t.issuer);
      return fail("The certificate did not validate for this hostname.", t.error || "invalid certificate");
    },
  },
  {
    id: "t-cert-expiry",
    category: "transport",
    title: "Certificate has 14+ days left",
    weight: 15,
    run: (c) => {
      const d = c.meta.tls.daysLeft;
      if (d === undefined) return skip("No certificate expiry was read.");
      if (d > 14) return pass(`Expires in ${d} days.`, `${d} days left`);
      if (d > 0) return warn(`Expires in ${d} days. Renewal is close.`, `${d} days left`, {
        text: "Renew the certificate and confirm auto-renewal is on.",
      });
      return fail("The certificate has expired.", `${d} days`);
    },
  },
  {
    id: "t-hsts",
    category: "transport",
    title: "Strict-Transport-Security sent",
    weight: 20,
    run: (c) => {
      const v = h(c, "strict-transport-security");
      return v
        ? pass("Browsers are told to stay on HTTPS for this host.", v)
        : fail("No HSTS header. The first request in a session can still be downgraded.", "missing", {
            text: "Send HSTS on every HTTPS response.",
            code: `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`,
          });
    },
  },
  {
    id: "t-hsts-age",
    category: "transport",
    title: "HSTS max-age is long enough",
    weight: 10,
    run: (c) => {
      const v = h(c, "strict-transport-security");
      const m = v.match(/max-age=(\d+)/i);
      if (!m) return skip("HSTS is not set, so there is no max-age to check.");
      const age = Number(m[1]);
      if (age >= 15552000) return pass(`max-age is ${age} seconds.`, `${age}s`);
      return warn(`max-age is only ${age} seconds. Browsers ignore short HSTS windows quickly.`, `${age}s`, {
        text: "Use at least max-age=15552000 (180 days); 63072000 (2 years) if you are sure.",
      });
    },
  },
  {
    id: "t-http2",
    category: "transport",
    title: "HTTP/2 or newer",
    weight: 10,
    run: (c) => {
      const alt = h(c, "alt-svc");
      if (alt.includes("h3")) return pass("The server advertises HTTP/3 over QUIC.", alt.slice(0, 80));
      return info(
        "The response was fetched over HTTP/1.1 from this scanner. Enable HTTP/2 at the edge for multiplexed assets.",
        "h2 not observed",
      );
    },
  },

  // ---------------- security ----------------
  {
    id: "s-csp",
    category: "security",
    title: "Content-Security-Policy present",
    weight: 22,
    run: (c) => {
      const v = h(c, "content-security-policy");
      return v
        ? pass("A CSP is set, which limits what injected scripts can do.", v.slice(0, 120))
        : fail("No Content-Security-Policy. One injected script can read cookies and call your APIs.", "missing", {
            text: "Start with a report-only policy, then enforce it.",
            code: NEXT_HEADERS,
          });
    },
  },
  {
    id: "s-csp-inline",
    category: "security",
    title: "CSP avoids unsafe-inline scripts",
    weight: 10,
    run: (c) => {
      const v = h(c, "content-security-policy");
      if (!v) return skip("No CSP to inspect.");
      const scriptSrc = v.split(";").map((s) => s.trim()).find((s) => s.toLowerCase().startsWith("script-src"));
      if (!scriptSrc) return pass("No script-src directive, so the default-src policy applies.", "default-src");
      if (scriptSrc.includes("'unsafe-inline'"))
        return warn("script-src allows 'unsafe-inline', which weakens the policy against XSS.", "unsafe-inline", {
          text: "Replace inline scripts with nonce or hash based loading.",
        });
      return pass("script-src does not allow inline scripts.", scriptSrc.slice(0, 80));
    },
  },
  {
    id: "s-frame",
    category: "security",
    title: "Clickjacking blocked",
    weight: 14,
    run: (c) => {
      const xfo = h(c, "x-frame-options");
      const csp = h(c, "content-security-policy");
      if (xfo || csp.includes("frame-ancestors")) return pass("Framing is restricted.", xfo || "frame-ancestors");
      return fail("The page can be framed by any site, so it can be clickjacked.", "missing", {
        text: "Send X-Frame-Options DENY, or frame-ancestors 'none' in the CSP.",
        code: `X-Frame-Options: DENY`,
      });
    },
  },
  {
    id: "s-nosniff",
    category: "security",
    title: "MIME sniffing disabled",
    weight: 12,
    run: (c) => {
      const v = h(c, "x-content-type-options").toLowerCase();
      return v.includes("nosniff")
        ? pass("Browsers will not guess content types.", v)
        : fail("No X-Content-Type-Options: nosniff. Uploaded files can be sniffed as scripts.", "missing", {
            text: "Add the header on every response.",
            code: `X-Content-Type-Options: nosniff`,
          });
    },
  },
  {
    id: "s-referrer",
    category: "security",
    title: "Referrer-Policy set",
    weight: 10,
    run: (c) => {
      const v = h(c, "referrer-policy");
      return v
        ? pass("Outbound referrer data is limited.", v)
        : warn("No Referrer-Policy. Full URLs leak to third parties through the Referer header.", "missing", {
            text: "Send a referrer policy.",
            code: `Referrer-Policy: strict-origin-when-cross-origin`,
          });
    },
  },
  {
    id: "s-permissions",
    category: "security",
    title: "Permissions-Policy set",
    weight: 8,
    run: (c) => {
      const v = h(c, "permissions-policy");
      return v
        ? pass("Browser features are explicitly gated.", v.slice(0, 100))
        : warn("No Permissions-Policy, so camera, microphone and geolocation are available to any frame.", "missing", {
            text: "Deny the features you do not use.",
            code: `Permissions-Policy: camera=(), microphone=(), geolocation=()`,
          });
    },
  },
  {
    id: "s-coop",
    category: "security",
    title: "Cross-Origin-Opener-Policy",
    weight: 6,
    run: (c) => {
      const v = h(c, "cross-origin-opener-policy");
      return v ? pass("Cross-origin window references are isolated.", v) : info("No COOP header. It is optional unless you use cross-origin isolation.", "missing");
    },
  },
  {
    id: "s-leak",
    category: "security",
    title: "Server versions not disclosed",
    weight: 8,
    run: (c) => {
      const leaks = [c.meta.server, c.meta.poweredBy].filter((v) => v && /\d/.test(v));
      if (!leaks.length) return pass("No version numbers in Server or X-Powered-By.", c.meta.server || "hidden");
      return warn("The server advertises its software version.", leaks.join(" / "), {
        text: "Strip version details from response headers at the proxy.",
        code: `server_tokens off;\nproxy_hide_header X-Powered-By;`,
      });
    },
  },
  {
    id: "s-cookies",
    category: "security",
    title: "Cookies are hardened",
    weight: 6,
    run: (c) => {
      const raw = c.headers.get("set-cookie");
      if (!raw) return info("The root response sets no cookies.", "none");
      const missing: string[] = [];
      if (!/;\s*secure/i.test(raw)) missing.push("Secure");
      if (!/;\s*httponly/i.test(raw)) missing.push("HttpOnly");
      if (!/;\s*samesite/i.test(raw)) missing.push("SameSite");
      return missing.length
        ? warn(`A cookie is missing ${missing.join(", ")}.`, raw.slice(0, 80), {
            text: "Set Secure, HttpOnly and SameSite on session cookies.",
            code: `Set-Cookie: session=...; Secure; HttpOnly; SameSite=Lax; Path=/`,
          })
        : pass("Cookies on the root response carry Secure, HttpOnly and SameSite.", "hardened");
    },
  },

  // ---------------- performance ----------------
  {
    id: "p-compression",
    category: "performance",
    title: "Response is compressed",
    weight: 18,
    run: (c) => {
      const v = h(c, "content-encoding");
      if (/br|gzip|zstd/i.test(v)) return pass(`The HTML is compressed with ${v}.`, v);
      return fail("The HTML is sent uncompressed. Text assets can shrink by 70% or more.", v || "none", {
        text: "Enable brotli and gzip at the edge.",
        code: `gzip on;\ngzip_types text/html text/css application/javascript application/json;`,
      });
    },
  },
  {
    id: "p-cache",
    category: "performance",
    title: "Cache-Control declared",
    weight: 14,
    run: (c) => {
      const v = h(c, "cache-control");
      if (!v) return fail("No Cache-Control header, so intermediaries and browsers guess.", "missing", {
        text: "Set an explicit policy per route.",
        code: `# static assets\nCache-Control: public, max-age=31536000, immutable\n# HTML\nCache-Control: public, max-age=0, s-maxage=60, stale-while-revalidate=300`,
      });
      if (/no-store/i.test(v)) return warn("The page is marked no-store, so nothing can cache it.", v);
      return pass("A cache policy is declared.", v);
    },
  },
  {
    id: "p-etag",
    category: "performance",
    title: "Validators present",
    weight: 8,
    run: (c) => {
      const etag = h(c, "etag");
      const lm = h(c, "last-modified");
      if (etag || lm) return pass("Revalidation is possible, so unchanged pages cost no body transfer.", etag || lm);
      return warn("No ETag or Last-Modified. Every revisit re-downloads the page.", "missing", {
        text: "Enable ETag generation on your server or CDN.",
      });
    },
  },
  {
    id: "p-html-size",
    category: "performance",
    title: "HTML payload under 200 KB",
    weight: 14,
    run: (c) => {
      const kb = Math.round(c.meta.htmlBytes / 1024);
      if (kb < 200) return pass(`The document is ${kb} KB.`, `${kb} KB`);
      if (kb < 500) return warn(`The document is ${kb} KB. Large documents delay first render on mobile.`, `${kb} KB`, {
        text: "Move inline data and state out of the HTML; stream the shell first.",
      });
      return fail(`The document is ${kb} KB.`, `${kb} KB`, {
        text: "Ship a smaller shell and load the rest after paint.",
      });
    },
  },
  {
    id: "p-blocking",
    category: "performance",
    title: "Few render-blocking assets",
    weight: 14,
    run: (c) => {
      const css = c.$("head link[rel=stylesheet]").length;
      const syncJs = c.$("head script[src]").filter((_, el) => {
        const s = c.$(el);
        return !s.attr("async") && !s.attr("defer") && s.attr("type") !== "module";
      }).length;
      const n = css + syncJs;
      if (n <= 4) return pass(`${n} render-blocking asset${n === 1 ? "" : "s"} in the head.`, `${n} blocking`);
      if (n <= 8) return warn(`${n} render-blocking assets in the head.`, `${n} blocking`, {
        text: "Inline critical CSS, defer the rest, and add async or defer to scripts.",
      });
      return fail(`${n} render-blocking assets in the head.`, `${n} blocking`, {
        text: "Inline critical CSS, defer the rest, and add async or defer to scripts.",
      });
    },
  },
  {
    id: "p-images",
    category: "performance",
    title: "Modern image formats",
    weight: 10,
    run: (c) => {
      const srcs = c.$("img").map((_, el) => c.$(el).attr("src") || "").get().filter(Boolean);
      if (!srcs.length) return skip("No <img> elements on the page.");
      const modern = srcs.filter((s) => /\.(avif|webp)(\?|$)/i.test(s)).length;
      const ratio = modern / srcs.length;
      if (ratio >= 0.5) return pass(`${modern} of ${srcs.length} images use a modern format.`, `${Math.round(ratio * 100)}% modern`);
      return warn(`Only ${modern} of ${srcs.length} images use AVIF or WebP.`, `${Math.round(ratio * 100)}% modern`, {
        text: "Serve AVIF or WebP through a picture element or your image CDN.",
        code: `<picture>\n  <source srcset="/hero.avif" type="image/avif" />\n  <img src="/hero.jpg" alt="" loading="lazy" />\n</picture>`,
      });
    },
  },
  {
    id: "p-lazy",
    category: "performance",
    title: "Images defer loading",
    weight: 8,
    run: (c) => {
      const imgs = c.$("img");
      if (!imgs.length) return skip("No <img> elements on the page.");
      const lazy = imgs.filter((_, el) => (c.$(el).attr("loading") || "").toLowerCase() === "lazy").length;
      if (lazy > 0) return pass(`${lazy} of ${imgs.length} images set loading="lazy".`, `${lazy} lazy`);
      return warn("No image uses loading=\"lazy\", so every image competes with first paint.", "none", {
        text: "Add loading=\"lazy\" to below-the-fold images.",
        code: `<img src="/card.jpg" alt="Card" loading="lazy" decoding="async" />`,
      });
    },
  },
  {
    id: "p-preconnect",
    category: "performance",
    title: "Third-party origins preconnected",
    weight: 8,
    run: (c) => {
      const thirdParty = c
        .$("script[src],link[href]")
        .map((_, el) => c.$(el).attr("src") || c.$(el).attr("href") || "")
        .get()
        .filter((u) => /^https?:\/\//i.test(u))
        .map((u) => {
          try {
            return new URL(u).host;
          } catch {
            return "";
          }
        })
        .filter((host) => host && !c.meta.finalUrl.includes(host));
      const hosts = Array.from(new Set(thirdParty));
      const pre = c.$("link[rel=preconnect],link[rel=dns-prefetch]").length;
      if (!hosts.length) return pass("No third-party origins are loaded.", "0 origins");
      if (pre > 0) return pass(`${hosts.length} third-party origins, ${pre} preconnected.`, `${pre} preconnect`);
      return warn(`${hosts.length} third-party origins are used without preconnect.`, hosts.slice(0, 3).join(", "), {
        text: "Preconnect to the origins you always call.",
        code: `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />`,
      });
    },
  },
  {
    id: "p-font-display",
    category: "performance",
    title: "Fonts do not block text",
    weight: 6,
    run: (c) => {
      const fontLinks = c.$("link[href*=.woff],link[href*=.woff2],link[href*=fonts.]").length;
      const inlineStyle = c.$("style").text();
      const hasSwap = /font-display\s*:\s*(swap|optional|fallback)/i.test(inlineStyle);
      if (!fontLinks && !inlineStyle.includes("@font-face")) return pass("No web fonts are loaded from the document.", "0 fonts");
      if (hasSwap) return pass("Font faces declare font-display.", "font-display set");
      return warn("Web fonts are used without font-display, so text can stay invisible while they load.", "missing", {
        text: "Add font-display: swap to every @font-face.",
        code: `@font-face {\n  font-family: "Inter";\n  src: url("/inter.woff2") format("woff2");\n  font-display: swap;\n}`,
      });
    },
  },

  // ---------------- content ----------------
  {
    id: "c-title",
    category: "content",
    title: "Title tag is useful",
    weight: 14,
    run: (c) => {
      const t = (c.$("head title").first().text() || "").trim();
      if (!t) return fail("The page has no <title>.", "missing");
      if (t.length < 15) return warn(`The title is only ${t.length} characters.`, t);
      if (t.length > 65) return warn(`The title is ${t.length} characters and will be cut in results.`, `${t.length} chars`);
      return pass(`Title is ${t.length} characters.`, t);
    },
  },
  {
    id: "c-description",
    category: "content",
    title: "Meta description present",
    weight: 12,
    run: (c) => {
      const d = (c.$('meta[name="description"]').attr("content") || "").trim();
      if (!d) return warn("No meta description. Search engines will invent one.", "missing", {
        text: "Write a 50 to 160 character description of the page.",
        code: `<meta name="description" content="What this page does, in one sentence." />`,
      });
      if (d.length < 50) return warn(`The description is short at ${d.length} characters.`, `${d.length} chars`);
      if (d.length > 160) return warn(`The description is ${d.length} characters and will be truncated.`, `${d.length} chars`);
      return pass(`Description is ${d.length} characters.`, `${d.length} chars`);
    },
  },
  {
    id: "c-canonical",
    category: "content",
    title: "Canonical URL declared",
    weight: 10,
    run: (c) => {
      const v = c.$('link[rel="canonical"]').attr("href");
      return v
        ? pass("The page declares its canonical URL.", v)
        : warn("No canonical link, so duplicate URLs compete with each other.", "missing", {
            text: "Declare the canonical URL for every page.",
            code: `<link rel="canonical" href="https://example.com/page" />`,
          });
    },
  },
  {
    id: "c-lang",
    category: "content",
    title: "Document language set",
    weight: 8,
    run: (c) => {
      const v = c.$("html").attr("lang");
      return v ? pass("The document declares a language.", v) : warn("No lang attribute on <html>.", "missing", {
        text: "Set the language on the root element.",
        code: `<html lang="en">`,
      });
    },
  },
  {
    id: "c-viewport",
    category: "content",
    title: "Mobile viewport declared",
    weight: 12,
    run: (c) => {
      const v = c.$('meta[name="viewport"]').attr("content") || "";
      if (!v) return fail("No viewport meta tag, so mobile browsers render a zoomed-out desktop layout.", "missing", {
        text: "Add a viewport tag.",
        code: `<meta name="viewport" content="width=device-width, initial-scale=1" />`,
      });
      if (/user-scalable=no|maximum-scale=1(\.0)?/.test(v)) return warn("The viewport blocks pinch zoom.", v);
      return pass("Mobile layout is declared correctly.", v);
    },
  },
  {
    id: "c-indexable",
    category: "content",
    title: "Page is indexable",
    weight: 12,
    run: (c) => {
      const v = (c.$('meta[name="robots"]').attr("content") || "").toLowerCase();
      if (v.includes("noindex")) return warn("The page is marked noindex. That is right for private pages and wrong for public ones.", v);
      return pass("No noindex directive on the page.", v || "index,follow");
    },
  },
  {
    id: "c-robots-txt",
    category: "content",
    title: "robots.txt is served",
    weight: 8,
    run: (c) => {
      const p = c.meta.probes.robots;
      if (!p || !p.status) return warn("robots.txt could not be fetched.", p?.error || "unreachable");
      if (p.status !== 200) return warn(`robots.txt returned ${p.status}.`, String(p.status), {
        text: "Serve a robots.txt that allows public pages and points to the sitemap.",
        code: `User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml`,
      });
      if (/disallow:\s*\/\s*$/im.test(p.text)) return fail("robots.txt disallows the whole site.", "Disallow: /");
      return pass("robots.txt is served and does not block the site.", `${p.bytes} bytes`);
    },
  },
  {
    id: "c-sitemap",
    category: "content",
    title: "Sitemap discoverable",
    weight: 8,
    run: (c) => {
      const p = c.meta.probes.sitemap;
      const robots = c.meta.probes.robots?.text || "";
      if (p && p.status === 200) return pass("sitemap.xml is served at the root.", `${p.bytes} bytes`);
      if (/sitemap:/i.test(robots)) return pass("A sitemap is declared in robots.txt.", "declared");
      return warn("No sitemap found at /sitemap.xml and none declared in robots.txt.", "missing", {
        text: "Generate a sitemap and point robots.txt at it.",
        code: `Sitemap: https://example.com/sitemap.xml`,
      });
    },
  },
  {
    id: "c-social",
    category: "content",
    title: "Social preview tags",
    weight: 10,
    run: (c) => {
      const og = c.$('meta[property="og:title"]').attr("content");
      const img = c.$('meta[property="og:image"]').attr("content");
      if (og && img) return pass("Open Graph title and image are set.", "og:title, og:image");
      return warn(`Missing ${[!og && "og:title", !img && "og:image"].filter(Boolean).join(" and ")}. Links will preview bare.`, "incomplete", {
        text: "Add Open Graph tags so shared links render a card.",
        code: `<meta property="og:title" content="Page title" />\n<meta property="og:image" content="https://example.com/card.png" />`,
      });
    },
  },
  {
    id: "c-favicon",
    category: "content",
    title: "Favicon declared",
    weight: 6,
    run: (c) => {
      const v = c.$('link[rel*="icon"]').attr("href");
      return v ? pass("A favicon is declared.", v) : warn("No favicon link. Tabs show a blank icon.", "missing", {
        text: "Add an icon link.",
        code: `<link rel="icon" href="/favicon.ico" sizes="any" />`,
      });
    },
  },

  // ---------------- resilience ----------------
  {
    id: "e-404",
    category: "resilience",
    title: "Unknown paths return 404",
    weight: 20,
    run: (c) => {
      const p = c.meta.probes.notFound;
      if (!p || !p.status) return warn("The 404 probe could not complete.", p?.error || "unreachable");
      if (p.status === 404 || p.status === 410) return pass(`A missing path returns ${p.status}.`, String(p.status));
      if (p.status >= 200 && p.status < 300)
        return fail("A missing path returns 200. Search engines index the soft-404 and monitors never fire.", String(p.status), {
          text: "Return a real 404 status for unknown routes.",
        });
      return warn(`A missing path returned ${p.status}.`, String(p.status));
    },
  },
  {
    id: "e-404-body",
    category: "resilience",
    title: "404 page is a real page",
    weight: 8,
    run: (c) => {
      const p = c.meta.probes.notFound;
      if (!p || p.status !== 404) return skip("The 404 probe did not return a 404.");
      if (p.bytes > 500) return pass("The 404 page has content, so users can recover.", `${p.bytes} bytes`);
      return warn("The 404 page is nearly empty.", `${p.bytes} bytes`, {
        text: "Give the 404 page a message and a link back to the app.",
      });
    },
  },
  {
    id: "e-security-txt",
    category: "resilience",
    title: "security.txt published",
    weight: 6,
    run: (c) => {
      const p = c.meta.probes.securityTxt;
      if (p && p.status === 200 && /contact:/i.test(p.text)) return pass("A security contact is published.", "/.well-known/security.txt");
      return info("No /.well-known/security.txt. Researchers have no route to report a vulnerability.", "missing");
    },
  },
  {
    id: "e-third-party",
    category: "resilience",
    title: "Third-party scripts are limited",
    weight: 16,
    run: (c) => {
      const hosts = c
        .$("script[src]")
        .map((_, el) => {
          const src = c.$(el).attr("src") || "";
          try {
            return new URL(src, c.meta.finalUrl).host;
          } catch {
            return "";
          }
        })
        .get()
        .filter((host) => host && !c.meta.finalUrl.includes(host));
      const uniq = Array.from(new Set(hosts));
      if (uniq.length <= 3) return pass(`${uniq.length} third-party script origin${uniq.length === 1 ? "" : "s"}.`, uniq.join(", ") || "none");
      if (uniq.length <= 8) return warn(`${uniq.length} third-party script origins. Each one can slow the page or break it.`, uniq.slice(0, 4).join(", "));
      return fail(`${uniq.length} third-party script origins. That is a lot of untrusted code on your origin.`, uniq.slice(0, 5).join(", "), {
        text: "Load analytics and widgets after interaction, or self-host them.",
      });
    },
  },
  {
    id: "e-mixed",
    category: "resilience",
    title: "No mixed content",
    weight: 18,
    run: (c) => {
      if (!c.meta.finalUrl.startsWith("https://")) return skip("The page is not HTTPS, so mixed content does not apply.");
      const bad = c
        .$("img[src],script[src],link[href],iframe[src]")
        .map((_, el) => c.$(el).attr("src") || c.$(el).attr("href") || "")
        .get()
        .filter((u) => u.startsWith("http://"));
      return bad.length
        ? fail(`${bad.length} resource${bad.length === 1 ? " is" : "s are"} loaded over plain HTTP and will be blocked.`, bad[0], {
            text: "Serve every subresource over HTTPS.",
          })
        : pass("Every subresource loads over HTTPS.", "0 insecure");
    },
  },
  {
    id: "e-noopener",
    category: "resilience",
    title: "External links use noopener",
    weight: 8,
    run: (c) => {
      const links = c.$('a[target="_blank"]');
      if (!links.length) return pass("No new-tab links to check.", "0 links");
      const bad = links.filter((_, el) => {
        const rel = (c.$(el).attr("rel") || "").toLowerCase();
        return !rel.includes("noopener") && !rel.includes("noreferrer");
      }).length;
      return bad ? warn(`${bad} new-tab link${bad === 1 ? " lacks" : "s lack"} rel="noopener".`, `${bad} of ${links.length}`, {
        text: "Add rel=\"noopener noreferrer\" to every new-tab link.",
        code: `<a href="https://example.com" target="_blank" rel="noopener noreferrer">Example</a>`,
      }) : pass("New-tab links use rel=noopener.", `${links.length} links`);
    },
  },
  {
    id: "e-sri",
    category: "resilience",
    title: "External scripts use integrity",
    weight: 10,
    run: (c) => {
      const ext = c
        .$("script[src]")
        .filter((_, el) => /^https?:\/\//i.test(c.$(el).attr("src") || "") && !(c.$(el).attr("src") || "").includes(c.meta.finalUrl))
        .get();
      if (!ext.length) return pass("No external scripts are loaded.", "0 external");
      const withSri = ext.filter((el) => c.$(el).attr("integrity")).length;
      return withSri === ext.length
        ? pass("Every external script is pinned with an integrity hash.", `${withSri}/${ext.length}`)
        : warn(`${ext.length - withSri} of ${ext.length} external scripts have no integrity hash.`, `${withSri}/${ext.length}`, {
            text: "Add integrity and crossorigin to pinned CDN scripts.",
            code: `<script src="https://cdn.example.com/lib.js" integrity="sha384-..." crossorigin="anonymous"></script>`,
          });
    },
  },
  {
    id: "e-legacy",
    category: "resilience",
    title: "No legacy security headers",
    weight: 6,
    run: (c) => {
      const legacy = ["x-xss-protection", "expect-ct", "public-key-pins"].filter((name) => c.headers.get(name));
      return legacy.length
        ? info(`Legacy headers present: ${legacy.join(", ")}. They are deprecated and ignored by modern browsers.`, legacy.join(", "))
        : pass("No deprecated security headers are sent.", "clean");
    },
  },
];
