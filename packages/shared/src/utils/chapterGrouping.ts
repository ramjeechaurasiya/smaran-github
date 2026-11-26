export interface ChapterClassInfo {
  id: string;
  name?: string | null;
  displayLabel?: string | null;
  sortOrder?: number | null;
}

export interface GroupableChapter {
  id: string;
  name: string;
  status?: string;
  catalogId?: string | null;
  isCustom?: boolean;
  classId?: string | null;
  className?: string | null;
  classSortOrder?: number | null;
  sortOrder?: number;
  [key: string]: any;
}

export interface ChapterGroup<T> {
  id: string;
  heading?: string;
  count: number;
  countLabel: string;
  chapters: Array<T & { displaySerial: number }>;
}

export interface GroupedChaptersResult<T> {
  hasHeadings: boolean;
  groups: ChapterGroup<T>[];
  totalCount: number;
}

/**
 * Extracts the available classes for a given subject from its chapters or explicit class list.
 */
export function getSubjectClasses<T extends GroupableChapter>(
  chapters: T[],
  subjectClasses?: ChapterClassInfo[]
): ChapterClassInfo[] {
  if (subjectClasses && subjectClasses.length > 0) {
    return [...subjectClasses].sort(
      (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
    );
  }
  const seenClassIds = new Map<string, ChapterClassInfo>();
  for (const ch of chapters) {
    if (ch.catalogId && ch.classId) {
      if (!seenClassIds.has(ch.classId)) {
        seenClassIds.set(ch.classId, {
          id: ch.classId,
          name: ch.className || ch.classId,
          displayLabel: ch.className,
          sortOrder: ch.classSortOrder ?? 0,
        });
      }
    }
  }
  return Array.from(seenClassIds.values()).sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
  );
}

/**
 * Determines whether adding a chapter to a given subject requires asking the student for a class.
 * Returns true if and only if the subject has 2 or more classes in the active enrollment.
 */
export function needsClassQuestion(subjectClasses?: ChapterClassInfo[] | null): boolean {
  return !!(subjectClasses && subjectClasses.length >= 2);
}

/**
 * ONE shared grouping and display serial computation function for Screen 8, Home Manage Subjects,
 * and every other view that lists chapters per subject.
 * 
 * Rules:
 * - When a subject's official catalog chapters come from 2+ classes, renders non-editable group headings:
 *   "CLASS 11 · 14 chapters", "CLASS 12 · 14 chapters", etc., in catalog class order.
 * - Legacy student chapters without class appear at the end under "ADDED BY YOU".
 * - When only 1 class or no classes are present, hasHeadings is false (no group headings rendered).
 * - Continuous 1..N serial numbers computed across all groups without gaps.
 * - Archived chapters do not appear in active groups; an empty class group is hidden.
 */
export function groupChaptersByClass<T extends GroupableChapter>(
  chapters: T[],
  subjectClasses?: ChapterClassInfo[]
): GroupedChaptersResult<T> {
  // Filter out any archived chapters if present
  const activeChapters = chapters.filter((c) => c.status !== 'archived');
  const officialClasses = getSubjectClasses(activeChapters, subjectClasses);
  const hasHeadings = needsClassQuestion(officialClasses);
  let currentSerial = 1;

  if (!hasHeadings) {
    const chaptersWithSerial = activeChapters.map((ch) => ({
      ...ch,
      displaySerial: currentSerial++,
    }));

    return {
      hasHeadings: false,
      groups: [
        {
          id: 'all',
          count: chaptersWithSerial.length,
          countLabel: `${chaptersWithSerial.length} chapter${chaptersWithSerial.length === 1 ? '' : 's'}`,
          chapters: chaptersWithSerial,
        },
      ],
      totalCount: chaptersWithSerial.length,
    };
  }

  const groups: ChapterGroup<T>[] = [];
  const officialClassIdSet = new Set(officialClasses.map((c) => c.id));

  for (const cls of officialClasses) {
    const officialInClass = activeChapters.filter(
      (ch) => ch.catalogId && ch.classId === cls.id
    );
    const customInClass = activeChapters.filter(
      (ch) => !ch.catalogId && ch.classId === cls.id
    );

    const groupChapters = [...officialInClass, ...customInClass];
    if (groupChapters.length === 0) {
      continue;
    }

    const headingTitle = cls.displayLabel
      ? cls.displayLabel.toUpperCase()
      : /^\d+$/.test(cls.name || '')
      ? `CLASS ${cls.name}`
      : (cls.name || cls.id).toUpperCase();

    const chaptersWithSerial = groupChapters.map((ch) => ({
      ...ch,
      displaySerial: currentSerial++,
    }));

    groups.push({
      id: `class-${cls.id}`,
      heading: headingTitle,
      count: chaptersWithSerial.length,
      countLabel: `${chaptersWithSerial.length} chapter${chaptersWithSerial.length === 1 ? '' : 's'}`,
      chapters: chaptersWithSerial,
    });
  }

  const legacyCustomChapters = activeChapters.filter(
    (ch) => !ch.catalogId && (!ch.classId || !officialClassIdSet.has(ch.classId))
  );

  if (legacyCustomChapters.length > 0) {
    const chaptersWithSerial = legacyCustomChapters.map((ch) => ({
      ...ch,
      displaySerial: currentSerial++,
    }));

    groups.push({
      id: 'added-by-you',
      heading: 'ADDED BY YOU',
      count: chaptersWithSerial.length,
      countLabel: `${chaptersWithSerial.length} chapter${chaptersWithSerial.length === 1 ? '' : 's'}`,
      chapters: chaptersWithSerial,
    });
  }

  return {
    hasHeadings: true,
    groups,
    totalCount: currentSerial - 1,
  };
}

/**
 * Shared helper to format class labels across all surfaces.
 * Rules:
 * - Label comes ONLY from the real class_id (or class name);
 * - No class_id (or empty/null) returns null -> NO chip and NO text;
 * - Exams/subjects without classes (banking, SSC, etc.) return null;
 * - A Class 12 chapter returns "Class 12", Class 11 returns "Class 11", Class 10 returns "Class 10", Class 9 returns "Class 9";
 * - Never provides a fallback value.
 */
export function formatClassLabel(classIdOrName?: string | null): string | null {
  if (classIdOrName === null || classIdOrName === undefined) return null;
  const str = String(classIdOrName).trim();
  if (!str || str.toLowerCase() === 'null' || str.toLowerCase() === 'undefined') return null;

  // If already like "Class 11", "Class 12", "class 10"
  if (/^class\s+/i.test(str)) {
    const numPart = str.replace(/^class\s+/i, '').trim();
    return numPart ? `Class ${numPart}` : null;
  }

  // Pure digits: "11" -> "Class 11", "12" -> "Class 12", etc.
  if (/^\d+$/.test(str)) {
    return `Class ${str}`;
  }

  return str;
}
