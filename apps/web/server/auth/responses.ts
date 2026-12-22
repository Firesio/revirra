/** Redirect and minimal server-rendered pages for the sign-in and consent flow. */

/** Only same-origin paths, so sign-in can never bounce a Sponsor to another site. */
export function safeReturnPath(raw: string | null): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\") ? raw : "/";
}

export function redirect(location: string, cookies: readonly string[] = []): Response {
  const headers = new Headers({ location, "cache-control": "no-store" });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(null, { status: 302, headers });
}

export function escapeHtml(raw: string): string {
  return raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Tells a person what went wrong and offers the way back; `retryPath` must be a safe path. */
export function problemPage(heading: string, detail: string, retryPath: string, status: number): Response {
  const again = `/auth/login?return_to=${encodeURIComponent(retryPath)}`;
  return htmlPage(heading, `<h1>${escapeHtml(heading)}</h1><p>${escapeHtml(detail)}</p><p><a href="${escapeHtml(again)}">Try again</a> · <a href="/play">Back to the map</a></p>`, status);
}

/** `body` must already be escaped. */
export function htmlPage(title: string, body: string, status = 200): Response {
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>body{font:16px/1.5 system-ui;max-width:32rem;margin:3rem auto;padding:0 1rem}button,input{font:inherit;padding:.5rem 1rem;margin:0 .5rem .5rem 0}code{word-break:break-all}</style>
${body}`;
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      "x-frame-options": "DENY",
    },
  });
}
