import { Nav } from "@/components/Nav";
import { CHECKS } from "@/lib/checks";
import { CATEGORY_META } from "@/lib/report";

export const metadata = {
  title: "The 50 checks | ShipCheck",
  description: "Every check ShipCheck runs, grouped by category, with the weight each one carries.",
};

export default function ChecksPage() {
  return (
    <>
      <Nav />
      <main className="shell">
        <section className="hero" style={{ paddingBottom: 8 }}>
          <span className="eyebrow">{CHECKS.length} checks · 6 categories</span>
          <h1 className="title" style={{ fontSize: "clamp(30px, 4vw, 44px)" }}>
            What gets checked, and why.
          </h1>
          <p className="sub">
            Every check returns pass, warn, fail or not-scored. A category score is the weighted share of the
            checks that passed, and the overall score is the weighted average of the six categories.
          </p>
        </section>

        {CATEGORY_META.map((cat) => (
          <section className="cat" key={cat.id} style={{ marginTop: 22 }}>
            <div className="cat-head">
              <h3>{cat.label}</h3>
              <span className="mono" style={{ fontSize: 12, color: "var(--dim)" }}>
                {cat.weight}% of score
              </span>
            </div>
            {CHECKS.filter((k) => k.category === cat.id).map((k) => (
              <div className="row" key={k.id}>
                <span className="dot" style={{ background: "var(--line-2)" }} />
                <div>
                  <div className="name">{k.title}</div>
                  <div className="detail">{cat.blurb}</div>
                </div>
                <div className="val mono">weight {k.weight}</div>
              </div>
            ))}
          </section>
        ))}

        <footer className="footer">ShipCheck · built for Rack It Up 2026</footer>
      </main>
    </>
  );
}
