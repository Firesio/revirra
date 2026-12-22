import type { ReactElement, ReactNode } from "react";
import { Links, Meta, Outlet, Scripts, useMatches, type LinksFunction } from "react-router";
import "./app.css";
import faviconUrl from "./game/assets/favicon.svg?url";

export const links: LinksFunction = () => [{ rel: "icon", type: "image/svg+xml", href: faviconUrl }];

/** A route with `handle.isStatic` ships plain HTML: no JavaScript (dev keeps it, for HMR). */
function useIsStatic(): boolean {
  const isStatic = useMatches().some((match) => isStaticHandle(match.handle));
  return isStatic && !import.meta.env.DEV;
}

function isStaticHandle(handle: unknown): boolean {
  return typeof handle === "object" && handle !== null && "isStatic" in handle && handle.isStatic === true;
}

export function Layout({ children }: { readonly children: ReactNode }): ReactElement {
  const isStatic = useIsStatic();
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
        <meta name="theme-color" content="#07090d" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        {isStatic ? null : <Scripts />}
      </body>
    </html>
  );
}

export default function Root(): ReactElement {
  return <Outlet />;
}
