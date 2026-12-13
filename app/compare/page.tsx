import Link from "next/link";
import { Nav } from "@/components/Nav";
import { ScoreRing } from "@/components/ScoreRing";
import { scanSite, CATEGORY_META } from "@/lib/report";
import type { ScanReport } from "@/lib/scan";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export const metadata = { title: "Compare two environments | ShipCheck", robots: { index: false, follow: false } };

function Form({ a, b }: { a: string; b: string }) {
  return (
    <form className="scan-form" action="/compare" method="get" style={{ maxWidth: 860 }}>
      <input className="scan-input mono" name="a" defaultValue={a} placeholder="https://staging.app" aria-label="First URL" />
      <input className="scan-input mono" name="b" defaultValue={b} placeholder="https://app.com" aria-label="Second URL" />
      <button className="btn" type="submit">Compare</button>
    </form>
  );
}

function Side({ label, report, error }: { label: string; report: ScanReport | null; error: string }) {
  return (
    <div className="card" style={{ display: "flex", gap: 18, alignItems: "center" }}>
      <ScoreRing score={report?.score ?? 0} grade={report?.grade ?? "–"} size={96} />
      <div style={{ minWidth: 0 }}>
        <div className="mono" style={{ fontSize: 11, letterSpacing: "0.12em", color: "var(--dim)", textTransform: "uppercase" }}>
          {label}
        </div>
        <div className="mono" style={{ fontSize: 13, marginTop: 4, overflowWrap: "anywhere" }}>
          {report ? report.meta.finalUrl : error || "not scanned"}
        </div>
        {report && (
          <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
            <span className="pill pass">{report.counts.pass}</span>
            <span className="pill warn">{report.counts.warn}</span>
            <span className="pill fail">{report.counts.fail}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ a?: string; b?: string }>;
}) {
  const { a = "", b = "" } = await searchParams;

  let ra: ScanReport | null = null;
  let rb: ScanReport | null = null;
  let ea = "";
  let eb = "";

  if (a && b) {
    const [x, y] = await Promise.allSettled([scanSite(a), scanSite(b)]);
    if (x.status === "fulfilled") ra = x.value;
    else ea = x.reason?.message || "scan failed";
    if (y.status === "fulfilled") rb = y.value;
    else eb = y.reason?.message || "scan failed";
  }

  return (
    <>
      <Nav />
      <main className="shell">
        <section className="hero" style={{ paddingBottom: 10 }}>
          <span className="eyebrow">Environment diff</span>
          <h1 className="title" style={{ fontSize: "clamp(28px, 4vw, 42px)" }}>
            What does the edge change?
          </h1>
          <p className="sub">
            Scan two URLs at once and compare them check by check. The usual finding: production sends
            headers that staging never had, and staging still serves a soft 404.
          </p>
        </section>

        <Form a={a} b={b} />

        {ra && rb && (
          <>
            <div className="grid g2" style={{ marginTop: 26 }}>
              <Side label="A" report={ra} error={ea} />
              <Side label="B" report={rb} error={eb} />
            </div>

            <section className="cat" style={{ marginTop: 22 }}>
              <div className="cat-head">
                <h3>Category scores</h3>
              </div>
              <div style={{ padding: "4px 18px 14px" }}>
                <table className="cmp">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>A</th>
                      <th>B</th>
                      <th>Delta</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CATEGORY_META.map((c) => {
                      const sa = ra!.categories.find((x) => x.id === c.id)?.score ?? 0;
                      const sb = rb!.categories.find((x) => x.id === c.id)?.score ?? 0;
                      const d = sb - sa;
                      return (
                        <tr key={c.id}>
                          <td>{c.label}</td>
                          <td className="mono">{sa}</td>
                          <td className="mono">{sb}</td>
                          <td className="mono" style={{ color: d > 0 ? "var(--pass)" : d < 0 ? "var(--fail)" : "var(--dim)" }}>
                            {d > 0 ? `+${d}` : d}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="cat">
              <div className="cat-head">
                <h3>Checks that differ</h3>
                <span className="mono" style={{ fontSize: 12, color: "var(--dim)" }}>
                  A vs B
                </span>
              </div>
              <div style={{ padding: "4px 18px 14px" }}>
                <table className="cmp">
                  <thead>
                    <tr>
                      <th>Check</th>
                      <th>A</th>
                      <th>B</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ra.checks
                      .map((ka) => ({ ka, kb: rb!.checks.find((k) => k.id === ka.id) }))
                      .filter(({ ka, kb }) => kb && ka.status !== kb.status)
                      .map(({ ka, kb }) => (
                        <tr key={ka.id}>
                          <td>{ka.title}</td>
                          <td>
                            <span className={`pill ${ka.status}`}>{ka.status}</span>
                          </td>
                          <td>
                            <span className={`pill ${kb!.status}`}>{kb!.status}</span>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {(!ra || !rb) && (a || b) && (
          <div className="card" style={{ marginTop: 22, borderColor: "rgba(255,93,93,0.35)" }}>
            <h3 style={{ color: "var(--fail)" }}>One side did not scan</h3>
            <p>{ea || eb}</p>
          </div>
        )}

        <p className="hint" style={{ marginTop: 18 }}>
          <Link href="/" style={{ color: "var(--brand-2)" }}>
            ← Back to a single scan
          </Link>
        </p>

        <footer className="footer">ShipCheck · built for Rack It Up 2026</footer>
      </main>
    </>
  );
}
