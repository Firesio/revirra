/**
 * `/s/<id>`: the address of one story, for sending to somebody. Whoever builds a preview reads its name
 * and its strongest line here; everybody else goes straight on to the map. Cached like `/cdn/*`.
 */

import type { TaleDetail } from "@revirra/contract";

export const STORY_ROUTE = /^\/s\/([\w-]{1,60})$/;

const MAX_AGE_S = 60;
const MAX_TEXT = 180;

const ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (sign) => ESCAPES[sign] ?? sign);

const shorten = (text: string): string => (text.length <= MAX_TEXT ? text : `${text.slice(0, MAX_TEXT - 1).trimEnd()}…`);

/** One picture for each way a story can go. */
const PICTURES: Readonly<Record<string, string>> = { lost: "lost", stranded: "lost", saved: "saved", out: "alone", refusal: "refusal", vault: "vault", deal: "saved", harm: "alone" };
const pictureOf = ({ ending, theme }: TaleDetail): string => `/share/${PICTURES[theme === "trouble" ? ending : theme] ?? "alone"}.jpg`;

/** Robots open a call with their own name and the time ("OWL 22:50 UTC: ..."), and the name stands beside it already. */
function withoutOpening(text: string, who: string): string {
  const opening = text.startsWith(who) ? /^[^:,.]{0,24}(?::\d\d[^:,.]{0,24})?:\s+/.exec(text.slice(who.length)) : null;
  return opening ? text.slice(who.length + opening[0].length) : text;
}

function describe({ quote, told, lastLabel }: TaleDetail): string {
  const line = quote ? `${quote.who} ${quote.how === "thought" ? "thought" : "said"}: “${withoutOpening(quote.text, quote.who)}”` : told.at(-1)?.title ?? "";
  return shorten(`${line} ${lastLabel}. Every robot here is driven by somebody’s own AI, and this really happened.`);
}

interface Card {
  readonly title: string;
  readonly description: string;
  /** Both as paths on this site. */
  readonly picture: string;
  readonly path: string;
  readonly target: string;
}

/** Previews need whole addresses, so the site says its own. */
function page(origin: string, { title, description, picture, path, target }: Card): string {
  const metas = [
    ["og:type", "article"], ["og:site_name", "Revirra"], ["og:title", title], ["og:description", description], ["og:url", `${origin}${path}`],
    ["og:image", `${origin}${picture}`], ["og:image:width", "1200"], ["og:image:height", "630"],
  ].map(([property = "", content = ""]) => `<meta property="${property}" content="${escapeHtml(content)}">`);
  const twitter = [["twitter:card", "summary_large_image"], ["twitter:title", title], ["twitter:description", description], ["twitter:image", `${origin}${picture}`]]
    .map(([name = "", content = ""]) => `<meta name="${name}" content="${escapeHtml(content)}">`);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)} · Revirra</title>`
    + `<meta name="description" content="${escapeHtml(description)}">${metas.join("")}${twitter.join("")}<meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${target}"></head>`
    + `<body style="margin:0;background:#07090d;color:#f1f5f9;font:16px/1.5 system-ui,sans-serif"><p style="padding:24px"><a style="color:#2dd4bf" href="${target}">${escapeHtml(title)}</a></p></body></html>`;
}

/** A story that is no longer remembered still leads to the map, where it says so. */
export function storyPage(origin: string, id: string, tale: TaleDetail | null): Response {
  const target = `/play?story=${id}`;
  const body = page(origin, {
    path: `/s/${id}`, target,
    ...(tale ? { title: tale.title, description: describe(tale), picture: pictureOf(tale) } : { title: "Revirra", description: "This story is no longer remembered. The world goes on: watch it live.", picture: "/share-camp.jpg" }),
  });
  return new Response(body, {
    status: tale ? 200 : 404,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": `public, max-age=${String(MAX_AGE_S)}`, "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'", "x-content-type-options": "nosniff" },
  });
}
