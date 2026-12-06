/**
 * Safely convert raw README Markdown / HTML into a readable plain-text excerpt
 * without injecting repository HTML into the DOM.
 */
export function formatReadmeExcerpt(
  rawReadme: string,
  maxLength = 750
): string {
  if (!rawReadme || !rawReadme.trim()) {
    return "";
  }

  let text = rawReadme.replace(/\r\n/g, "\n");

  // Remove HTML comments
  text = text.replace(/<!--[\s\S]*?-->/g, " ");

  // Remove linked badges [![alt](img)](href) and standalone markdown images ![alt](url)
  text = text.replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, " ");
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, " ");

  // Collect reference-style link labels before stripping definitions (`[WSGI]: https://...`)
  const refLabels = new Set<string>();
  text = text.replace(/^\s*\[([^\]]+)\]:\s+\S+.*$/gm, (_m, label: string) => {
    refLabels.add(label.trim().toLowerCase());
    return "";
  });

  // Remove raw HTML tags (keeping inner text for block/inline wrappers, removing pure tag lines)
  text = text.replace(/<\/?(?:div|p|span|img|picture|source|a|br|hr|table|thead|tbody|tr|th|td|h[1-6]|ul|ol|li|strong|em|b|i|code|pre|center|align|details|summary|blockquote)[^>]*>/gi, " ");
  // Strip any remaining angle-bracket HTML tags safely
  text = text.replace(/<[^>]+>/g, " ");

  // Decode basic HTML entities
  text = text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");

  // Convert Markdown links [text](url) -> text, full ref links [text][ref] -> text,
  // and shortcut ref links [text] -> text when defined in the document
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  text = text.replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1");
  if (refLabels.size > 0) {
    text = text.replace(/\[([^\]]+)\]/g, (full, label: string) =>
      refLabels.has(label.trim().toLowerCase()) ? label : full
    );
  }

  // Strip fenced code block markers while keeping concise code lines readable
  text = text.replace(/^```[^\n]*$/gm, "");
  text = text.replace(/^~~~[^\n]*$/gm, "");

  // Clean line-by-line Markdown formatting
  const cleanedLines = text
    .split("\n")
    .map((line) => {
      let l = line.trim();
      // Drop horizontal rules or pure divider lines
      if (/^[-*_]{3,}$/.test(l) || /^[=\-]{3,}$/.test(l)) return "";
      // Strip heading hashes
      l = l.replace(/^#{1,6}\s+/, "");
      // Strip blockquote markers
      l = l.replace(/^>\s*/, "");
      // Normalize bullet lists to clean bullets
      l = l.replace(/^[-*+]\s+/, "• ");
      // Strip bold/italic/inline code markers
      l = l.replace(/\*\*([^*]+)\*\*/g, "$1");
      l = l.replace(/__([^_]+)__/g, "$1");
      l = l.replace(/`([^`]+)`/g, "$1");
      // Collapse internal multiple spaces
      l = l.replace(/\s{2,}/g, " ").trim();
      return l;
    });

  // Collapse multiple consecutive blank lines to at most one blank line
  const paragraphs: string[] = [];
  let lastWasBlank = true;
  for (const line of cleanedLines) {
    if (!line) {
      if (!lastWasBlank) {
        paragraphs.push("");
        lastWasBlank = true;
      }
    } else {
      paragraphs.push(line);
      lastWasBlank = false;
    }
  }

  const joined = paragraphs.join("\n").trim();
  if (!joined) return "";
  if (joined.length <= maxLength) return joined;

  // Truncate neatly at whitespace
  const slice = joined.slice(0, maxLength);
  const lastBreak = Math.max(slice.lastIndexOf("\n"), slice.lastIndexOf(" "));
  const cut = lastBreak > maxLength * 0.6 ? slice.slice(0, lastBreak) : slice;
  return `${cut.trimEnd()}…`;
}
