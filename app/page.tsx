import Link from "next/link";
import { Nav } from "@/components/Nav";
import { UrlForm } from "@/components/UrlForm";
import { CATEGORY_META } from "@/lib/report";
import { CHECKS } from "@/lib/checks";

export default function Home() {
  return (
    <>
      <Nav />
      <main className="shell">
        <section className="hero">
          <span className="eyebrow">Pre-deploy gate · {CHECKS.length} checks</span>
          <h1 className="title">
            Catch it before your users <em>do</em>.
          </h1>
          <p className="sub">
            ShipCheck scans a live URL and returns a pass or fail on the things that break a launch:
            TLS and certificates, security headers, caching and compression, crawlability, 404s and
            third-party blast radius. Every failure comes with the header, config or tag that fixes it.
          </p>
          <UrlForm label="Run the scan" />
          <p className="hint">
            Try <code>https://vercel.com</code>, <code>https://github.com</code> or your own staging URL.
            No signup, no stored reports, no cookies.
          </p>
        </section>

        <section className="grid g3" style={{ marginTop: 46 }}>
          {CATEGORY_META.map((c) => (
            <div className="card" key={c.id}>
              <h3>
                {c.label}{" "}
                <span className="mono" style={{ color: "var(--dim)", fontWeight: 400, fontSize: 12 }}>
                  {c.weight}%
                </span>
              </h3>
              <p>{c.blurb}</p>
              <p className="mono" style={{ marginTop: 12, fontSize: 12, color: "var(--dim)" }}>
                {CHECKS.filter((k) => k.category === c.id).length} checks
              </p>
            </div>
          ))}
        </section>

        <section style={{ marginTop: 56 }}>
          <h2 style={{ fontSize: 24, letterSpacing: "-0.02em", margin: "0 0 8px" }}>
            Three ways to use it
          </h2>
          <p className="sub" style={{ marginBottom: 22 }}>
            The report page is for a person. The API and badge are for the pipeline that ships the code.
          </p>
          <div className="grid g3">
            <div className="card">
              <h3>Scan a URL</h3>
              <p>One pass, six categories, a score out of 100 and a ranked list of what to fix first.</p>
              <p className="mono" style={{ marginTop: 12, fontSize: 12.5, color: "var(--brand-2)" }}>/scan?url=…</p>
            </div>
            <div className="card">
              <h3>Gate a deploy</h3>
              <p>
                GET /api/scan?url=… returns JSON and a non-zero exit when the score
                drops below your threshold. Drop it in CI.
              </p>
              <p className="mono" style={{ marginTop: 12, fontSize: 12.5, color: "var(--brand-2)" }}>
                /api/scan?url=https://preview.app&amp;min=80
              </p>
            </div>
            <div className="card">
              <h3>Compare environments</h3>
              <p>Scan staging and production side by side to see exactly what the edge adds or strips.</p>
              <p className="mono" style={{ marginTop: 12, fontSize: 12.5, color: "var(--brand-2)" }}>
                /compare?a=…&amp;b=…
              </p>
            </div>
          </div>
        </section>

        <section style={{ marginTop: 56 }}>
          <h2 style={{ fontSize: 24, letterSpacing: "-0.02em", margin: "0 0 8px" }}>Why a deploy gate</h2>
          <p className="sub">
            Lighthouse tells you about the page a user sees. It does not tell you that HSTS is missing,
            that unknown paths return 200, or that your certificate expires in nine days. Those are the
            failures that surface at 2am, after the deploy, in production. ShipCheck runs the boring checks
            every time, and only fails the ones you can act on.
          </p>
          <p className="sub" style={{ marginTop: 14 }}>
            <Link href="/checks" style={{ color: "var(--brand-2)" }}>
              See all {CHECKS.length} checks →
            </Link>
          </p>
        </section>

        <footer className="footer">
          <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
            <span>ShipCheck · built for Rack It Up 2026</span>
            <a href="https://github.com/UserAkku/shipcheck" target="_blank" rel="noreferrer">
              Source
            </a>
            <Link href="/checks">Checks</Link>
            <Link href="/compare">Compare</Link>
          </div>
        </footer>
      </main>
    </>
  );
}
