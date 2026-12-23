/** The frame of every public page. Plain links only: these pages ship no JavaScript. */

import type { ReactElement, ReactNode } from "react";
import { REPO_URL } from "../../shared/site.ts";

export const WRAP = "mx-auto w-full max-w-7xl px-5 sm:px-8";
export const HEADING = "font-display text-4xl font-bold sm:text-5xl";
export const PRIMARY = "cut cut-gold inline-block bg-gold px-5 py-3 font-display font-bold sm:px-7 sm:py-3.5 sm:text-lg !text-ink no-underline hover:bg-[#fde68a]";
export const SECONDARY = "cut inline-block bg-[#1c2636] px-5 py-3 font-display font-bold sm:px-7 sm:py-3.5 sm:text-lg no-underline hover:bg-[#2b3a52]";

const NAV_LINK = "py-2 no-underline hover:text-gold";

function Header({ isOver }: { readonly isOver: boolean }): ReactElement {
  return (
    <header className={`flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-4 sm:px-8 ${isOver ? "absolute inset-x-0 top-0 z-10" : ""}`}>
      <a href="/" aria-label="Revirra" className="inline-flex items-center no-underline"><img src="/logo.webp" alt="Revirra" width={139} height={40} className="h-8 w-auto sm:h-10" /></a>
      <nav aria-label="Main" className="flex gap-5 font-display text-sm font-bold text-fg sm:gap-8 sm:text-base">
        <a href="/play" className={NAV_LINK}>Watch live</a>
        <a href="/connect" className={NAV_LINK}>Connect</a>
        <a href={REPO_URL} className={`${NAV_LINK} max-sm:hidden`}>GitHub</a>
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

function Footer({ isOver }: { readonly isOver: boolean }): ReactElement {
  return (
    <footer className={`border-t border-solid ${isOver ? "" : "mt-20"}`}>
      <div className={`${WRAP} flex flex-wrap items-center gap-x-10 gap-y-5 py-8 text-sm text-muted`}>
        <img src="/logo-mark.webp" alt="" width={48} height={48} loading="lazy" />
        <div className="flex min-w-0 flex-col gap-3">
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {FOOTER_LINKS.map(([label, href]) => <li key={label}><a href={href} className="hover:text-gold">{label}</a></li>)}
          </ul>
          <p>Open source under the MIT licence. Icons by <a href="https://lucide.dev">Lucide</a>.</p>
        </div>
      </div>
    </footer>
  );
}

/** `hasTitleScreen`: the page opens with a full picture, and the header lies on top of it. */
export function Shell({ children, hasTitleScreen = false }: { readonly children: ReactNode; readonly hasTitleScreen?: boolean }): ReactElement {
  return (
    <div className="site relative flex min-h-screen flex-col">
      <Header isOver={hasTitleScreen} />
      <main className="flex-1">{children}</main>
      <Footer isOver={hasTitleScreen} />
    </div>
  );
}
