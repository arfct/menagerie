import type { ReactNode } from "react";
import { Link } from "react-router";

// The three pages that stand outside the product: Terms, Privacy, Support.
// Left-aligned prose at a reading measure, one list of the siblings at the end.
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <main className="page mx-auto max-w-3xl">
      <div className="page-header"><h1 className="headline-medium">{title}</h1></div>
      <p className="label-medium muted mt-2">Last updated {updated}</p>
      <div className="prose mt-6 flex max-w-[65ch] flex-col gap-4 body-large">{children}</div>
      <nav className="mt-12 flex flex-wrap gap-4 label-large muted" aria-label="Legal and support">
        <Link to="/terms" className="link">Terms</Link>
        <Link to="/privacy" className="link">Privacy</Link>
        <Link to="/support" className="link">Support</Link>
      </nav>
    </main>
  );
}

export function LegalFooter() {
  return (
    <nav className="mt-16 flex flex-wrap gap-4 label-medium muted" aria-label="Legal and support">
      <Link to="/terms">Terms</Link>
      <Link to="/privacy">Privacy</Link>
      <Link to="/support">Support</Link>
      <a href="https://github.com/arfct/menagerie">Source</a>
    </nav>
  );
}
