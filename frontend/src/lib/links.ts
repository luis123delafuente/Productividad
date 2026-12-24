export interface TextPart {
  text: string;
  /** Solo si es un enlace. */
  href?: string;
}

const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"«»]+/gi;

/** Lo que cierra la frase y no es parte de la dirección. El paréntesis final solo sobra si no se abrió dentro. */
function trimEnd(url: string): string {
  let end = url;
  for (;;) {
    const last = end.at(-1) ?? "";
    const loose = last === ")" && end.split("(").length < end.split(")").length;
    if (!loose && !/[.,;:!?'\]}…*]/.test(last)) return end;
    end = end.slice(0, -1);
  }
}

/** Parte un texto en trozos normales y enlaces. Solo http y https. */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let from = 0;
  for (const match of text.matchAll(LINK)) {
    const url = trimEnd(match[0]);
    if (/^(https?:\/\/|www)$/i.test(url)) continue;
    if (match.index > from) parts.push({ text: text.slice(from, match.index) });
    parts.push({ text: url, href: /^www\./i.test(url) ? `https://${url}` : url });
    from = match.index + url.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}
