import { tieMarks } from "@/lib/i18n";
import { inLang } from "@/components/util/inLang";
import { useOptionalLang } from "@/providers/LangProvider";
import { parseDescription, type Span } from "./description";

function Spans({ spans }: { spans: Span[] }) {
  const { lang } = useOptionalLang();
  const words = spans.map((span) => (span.type === "link" ? "" : span.text)).join("");
  const content = spans.map((span, i) =>
    span.type === "link" ? (
      <a key={i} href={span.href} target="_blank" rel="nofollow noopener" dir="ltr">
        {span.href}
      </a>
    ) : (
      tieMarks(span.text)
    ),
  );
  return <>{inLang(words, lang, content)}</>;
}

export function RichText({ text }: { text: string }) {
  return (
    <div data-dlprose>
      {parseDescription(text).map((block, i) => {
        if (block.type === "list") {
          return (
            <ul key={i}>
              {block.items.map((item, j) => (
                <li key={j} data-own>
                  <Spans spans={item} />
                </li>
              ))}
            </ul>
          );
        }
        const Tag = block.type === "heading" ? "h3" : "p";
        return (
          <Tag key={i} data-own>
            <Spans spans={block.spans} />
          </Tag>
        );
      })}
    </div>
  );
}
