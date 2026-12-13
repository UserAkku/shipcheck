# ShipCheck

**A pre-deploy gate for any website.** Point it at a URL and it runs 49 checks across six categories, returns a score out of 100, and tells you exactly which header, config line or tag fixes each failure.

Live: https://shipcheck-delta.vercel.app

Built for **Rack It Up 2026** (Karma Enterprises × Rack'Em) under the **Developer Tools & Infra** theme, entirely inside the 48-hour window.

---

## The problem

Most launches break on things nobody looks at until a user finds them: a missing `Strict-Transport-Security` header, a certificate that expires in nine days, a router that answers `200` for every unknown path, a `Content-Security-Policy` that was never set. Lighthouse scores the page a user sees. Uptime monitors tell you whether the box answers. Nothing in between checks whether the deploy is *safe to ship*.

ShipCheck is that check. It is the boring half of a launch review, run in one request, with the fix attached.

## Who it is for

- A developer shipping a side project on Vercel, Netlify or a VPS who does not have a security reviewer.
- A small team that wants a deploy gate in CI instead of a checklist in a wiki.
- A hosting provider or agency doing a pre-handover check on a client site.

## What it checks

Six categories, weighted into one score.

| Category | Weight | Examples |
| --- | --- | --- |
| Reachability | 15% | HTTPS, root status, HTTP→HTTPS redirect, redirect chain length, DNS A/AAAA, TTFB |
| Transport & TLS | 12% | negotiated TLS version, certificate validity and days left, HSTS and its max-age |
| Security headers | 20% | CSP (and `unsafe-inline`), clickjacking, `nosniff`, referrer and permissions policy, version disclosure, cookie flags |
| Performance | 18% | compression, `Cache-Control`, validators, HTML size, render-blocking assets, image formats, lazy loading, preconnect, font-display |
| Crawlability & metadata | 20% | title, description, canonical, `lang`, viewport, `noindex`, robots.txt, sitemap, Open Graph, favicon |
| Resilience & hygiene | 15% | real 404 status, 404 page body, security.txt, third-party script origins, mixed content, `noopener`, SRI, deprecated headers |

Every check returns `pass`, `warn`, `fail` or `not scored`. A category score is the weighted share of its checks that passed; the overall score is the weighted average of the six.

## Three surfaces

1. **Report page** — `/scan?url=…`. Score ring, category bars, every check with the observed value, and an expandable fix with a copy-paste snippet (Next.js `headers()`, nginx `add_header`, HTML tags).
2. **JSON API** — `GET /api/scan?url=…&min=80`. Returns the score, per-category scores, blockers with fixes, and a `gate` field. It answers **412** when the score is under your threshold, so it can fail a CI job directly.
3. **Environment diff** — `/compare?a=…&b=…`. Scans staging and production in parallel and shows which checks differ. There is also an SVG badge at `/badge?url=…`.

## How it works

```
browser ──▶ /scan (RSC) ──▶ scanSite(url)
                              │
                              ├─ fetch with redirect: manual, 5 hops max, 9s budget
                              ├─ node:tls handshake  → protocol, issuer, expiry
                              ├─ node:dns            → A / AAAA
                              └─ parallel probes     → robots.txt, sitemap.xml,
                                                       random-path 404, security.txt,
                                                       http:// redirect
                              ▼
                        cheerio parse ──▶ 50 check functions ──▶ weighted scoring
```

- No database, no accounts, no stored reports. The report is derived from a live scan every time, so it can never go stale.
- Scans run in the Node runtime because the TLS and DNS checks need raw sockets.
- Private, loopback and `.internal` hosts are rejected before any request, so the scanner cannot be pointed at a metadata service.
- Every network call has a hard timeout, so a slow target degrades the report instead of hanging the request.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm run build && npm start
```

Node 20+. No environment variables, no API keys, no external services.

```bash
# gate a deploy
curl -fsS "https://shipcheck-delta.vercel.app/api/scan?url=https://your-preview.app&min=80" > /dev/null \
  || echo "deploy blocked: score under 80"
```

## Stack

Next.js 16 (App Router, React Server Components) · TypeScript · Tailwind v4 + hand-written CSS design system · cheerio · `node:tls` · `node:dns` · deployed on Vercel.

## Limitations, stated plainly

- It scores the **response**, not the rendered page. Client-side runtime errors, layout shifts and Core Web Vitals are out of scope; Lighthouse already does those well.
- TTFB is measured from one region (the serverless function's), not from India specifically.
- The 404 probe uses a random path; a router that special-cases unknown paths could still fool it.
- No authentication: anyone can scan a public URL. That is the point, but it also means the endpoint is rate-limited by Vercel's platform defaults rather than by us.
