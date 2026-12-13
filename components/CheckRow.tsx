import type { CheckResult } from "@/lib/scan";

const LABEL: Record<string, string> = { pass: "pass", warn: "warn", fail: "fail", info: "note", skip: "skip" };
const COLOR: Record<string, string> = {
  pass: "var(--pass)",
  warn: "var(--warn)",
  fail: "var(--fail)",
  info: "var(--info)",
  skip: "var(--dim)",
};

export function CheckRow({ check }: { check: CheckResult }) {
  return (
    <div className="row">
      <span className="dot" style={{ background: COLOR[check.status] }} />
      <div>
        <div className="name">
          {check.title}{" "}
          <span className={`pill ${check.status === "info" ? "info" : check.status === "skip" ? "skip" : check.status}`}>
            {LABEL[check.status]}
          </span>
        </div>
        <div className="detail">{check.detail}</div>
        {check.fix && (
          <details className="fix">
            <summary>How to fix</summary>
            <div className="detail" style={{ color: "var(--text)" }}>{check.fix.text}</div>
            {check.fix.code && <pre>{check.fix.code}</pre>}
          </details>
        )}
      </div>
      <div className="val mono">{check.value || ""}</div>
    </div>
  );
}
