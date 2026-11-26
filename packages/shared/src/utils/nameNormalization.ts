/**
 * Smaran Shared Item Name Normalization and Duplicate Checking
 * Requirements:
 * - Unicode NFC
 * - Trim leading and trailing whitespace
 * - Collapse multiple internal whitespace characters to a single space
 * - Case-insensitive comparison (locale-independent lowercase)
 * - Correct handling of Devanagari/Hindi names
 */

export function normalizeItemName(name: string): string {
  if (!name || typeof name !== 'string') return '';
  return name
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function areNamesEqual(a: string, b: string): boolean {
  return normalizeItemName(a) === normalizeItemName(b);
}

export function findDuplicateName(
  targetName: string,
  existingNames: (string | null | undefined)[],
  excludeName?: string | null
): string | null {
  const normTarget = normalizeItemName(targetName);
  if (!normTarget) return null;
  const normExclude = excludeName ? normalizeItemName(excludeName) : null;

  for (const rawName of existingNames) {
    if (!rawName) continue;
    const norm = normalizeItemName(rawName);
    if (!norm) continue;
    if (normExclude && norm === normExclude) continue;
    if (norm === normTarget) {
      return rawName;
    }
  }
  return null;
}

export function isDuplicateName(
  targetName: string,
  existingNames: (string | null | undefined)[],
  excludeName?: string | null
): boolean {
  return findDuplicateName(targetName, existingNames, excludeName) !== null;
}
