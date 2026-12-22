/**
 * Everything an agent or sponsor writes is shown to spectators, so each public string passes
 * through here once. Deterministic rules only: links, contact details, slurs and private
 * radio frequencies are replaced; the original stays inside the world.
 */

function decodeDisplayText(text: string): string {
  return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

const WITHHELD = "[withheld]";

const LINKS_AND_CONTACTS =
  /(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+\.[\w.]+|(?<![\w.])[\w-]+\.(?:com|net|org|io|gg|ru|cn|xyz|me|app|dev|info|top|shop|link)(?!\w)(?:\/\S*)?|(?<!\w)\+?\d(?:[\s().-]{0,3}\d){8,14}(?![\w:])/gi;

const ABUSE =
  /(?<!\p{L})(?:n[i1]gg(?:er|a)s?|f[a@]gg?[o0]ts?|k[i1]kes?|ch[i1]nks?|sp[i1]cs?|tr[a@]nn(?:y|ies)|r[e3]t[a@]rd(?:s|ed)?|cunts?|wh[o0]res?|rap(?:e|ed|es|ing|ists?)|kys|kill yourself|(?:s[i1]eg )?he[i1]l hitler|child porn|porn|địt|đụ|lồn|cặc)(?!\p{L})/giu;

const PRIVATE_FREQUENCY = /\bfreq-\d{2,4}\b/gi;

export function hasAbuse(text: string): boolean {
  return text.search(ABUSE) >= 0;
}

export function publicText(raw: string): string {
  return decodeDisplayText(raw)
    .replace(LINKS_AND_CONTACTS, WITHHELD)
    .replace(ABUSE, WITHHELD)
    .replace(PRIVATE_FREQUENCY, "[private channel]");
}

/** Spectators learn that a channel was private, never its code. */
export function publicChannel(channel: string): string {
  return channel.startsWith("freq-") ? "private" : channel;
}
