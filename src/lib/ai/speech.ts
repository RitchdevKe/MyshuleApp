/**
 * Strips Markdown syntax and formats school numbers/currency cleanly for TTS playback.
 */
export function formatTextForSpeech(rawText: string, maxChars = 1500): string {
  if (!rawText) return "";

  let clean = rawText
    // Remove code blocks and inline code backticks
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    // Convert markdown links [label](url) -> label
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    // Remove headings, bold, italics, strikethrough
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    // Remove table dividers / pipes
    .replace(/\|/g, ", ")
    .replace(/^[\s:-]+$/gm, "")
    // Convert bullet markers at line starts into natural pauses
    .replace(/^\s*[-*•+]\s+/gm, ". ")
    .replace(/^\s*\d+\.\s+/gm, ". ")
    // Expand Kenyan Shillings abbreviations for cleaner pronunciation
    .replace(/\bKES\s*([\d,]+(?:\.\d+)?)/gi, "$1 Kenya shillings")
    .replace(/\bKSh\.?\s*([\d,]+(?:\.\d+)?)/gi, "$1 Kenya shillings")
    // Collapse excess whitespace and repeated punctuation
    .replace(/\r?\n+/g, ". ")
    .replace(/\.\s*\./g, ".")
    .replace(/\s{2,}/g, " ")
    .replace(/^\.\s*/, "")
    .trim();

  if (clean.length > maxChars) {
    const truncated = clean.slice(0, maxChars);
    const lastPeriod = truncated.lastIndexOf(".");
    clean = lastPeriod > maxChars * 0.6 ? truncated.slice(0, lastPeriod + 1) : `${truncated}...`;
  }

  return clean;
}
