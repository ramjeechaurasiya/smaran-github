import { Pool, PoolClient } from 'pg';
import { pool } from '../database/db.js';
import { getActiveUserEnrollment } from '../lib/syllabusQueries.js';
import { getScopeLines, ScopeLine } from '@smaran/shared';

export interface ScopeNoteDto {
  id: string;
  label: string;
  node_id: string;
  kind: 'text' | 'file';
  title?: string;
  file_original_name?: string | null;
  file_mime?: string | null;
  file_size_bytes?: number | string | null;
  body?: string | null;
  version: number;
  ocr_status?: string | null;
  ocr_unread?: any;
  ocr_engine?: string | null;
  ocr_error_code?: string | null;
  ocr_error_message?: string | null;
  waiting_reason?: string | null;
  pages_done?: number | null;
  pages_total?: number | null;
  ocr_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface UnreadFileDto {
  id: string;
  label: string;
  node_id: string;
  kind: 'file';
  file_original_name: string;
  file_mime?: string | null;
  file_size_bytes?: number | string | null;
  ocr_status?: string | null;
  ocr_unread?: any;
  ocr_engine?: string | null;
  ocr_error_code?: string | null;
  ocr_error_message?: string | null;
  waiting_reason?: string | null;
  pages_done?: number | null;
  pages_total?: number | null;
  ocr_at?: string | null;
  created_at: string;
}

export interface LoadScopeNotesResult {
  node: any;
  chapterId: string;
  chapterStatus: string;
  activeEnrollmentId: string;
  isChapter: boolean;
  useOwnNotes: boolean;
  ownNotes: any[];
  collectedNotes: any[];
  readableNotes: ScopeNoteDto[];
  unreadFiles: UnreadFileDto[];
  scopeNotes: Array<{
    id: string;
    label: string;
    node_id: string;
    kind: 'text' | 'file';
    title?: string;
    body?: string | null;
    file_original_name?: string | null;
    file_mime?: string | null;
    file_size_bytes?: number | string | null;
    ocr_status?: string | null;
    ocr_error_code?: string | null;
    version: number;
    created_at: string;
    updated_at?: string | null;
  }>;
  lines: ScopeLine[];
  totalLines: number;
  scopeNotesMeta: Array<{ note_id: string; version: number }>;
}

/**
 * Verifies that a node (chapter or subtopic) belongs to the user's ACTIVE enrollment.
 * Returns null if not found, belongs to another user, archived, deleted, or from an inactive enrollment.
 */
export async function verifyActiveEnrollmentNode(
  userId: string,
  nodeId: string,
  client?: Pool | PoolClient
) {
  const db = client || pool;
  const activeEnr = await getActiveUserEnrollment(userId, db);
  if (!activeEnr) return null;

  // 1. Fetch node
  const nodeRes = await db.query(
    `SELECT un.id, un.user_id, un.parent_id, un.level, 
            COALESCE(un.name, ch_cat.name, 'Scope Note') as name,
            un.catalog_id, un.is_custom, 
            un.enrollment_id, un.status, un.deleted_at
     FROM user_nodes un
     LEFT JOIN catalog_chapter ch_cat ON un.catalog_id = ch_cat.id AND un.level = 'chapter'
     WHERE un.id = $1 AND un.user_id = $2`,
    [nodeId, userId]
  );
  if (nodeRes.rows.length === 0) return null;
  const node = nodeRes.rows[0];

  if (node.deleted_at !== null || node.status === 'archived') {
    return null;
  }

  if (node.level !== 'chapter' && node.level !== 'subtopic') {
    return null;
  }

  let chapterId = node.id;
  if (node.level === 'subtopic') {
    if (!node.parent_id) return null;
    chapterId = node.parent_id;

    const parentRes = await db.query(
      `SELECT id, user_id, parent_id, level, catalog_id, is_custom, enrollment_id, status, deleted_at
       FROM user_nodes
       WHERE id = $1 AND user_id = $2`,
      [chapterId, userId]
    );
    if (parentRes.rows.length === 0) return null;
    const parent = parentRes.rows[0];
    if (parent.deleted_at !== null || parent.status === 'archived' || parent.level !== 'chapter') {
      return null;
    }
  }

  // Verify chapter belongs to active enrollment
  const chCheck = await db.query(
    `SELECT ch_un.id, ch_un.status
     FROM user_nodes ch_un
     LEFT JOIN catalog_chapter ch_cat ON ch_un.catalog_id = ch_cat.id
     LEFT JOIN user_nodes sec_un ON ch_un.parent_id = sec_un.id AND sec_un.level = 'section'
     LEFT JOIN user_nodes sub_un ON (sub_un.id = ch_un.parent_id OR sub_un.id = sec_un.parent_id) AND sub_un.level = 'subject'
     WHERE ch_un.id = $1
       AND ch_un.user_id = $2
       AND ch_un.level = 'chapter'
       AND ch_un.deleted_at IS NULL
       AND ch_un.status != 'archived'
       AND (sub_un.status IS NULL OR sub_un.status != 'archived')
       AND (ch_cat.status IS NULL OR ch_cat.status != 'retired')
       AND (
         (ch_un.catalog_id IS NOT NULL AND ch_cat.offering_id IN (
           SELECT co.id FROM catalog_offering co 
           WHERE co.exam_id = $3
             AND ($4::text IS NULL OR co.stage_id = $4)
             AND ($5::text IS NULL OR co.stream_id = $5)
             AND ($6::text[] IS NULL OR co.class_id = ANY($6))
             AND co.status = 'active'
         ))
         OR (ch_un.catalog_id IS NULL AND ch_un.enrollment_id = $7)
       )`,
    [
      chapterId,
      userId,
      activeEnr.exam_id,
      activeEnr.stage_id || null,
      activeEnr.stream_id || null,
      activeEnr.class_ids && activeEnr.class_ids.length > 0 ? activeEnr.class_ids : null,
      activeEnr.id,
    ]
  );

  if (chCheck.rows.length === 0) {
    return null;
  }

  return {
    node,
    chapterId,
    chapterStatus: chCheck.rows[0].status,
    activeEnrollmentId: activeEnr.id,
  };
}

/**
 * Real-activity rule: saving a note or uploading a file on a chapter or one of its subtopics
 * sets the chapter untouched -> in_progress (sets status_changed_at; never changes Done; never automatic Done).
 */
export async function applyRealActivityRule(
  userId: string,
  chapterId: string,
  client?: Pool | PoolClient
) {
  const db = client || pool;
  await db.query(
    `UPDATE user_nodes
     SET status = 'in_progress', status_changed_at = now()
     WHERE id = $1 AND user_id = $2 AND status = 'untouched'`,
    [chapterId, userId]
  );
}

/**
 * Loads all notes for a scope (whole chapter or subtopic).
 * Shared single source of truth for GET /api/notes and Study Pack scope.
 * - Subtopic scope: all readable notes of that subtopic.
 * - Whole-chapter scope: chapter notes + subtopic notes (unless use_own_notes is true).
 * - File notes without text are separated into unreadFiles.
 */
export async function loadScopeNotes(
  userId: string,
  nodeId: string,
  client?: Pool | PoolClient
): Promise<LoadScopeNotesResult | null> {
  const db = client || pool;

  const nodeCheck = await verifyActiveEnrollmentNode(userId, nodeId, db);
  if (!nodeCheck) {
    return null;
  }

  // 1. Fetch node's own notes (newest first)
  const ownNotesRes = await db.query(
    `SELECT id, user_id, enrollment_id, node_id, kind, body, file_original_name,
            file_mime, file_size_bytes, COALESCE(version, 1) as version,
            ocr_status, ocr_unread, ocr_engine, ocr_error_code, ocr_error_message, waiting_reason, pages_done, pages_total, ocr_at,
            created_at, updated_at
     FROM notes
     WHERE node_id = $1 AND user_id = $2 AND deleted_at IS NULL
     ORDER BY created_at DESC`,
    [nodeId, userId]
  );

  const isChapter = nodeCheck.node.level === 'chapter';
  let useOwnNotes = false;
  let collectedNotes: any[] = [];

  if (isChapter) {
    const settingsRes = await db.query<{ use_own_notes: boolean }>(
      `SELECT use_own_notes FROM note_settings WHERE node_id = $1 AND user_id = $2`,
      [nodeId, userId]
    );
    useOwnNotes = settingsRes.rows[0]?.use_own_notes ?? false;

    if (!useOwnNotes) {
      const collectedRes = await db.query(
        `SELECT n.id, n.user_id, n.enrollment_id, n.node_id, n.kind, n.body,
                n.file_original_name, n.file_mime, n.file_size_bytes, COALESCE(n.version, 1) as version,
                n.ocr_status, n.ocr_unread, n.ocr_engine, n.ocr_error_code, n.ocr_error_message, n.waiting_reason, n.pages_done, n.pages_total, n.ocr_at,
                n.created_at, n.updated_at,
                sub.id AS subtopic_id, 
                COALESCE(sub.name, 'Subtopic') AS subtopic_name
         FROM notes n
         JOIN user_nodes sub ON n.node_id = sub.id
         WHERE sub.parent_id = $1
           AND sub.user_id = $2
           AND sub.level = 'subtopic'
           AND sub.deleted_at IS NULL
           AND sub.status != 'archived'
           AND n.deleted_at IS NULL
         ORDER BY n.created_at DESC`,
        [nodeId, userId]
      );
      collectedNotes = collectedRes.rows;
    }
  }

  // Combine notes in scope:
  // For chapter: own notes (labeled with chapter name) + collected notes (labeled with subtopic name)
  // For subtopic: own notes (labeled with subtopic name)
  const allNotesInScope: Array<{
    id: string;
    label: string;
    node_id: string;
    kind: 'text' | 'file';
    title?: string;
    file_original_name?: string | null;
    file_mime?: string | null;
    file_size_bytes?: number | string | null;
    body?: string | null;
    version: number;
    ocr_status: string;
    ocr_unread: any;
    ocr_engine?: string | null;
    ocr_error_code?: string | null;
    ocr_error_message?: string | null;
    waiting_reason?: string | null;
    pages_done?: number | null;
    pages_total?: number | null;
    ocr_at?: string | null;
    created_at: string;
    updated_at: string;
  }> = [];

  // Chapter / Subtopic own notes
  for (const n of ownNotesRes.rows) {
    allNotesInScope.push({
      id: n.id,
      label: isChapter ? 'Chapter' : nodeCheck.node.name,
      node_id: n.node_id,
      kind: n.kind,
      title: n.kind === 'file' ? n.file_original_name : undefined,
      file_original_name: n.file_original_name,
      file_mime: n.file_mime,
      file_size_bytes: n.file_size_bytes,
      body: n.body,
      version: typeof n.version === 'number' ? n.version : parseInt(n.version, 10) || 1,
      ocr_status: n.ocr_status || (n.kind === 'text' ? 'read' : 'none'),
      ocr_unread: n.ocr_unread || [],
      ocr_engine: n.ocr_engine,
      ocr_error_code: n.ocr_error_code,
      ocr_error_message: n.ocr_error_message,
      waiting_reason: n.waiting_reason,
      pages_done: n.pages_done,
      pages_total: n.pages_total,
      ocr_at: n.ocr_at,
      created_at: n.created_at,
      updated_at: n.updated_at,
    });
  }

  // Collected notes from subtopics
  if (isChapter && !useOwnNotes) {
    for (const cn of collectedNotes) {
      allNotesInScope.push({
        id: cn.id,
        label: cn.subtopic_name || 'Subtopic',
        node_id: cn.node_id,
        kind: cn.kind,
        title: cn.kind === 'file' ? cn.file_original_name : undefined,
        file_original_name: cn.file_original_name,
        file_mime: cn.file_mime,
        file_size_bytes: cn.file_size_bytes,
        body: cn.body,
        version: typeof cn.version === 'number' ? cn.version : parseInt(cn.version, 10) || 1,
        ocr_status: cn.ocr_status || (cn.kind === 'text' ? 'read' : 'none'),
        ocr_unread: cn.ocr_unread || [],
        ocr_engine: cn.ocr_engine,
        ocr_error_code: cn.ocr_error_code,
        ocr_error_message: cn.ocr_error_message,
        waiting_reason: cn.waiting_reason,
        pages_done: cn.pages_done,
        pages_total: cn.pages_total,
        ocr_at: cn.ocr_at,
        created_at: cn.created_at,
        updated_at: cn.updated_at,
      });
    }
  }

  // Separate readable notes from unread file notes
  const readableNotes: ScopeNoteDto[] = [];
  const unreadFiles: UnreadFileDto[] = [];

  for (const n of allNotesInScope) {
    const text = (n.body || '').trim();
    if (text.length > 0) {
      readableNotes.push(n);
    }
    if (n.kind === 'file' && (text.length === 0 || n.ocr_status === 'partial' || n.ocr_status === 'failed' || n.ocr_status === 'reading')) {
      unreadFiles.push({
        id: n.id,
        label: n.label,
        node_id: n.node_id,
        kind: 'file',
        file_original_name: n.file_original_name || 'Saved file',
        file_mime: n.file_mime,
        file_size_bytes: n.file_size_bytes,
        ocr_status: n.ocr_status,
        ocr_unread: n.ocr_unread,
        ocr_engine: n.ocr_engine,
        ocr_error_code: n.ocr_error_code,
        ocr_error_message: n.ocr_error_message,
        waiting_reason: n.waiting_reason,
        pages_done: n.pages_done,
        pages_total: n.pages_total,
        ocr_at: n.ocr_at,
        created_at: n.created_at,
      });
    }
  }

  // Generate continuous scope lines (skips empty lines, continuous L1..LN)
  const lines = getScopeLines(
    readableNotes.map((n) => ({
      id: n.id,
      label: n.label,
      body: n.body,
      version: n.version,
    }))
  );

  // Scope notes summary for GET /api/study-pack/scope
  const scopeNotes = allNotesInScope.map((n) => ({
    id: n.id,
    label: n.label,
    node_id: n.node_id,
    kind: n.kind,
    title: n.title,
    body: n.body,
    file_original_name: n.file_original_name,
    file_mime: n.file_mime,
    file_size_bytes: n.file_size_bytes,
    ocr_status: n.ocr_status,
    ocr_error_code: n.ocr_error_code,
    ocr_error_message: n.ocr_error_message,
    waiting_reason: n.waiting_reason,
    pages_done: n.pages_done,
    pages_total: n.pages_total,
    version: n.version,
    created_at: n.created_at,
    updated_at: n.updated_at,
  }));

  // Metadata list for changed_since_generated tracking
  const scopeNotesMeta = allNotesInScope
    .map((n) => ({
      note_id: n.id,
      version: n.version,
    }))
    .sort((a, b) => a.note_id.localeCompare(b.note_id));

  return {
    node: nodeCheck.node,
    chapterId: nodeCheck.chapterId,
    chapterStatus: nodeCheck.chapterStatus,
    activeEnrollmentId: nodeCheck.activeEnrollmentId,
    isChapter,
    useOwnNotes,
    ownNotes: ownNotesRes.rows,
    collectedNotes,
    readableNotes,
    unreadFiles,
    scopeNotes,
    lines,
    totalLines: lines.length,
    scopeNotesMeta,
  };
}

/**
 * Checks if current scope notes differ from the scope_notes saved when pack was generated.
 * Returns true if ANY note was added, deleted, or had its version incremented.
 */
export function isScopeChanged(
  currentMeta: Array<{ note_id: string; version: number }>,
  savedMeta: Array<{ note_id: string; version: number }>
): boolean {
  if (!Array.isArray(savedMeta)) return true;
  if (currentMeta.length !== savedMeta.length) return true;

  const savedMap = new Map(savedMeta.map((s) => [s.note_id, s.version]));
  for (const curr of currentMeta) {
    const savedVer = savedMap.get(curr.note_id);
    if (savedVer === undefined || savedVer !== curr.version) {
      return true;
    }
  }
  return false;
}
