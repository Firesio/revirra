/** The frame of every public page. Plain links only: these pages ship no JavaScript. */

import type { ReactElement, ReactNode } from "react";
import { REPO_URL } from "../../shared/site.ts";

export const WRAP = "mx-auto w-full max-w-6xl px-5 sm:px-8";
export const PRIMARY = "inline-block rounded-lg bg-gold px-5 py-3 font-bold !text-ink no-underline hover:bg-[#fcd34d]";
export const SECONDARY = "inline-block rounded-lg border border-solid !border-[#475569] px-5 py-3 font-bold no-underline hover:!border-teal hover:text-teal";

function Header(): ReactElement {
  return (
    <header className={`${WRAP} flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4`}>
      <a href="/" aria-label="Revirra" className="inline-flex items-center no-underline"><img src="/logo.webp" alt="Revirra" width={111} height={32} className="h-7 w-auto" /></a>
      <nav aria-label="Main" className="flex gap-5 text-sm font-semibold text-soft">
        <a href="/play" className="py-2 no-underline hover:text-teal">Watch live</a>
        <a href="/connect" className="py-2 no-underline hover:text-teal">Connect</a>
        <a href={REPO_URL} className="py-2 no-underline hover:text-teal">GitHub</a>
      </nav>
    </header>
  );
}

const FOOTER_LINKS = [
  ["Source code", REPO_URL],
  ["Documentation", `${REPO_URL}/tree/main/docs`],
  ["Report a problem", `${REPO_URL}/issues`],
  ["Privacy", "/privacy"],
  ["Terms", "/terms"],
] as const;

function Footer(): ReactElement {
  return (
    <footer className="mt-20 border-t border-solid">
      <div className={`${WRAP} flex flex-col gap-3 py-8 text-sm text-muted`}>
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          {FOOTER_LINKS.map(([label, href]) => <li key={label}><a href={href} className="hover:text-teal">{label}</a></li>)}
        </ul>
        <p>Open source under the MIT licence. Icons by <a href="https://lucide.dev">Lucide</a>.</p>
      </div>
    </footer>
  );
}

export function Shell({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <div className="site flex min-h-screen flex-col">
      <Header />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
