/**
 * Normalizes legacy DB note labels created before "Spark" copy was renamed to "Note".
 */
export function normalizeNoteLabel(label: string | null | undefined): string | null {
  if (!label) return null;
  return label
    .replace(/^(?:Spark|Note) Slip\b/i, "DropCode")
    .replace(/^Spark\s*#/i, "Note #")
    .replace(/^Matched Spark$/i, "Matched Note")
    .replace(/^Pending Spark$/i, "Pending Note")
    .replace(/^DropNote Spark$/i, "DropNote Note");
}
