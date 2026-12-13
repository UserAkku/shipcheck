import Link from "next/link";
import { Nav } from "@/components/Nav";
import { ScoreRing } from "@/components/ScoreRing";
import { CheckRow } from "@/components/CheckRow";
import { UrlForm } from "@/components/UrlForm";
import { scanSite, CATEGORY_META } from "@/lib/report";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const metadata = { title: "Scan report | ShipCheck", robots: { index: false, follow: false } };

function ErrorBox({ message, url }: { message: string; url: string }) {
  return (
    <div className="card" style={{ borderColor: "rgba(255,93,93,0.35)" }}>
      <h3 style={{ color: "var(--fail)" }}>That scan did not finish</h3>
      <p>{message}</p>
      <p className="mono" style={{ marginTop: 10, fontSize: 12.5, color: "var(--dim)" }}>
        target: {url || "none"}
      </p>
      <p style={{ marginTop: 14 }}>
        <Link href="/" style={{ color: "var(--brand-2)" }}>
          Try another URL →
        </Link>
      </p>
    </div>
  );
}

export default async function ScanPage({
  searchParams,
}: {
  searchParams: Promise<{ url?: string }>;
}) {
  const { url = "" } = await searchParams;

  let report = null;
  let error = "";
  if (!url) {
    error = "No URL was passed to the scanner.";
  } else {
    try {
      report = await scanSite(url);
    } catch (e) {
      error = (e as Error).message;
    }
  }

  return (
    <>
      <Nav />
      <main className="shell">
        <div style={{ paddingTop: 26 }}>
          <UrlForm initial={url} label="Scan again" />
        </div>

        {!report && <div style={{ marginTop: 22 }}><ErrorBox message={error} url={url} /></div>}

        {report && (
          <>
            <section className="report-head">
              <ScoreRing score={report.score} grade={report.grade} />
              <div style={{ minWidth: 280, flex: 1 }}>
                <div className="mono" style={{ fontSize: 12.5, color: "var(--dim)", letterSpacing: "0.04em" }}>
                  {report.meta.finalUrl}
                </div>
                <h1 style={{ fontSize: 30, letterSpacing: "-0.025em", margin: "8px 0 10px", fontWeight: 640 }}>
                  {report.counts.fail === 0
                    ? "Nothing is blocking this deploy."
                    : `${report.counts.fail} check${report.counts.fail === 1 ? "" : "s"} would block this deploy.`}
                </h1>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <span className="pill pass">{report.counts.pass} pass</span>
                  <span className="pill warn">{report.counts.warn} warn</span>
                  <span className="pill fail">{report.counts.fail} fail</span>
                  {report.counts.info + report.counts.skip > 0 && (
                    <span className="pill skip">{report.counts.info + report.counts.skip} not scored</span>
                  )}
                </div>
                <div style={{ marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <a className="btn-ghost mono" href={`/api/scan?url=${encodeURIComponent(report.meta.url)}`} target="_blank" rel="noreferrer">
                    JSON
                  </a>
                  <a
                    className="btn-ghost mono"
                    href={`/compare?a=${encodeURIComponent(report.meta.finalUrl)}&b=https://example.com`}
                  >
                    Compare
                  </a>
                  <span className="btn-ghost mono" style={{ cursor: "default", color: "var(--dim)" }}>
                    {report.meta.ttfbMs} ms TTFB · {Math.round(report.meta.htmlBytes / 1024)} KB html
                  </span>
                </div>
              </div>
            </section>

            <div className="kpi">
              <div>
                <span>HTTP status</span>
                <b className="mono">{report.meta.status}</b>
              </div>
              <div>
                <span>TLS</span>
                <b className="mono" style={{ fontSize: 16 }}>{report.meta.tls.protocol || "n/a"}</b>
              </div>
              <div>
                <span>Cert expires</span>
                <b className="mono" style={{ fontSize: 16 }}>
                  {report.meta.tls.daysLeft !== undefined ? `${report.meta.tls.daysLeft} days` : "n/a"}
                </b>
              </div>
              <div>
                <span>Redirects</span>
                <b className="mono">{report.meta.redirects.length}</b>
              </div>
            </div>

            {(() => {
              const ranked = report.checks
                .filter((k) => k.status === "fail")
                .sort((a, b) => b.weight - a.weight)
                .slice(0, 5);
              if (!ranked.length) return null;
              return (
                <section className="fixlist">
                  <h2>Fix these first</h2>
                  <ol>
                    {ranked.map((k) => (
                      <li key={k.id}>
                        {k.title} <span className="mono">· weight {k.weight}</span>
                        {k.fix ? <span> — {k.fix.text}</span> : null}
                      </li>
                    ))}
                  </ol>
                </section>
              );
            })()}

            {CATEGORY_META.map((cat) => {
              const score = report.categories.find((c) => c.id === cat.id)!;
              const rows = report.checks.filter((k) => k.category === cat.id);
              const color = score.score >= 84 ? "var(--pass)" : score.score >= 64 ? "var(--warn)" : "var(--fail)";
              return (
                <section className="cat" key={cat.id}>
                  <div className="cat-head">
                    <h3>{cat.label}</h3>
                    <span className="mono" style={{ fontSize: 12, color: "var(--dim)" }}>
                      {score.pass}/{score.total} pass
                    </span>
                    <div className="cat-score">
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span className="bar">
                          <i style={{ width: `${score.score}%`, background: color }} />
                        </span>
                        <span className="mono" style={{ color }}>{score.score}</span>
                      </div>
                    </div>
                  </div>
                  {rows.map((k) => (
                    <CheckRow key={k.id} check={k} />
                  ))}
                </section>
              );
            })}

            <p className="hint">
              Scanned {new Date().toISOString().replace("T", " ").slice(0, 19)} UTC · no report is stored ·
              re-run any time to see the delta after a fix.
            </p>
          </>
        )}

        <footer className="footer">
          <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
            <span>ShipCheck · built for Rack It Up 2026</span>
            <a href="https://github.com/UserAkku/shipcheck" target="_blank" rel="noreferrer">
              Source
            </a>
            <Link href="/checks">Checks</Link>
          </div>
        </footer>
      </main>
    </>
  );
}
