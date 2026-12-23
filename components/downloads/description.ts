// The owner's description is plain text. This reads the little structure it supports into data,
// so it is only ever rendered as React text nodes, never as HTML.

export type Span = { type: "text"; text: string } | { type: "link"; href: string };
export type Block =
  | { type: "paragraph"; spans: Span[] }
  | { type: "heading"; spans: Span[] }
  | { type: "list"; items: Span[][] };

const URL_PATTERN = /https:\/\/[^\s<>"'`]+/g;
const TRAILING = ".,;:!?…»،؛؟";
const CLOSERS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

const occurrences = (text: string, char: string) => text.split(char).length - 1;

/** Sentence punctuation after an address is not part of it. Linear on purpose. */
function trimAddress(raw: string): string {
  const spare: Record<string, number> = {};
  for (const [close, open] of Object.entries(CLOSERS)) {
    spare[close] = occurrences(raw, close) - occurrences(raw, open);
  }
  let end = raw.length;
  while (end > 0) {
    const last = raw[end - 1];
    if (TRAILING.includes(last)) end--;
    else if (spare[last] > 0) {
      spare[last]--;
      end--;
    } else break;
  }
  return raw.slice(0, end);
}

function isWebAddress(href: string): boolean {
  try {
    const url = new URL(href);
    return url.protocol === "https:" && url.hostname.length > 0;
  } catch {
    return false;
  }
}

export function linkify(text: string): Span[] {
  const spans: Span[] = [];
  let from = 0;
  for (const match of Array.from(text.matchAll(URL_PATTERN))) {
    const href = trimAddress(match[0]);
    if (!isWebAddress(href)) continue;
    if (match.index > from) spans.push({ type: "text", text: text.slice(from, match.index) });
    spans.push({ type: "link", href });
    from = match.index + href.length;
  }
  if (from < text.length) spans.push({ type: "text", text: text.slice(from) });
  return spans;
}

export function parseDescription(source: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: Span[][] = [];
  const flush = () => {
    if (paragraph.length) {
      blocks.push({ type: "paragraph", spans: linkify(paragraph.join(" ")) });
      paragraph = [];
    }
    if (list.length) {
      blocks.push({ type: "list", items: list });
      list = [];
    }
  };

  for (const raw of source.split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (!line) flush();
    else if (line.startsWith("## ")) {
      flush();
      blocks.push({ type: "heading", spans: linkify(line.slice(3).trim()) });
    } else if (line.startsWith("- ")) {
      if (paragraph.length) flush();
      list.push(linkify(line.slice(2).trim()));
    } else {
      if (list.length) flush();
      paragraph.push(line);
    }
  }
  flush();
  return blocks;
}
