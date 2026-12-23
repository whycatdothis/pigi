export interface TextMatchRange {
  start: number;
  end: number;
}

/**
 * Maps a lowercased match back to the original text. `toLowerCase()` can
 * change UTF-16 length (İ → i̇), so a length difference needs a code-point map
 * instead of assuming the indexes line up.
 */
export function findTextMatchRange(
  text: string,
  textLower: string,
  queryLower: string,
): TextMatchRange | null {
  if (!queryLower) return null;
  const matchIndex = textLower.indexOf(queryLower);
  if (matchIndex === -1) return null;
  if (textLower.length === text.length) {
    return { start: matchIndex, end: matchIndex + queryLower.length };
  }
  const starts: number[] = [];
  const ends: number[] = [];
  let offset = 0;
  for (const character of text) {
    const lower = character.toLowerCase();
    for (let unit = 0; unit < lower.length; unit++) {
      starts.push(offset);
      ends.push(offset + character.length);
    }
    offset += character.length;
  }
  const start = starts[matchIndex] ?? 0;
  const end = ends[matchIndex + queryLower.length - 1] ?? text.length;
  return { start, end: Math.max(end, start) };
}
