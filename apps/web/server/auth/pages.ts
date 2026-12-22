/** Redirects and the few server-rendered pages of the sign-in and consent flow. */

import { html } from "hono/html";
import type { HtmlEscapedString } from "hono/utils/html";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { GatewayContext } from "../context.ts";

type Markup = HtmlEscapedString | Promise<HtmlEscapedString>;

const PAGE_HEADERS = {
  "cache-control": "no-store",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  "x-frame-options": "DENY",
};

const STYLE = "body{font:16px/1.5 system-ui;max-width:32rem;margin:3rem auto;padding:0 1rem}button,input{font:inherit;padding:.5rem 1rem;margin:0 .5rem .5rem 0}code{word-break:break-all}";

/**
 * Only same-origin paths, so sign-in can never bounce a Sponsor to another site. Browsers drop
 * tabs and line breaks from a URL, which would turn `/<tab>/evil` into `//evil`.
 */
export function safeReturnPath(raw: string | null | undefined): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\") && !/\p{Cc}/u.test(raw) ? raw : "/";
}

export function redirect(c: GatewayContext, location: string): Response {
  c.header("cache-control", "no-store");
  return c.redirect(location, 302);
}

/** `body` is built with `html`, which escapes whatever is put into it. */
export async function htmlPage(c: GatewayContext, title: string, body: Markup, status: ContentfulStatusCode = 200): Promise<Response> {
  const page = html`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>${STYLE}</style>
${await body}`;
  return c.html(await page, status, PAGE_HEADERS);
}

/** Tells a person what went wrong and offers the way back; `retryPath` must be a safe path. */
export function problemPage(c: GatewayContext, heading: string, detail: string, retryPath: string, status: ContentfulStatusCode): Promise<Response> {
  const again = `/auth/login?return_to=${encodeURIComponent(retryPath)}`;
  return htmlPage(c, heading, html`<h1>${heading}</h1><p>${detail}</p><p><a href="${again}">Try again</a> · <a href="/play">Back to the map</a></p>`, status);
}
