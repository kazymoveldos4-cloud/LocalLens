import { Fragment } from "react";
// Small Markdown subset. React escapes all text; no raw HTML, links, images or URL execution.
export function SafeMarkdown({ text }: { text: string }) {
  return (
    <div className="guide-markdown">
      {text.split("\n").map((line, i) => (
        <p key={i}>
          {line
            .replace(/^#{1,6}\s+/, "")
            .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
            .map((part, j) =>
              part.startsWith("**") ? (
                <strong key={j}>{part.slice(2, -2)}</strong>
              ) : part.startsWith("`") ? (
                <code key={j}>{part.slice(1, -1)}</code>
              ) : (
                <Fragment key={j}>{part}</Fragment>
              ),
            )}
        </p>
      ))}
    </div>
  );
}
