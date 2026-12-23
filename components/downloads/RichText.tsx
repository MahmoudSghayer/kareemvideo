import { parseDescription, type Span } from "./description";

function Spans({ spans }: { spans: Span[] }) {
  return (
    <>
      {spans.map((span, i) =>
        span.type === "link" ? (
          <a key={i} href={span.href} target="_blank" rel="nofollow noopener" dir="ltr">
            {span.href}
          </a>
        ) : (
          span.text
        ),
      )}
    </>
  );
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
