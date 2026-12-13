import Link from "next/link";

export function Nav() {
  return (
    <header className="nav">
      <div className="shell nav-in">
        <Link href="/" className="brand">
          <span className="brand-mark">S</span>
          ShipCheck
        </Link>
        <nav className="nav-links">
          <Link href="/checks">Checks</Link>
          <Link href="/compare">Compare</Link>
          <a href="/api/scan?url=https://example.com" target="_blank" rel="noreferrer">
            API
          </a>
        </nav>
      </div>
    </header>
  );
}
