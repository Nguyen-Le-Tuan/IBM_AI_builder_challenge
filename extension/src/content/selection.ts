export const MAX_SELECTION_CHARS = 5000;

export function textFromRange(
  range: Pick<Range, "collapsed" | "toString"> | null
): string | null {
  if (range === null) return null;
  if (range.collapsed) return null;
  const text = range.toString();
  if (text.length > MAX_SELECTION_CHARS) return null;
  if (!/\S/.test(text)) return null;
  return text;
}
