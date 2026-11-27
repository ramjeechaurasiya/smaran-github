import express, { Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import busboy from 'busboy';
import { Pool, PoolClient } from 'pg';
import { pool } from '../database/db.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { PDFDocument } from 'pdf-lib';
import {
  MAX_NOTE_FILE_BYTES,
  MAX_STUDENT_NOTES_BYTES,
  MAX_NOTE_BODY_CHARS,
  MAX_RECOGNIZED_TEXT_CHARS,
  ALLOWED_NOTE_MIME_TYPES,
  OCR_DAILY_LIMIT,
  OCR_DAILY_PAGES,
  OCR_MAX_PAGES,
  OCR_MAX_PAGES_PER_FILE,
  OCR_CHUNK_PAGE_SIZE,
  AI_COPY,
  TEST_HOOK_HEADERS,
} from '@smaran/shared';
import { PDFParse } from 'pdf-parse';
import { checkStudentCallShare } from '../services/aiUsage.service.js';
import {
  processFileNoteOcr,
  cleanStaleOcrJobs,
  getStudentOcrUsageToday,
  getStudentOcrPageUsageToday,
  STORAGE_DIR,
  getNoteFilePath,
} from '../services/ocr.service.js';
import { isTestHookAllowed } from '../server.js';

export const notesRouter = express.Router();

// Ensure private storage folder exists
if (!fs.existsSync(STORAGE_DIR)) {
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
}

/**
 * Detect file mime type and extension from buffer magic bytes.
 * Supports PDF, PNG, JPEG, WEBP.
 */
export function detectFileTypeFromMagicBytes(buf: Buffer): { mime: string; ext: string } | null {
  if (!buf || buf.length < 3) return null;

  // PDF: starts with %PDF- (0x25 0x50 0x44 0x46 0x2D)
  if (
    buf.length >= 5 &&
    buf[0] === 0x25 &&
    buf[1] === 0x50 &&
    buf[2] === 0x44 &&
    buf[3] === 0x46 &&
    buf[4] === 0x2d
  ) {
    return { mime: 'application/pdf', ext: '.pdf' };
  }

  // PNG: 0x89 0x50 0x4E 0x47 0x0D 0x0A 0x1A 0x0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: '.png' };
  }

  // JPEG / JPG: 0xFF 0xD8 0xFF
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }

  // WEBP: starts with 'RIFF' and bytes 8..11 are 'WEBP'
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: '.webp' };
  }

  return null;
}

/**
 * Sanitize original file name: removes directory traversal, slashes, null bytes, control characters.
 */
export function sanitizeFileName(rawName: string): string {
  if (!rawName) return `upload_${Date.now()}`;
  const base = path.basename(rawName).trim();
  const cleaned = base
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/\0/g, '')
    .replace(/\.\.+/g, '.')
    .trim();
  return cleaned || `upload_${Date.now()}`;
}

export {
  verifyActiveEnrollmentNode,
  applyRealActivityRule,
  loadScopeNotes,
} from '../services/notes.service.js';
import {
  verifyActiveEnrollmentNode,
  applyRealActivityRule,
  loadScopeNotes,
} from '../services/notes.service.js';


// --------------------------------------------------------------------------
// 1. POST /api/notes/text {node_id, body}
// --------------------------------------------------------------------------
notesRouter.post('/text', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { node_id, body } = req.body || {};

    if (!node_id || typeof node_id !== 'string') {
      res.status(400).json({ error: 'node_id is required', code: 'INVALID_INPUT' });
      return;
    }

    if (!body || typeof body !== 'string') {
      res.status(400).json({ error: 'body is required', code: 'INVALID_INPUT' });
      return;
    }

    const trimmedBody = body.trim();
    if (trimmedBody.length === 0 || trimmedBody.length > MAX_NOTE_BODY_CHARS) {
      res.status(400).json({
        error: `body must be between 1 and ${MAX_NOTE_BODY_CHARS} characters`,
        code: 'INVALID_INPUT',
      });
      return;
    }

    const nodeCheck = await verifyActiveEnrollmentNode(userId, node_id);
    if (!nodeCheck) {
      res.status(404).json({ error: 'Node not found or not in active enrollment', code: 'NOT_FOUND' });
      return;
    }

    // Apply real-activity rule on the chapter
    await applyRealActivityRule(userId, nodeCheck.chapterId);

    // Insert note
    const insertRes = await pool.query(
      `INSERT INTO notes (user_id, enrollment_id, node_id, kind, body, created_at, updated_at)
       VALUES ($1, $2, $3, 'text', $4, now(), now())
       RETURNING id, user_id, enrollment_id, node_id, kind, body, created_at, updated_at`,
      [userId, nodeCheck.activeEnrollmentId, node_id, trimmedBody]
    );

    res.status(201).json({ success: true, note: insertRes.rows[0] });
  } catch (err: any) {
    console.error('Error in POST /api/notes/text:', err);
    res.status(500).json({ error: 'Failed to save note' });
  }
});

// --------------------------------------------------------------------------
// 2. POST /api/notes/upload (multipart, one file)
// --------------------------------------------------------------------------
notesRouter.post('/upload', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;

    if (!req.is('multipart/form-data')) {
      res.status(400).json({ error: 'Expected multipart/form-data', code: 'INVALID_CONTENT_TYPE' });
      return;
    }

    // Allow test override of student quota via header in non-production
    const allowTest = isTestHookAllowed(req);
    let effectiveQuota = MAX_STUDENT_NOTES_BYTES;
    const testQuotaHeader = allowTest
      ? ((req.headers[TEST_HOOK_HEADERS.NOTES_QUOTA_BYTES] ||
          req.headers[TEST_HOOK_HEADERS.OVERRIDE_QUOTA] ||
          req.headers[TEST_HOOK_HEADERS.QUOTA_OVERRIDE]) as string)
      : undefined;
    if (testQuotaHeader && typeof testQuotaHeader === 'string') {
      const parsed = parseInt(testQuotaHeader, 10);
      if (!isNaN(parsed) && parsed >= 0) {
        effectiveQuota = parsed;
      }
    }

    const effectiveMaxScanned = parseInt(process.env.OCR_MAX_PAGES_PER_FILE || '', 10) || OCR_MAX_PAGES_PER_FILE;
    const bb = busboy({
      headers: req.headers,
      limits: {
        files: 20,
        fileSize: MAX_NOTE_FILE_BYTES,
      },
    });

    let nodeId: string | null = null;
    let fileBuffer: Buffer | null = null;
    let originalName = '';
    let fileTooLarge = false;
    let fileLimitHit = false;
    let fileCount = 0;
    let bytesReceived = 0;
    const chunks: Buffer[] = [];
    let processingDone = false;

    bb.on('field', (name, val) => {
      if (name === 'node_id') {
        nodeId = val.trim();
      }
    });

    bb.on('file', (name, fileStream, info) => {
      fileCount++;
      if (fileCount > effectiveMaxScanned) {
        fileStream.resume();
        return;
      }
      originalName = info.filename || '';

      fileStream.on('limit', () => {
        fileLimitHit = true;
        fileTooLarge = true;
      });

      fileStream.on('data', (data: Buffer) => {
        bytesReceived += data.length;
        if (bytesReceived > MAX_NOTE_FILE_BYTES) {
          fileTooLarge = true;
        } else {
          chunks.push(data);
        }
      });

      fileStream.on('end', () => {
        if (!fileTooLarge && fileCount === 1) {
          fileBuffer = Buffer.concat(chunks);
        }
      });
    });

    bb.on('finish', async () => {
      if (processingDone) return;
      processingDone = true;

      try {
        if (!nodeId) {
          res.status(400).json({ error: 'node_id is required', code: 'INVALID_INPUT' });
          return;
        }

        const nodeCheck = await verifyActiveEnrollmentNode(userId, nodeId);
        if (!nodeCheck) {
          res.status(404).json({ error: 'Node not found or not in active enrollment', code: 'NOT_FOUND' });
          return;
        }

        if (fileCount > effectiveMaxScanned) {
          res.status(413).json({
            error: `Please select up to ${effectiveMaxScanned} photos at a time.`,
            message: `Please select up to ${effectiveMaxScanned} photos at a time.`,
            code: 'TOO_MANY_FILES',
            fileCount,
            maxFiles: effectiveMaxScanned,
          });
          return;
        }

        if (fileTooLarge || fileLimitHit) {
          const maxMb = parseInt(process.env.OCR_MAX_FILE_SIZE_MB || '', 10) || 5;
          const mb = ((bytesReceived || fileBuffer?.length || MAX_NOTE_FILE_BYTES) / (1024 * 1024)).toFixed(1);
          res.status(413).json({
            error: AI_COPY.formatFileSizeLimit(mb, maxMb),
            message: AI_COPY.formatFileSizeLimit(mb, maxMb),
            code: 'FILE_TOO_LARGE',
          });
          return;
        }

        if (!fileBuffer || fileBuffer.length === 0) {
          res.status(400).json({ error: 'File is required and cannot be empty', code: 'FILE_EMPTY' });
          return;
        }

        // Magic bytes check (content inspection)
        const detectedType = detectFileTypeFromMagicBytes(fileBuffer);
        if (!detectedType || !ALLOWED_NOTE_MIME_TYPES.includes(detectedType.mime as any)) {
          res.status(415).json({
            error: 'Unsupported file type. Only PDF, JPG, PNG, and WEBP files are allowed.',
            code: 'UNSUPPORTED_TYPE',
          });
          return;
        }

        // Refuse files over 60 pages before ANY AI call
        let scannedPagesCount = 1; // default 1 for image
        if (detectedType.mime === 'application/pdf') {
          try {
            const pdfDoc = await PDFDocument.load(fileBuffer, { ignoreEncryption: true });
            const pageCount = pdfDoc.getPageCount();
            const effectiveMaxTyped = parseInt(process.env.OCR_MAX_PAGES || '', 10) || OCR_MAX_PAGES;
            if (pageCount > effectiveMaxTyped) {
              const msg = AI_COPY.formatFilePagesLimit(pageCount, effectiveMaxTyped);
              res.status(413).json({
                error: msg,
                message: msg,
                code: 'TOO_MANY_PAGES',
                totalPages: pageCount,
                maxPages: effectiveMaxTyped,
              });
              return;
            }

            // Detect text layer vs scanned pages
            let textPages = 0;
            try {
              const parser = new PDFParse({ data: fileBuffer });
              const textRes = await parser.getText();
              if (textRes && Array.isArray(textRes.pages)) {
                textPages = textRes.pages.filter((p) => (p.text || '').trim().length > 0).length;
              }
              await parser.destroy();
            } catch (e: any) {
              console.warn('[PDF Text Layer Check Error]:', e.message);
            }

            scannedPagesCount = Math.max(0, pageCount - textPages);
            const effectiveMaxScanned = parseInt(process.env.OCR_MAX_PAGES_PER_FILE || '', 10) || OCR_MAX_PAGES_PER_FILE;
            if (scannedPagesCount > effectiveMaxScanned) {
              const msg = AI_COPY.formatScannedFilePagesLimit(scannedPagesCount, effectiveMaxScanned);
              res.status(413).json({
                error: msg,
                message: msg,
                code: 'SCANNED_FILE_TOO_LARGE',
                scannedPages: scannedPagesCount,
                maxScannedPages: effectiveMaxScanned,
              });
              return;
            }
          } catch (e: any) {
            console.warn('[PDF Page Count Check Error]:', e.message);
          }
        }

        // Check student daily page budget before accepting upload (only if pages need Gemini)
        if (scannedPagesCount > 0) {
          const effectiveDailyPages = parseInt(process.env.OCR_DAILY_PAGES || '', 10) || OCR_DAILY_PAGES;
          const { pagesUsed } = await getStudentOcrPageUsageToday(userId);
          const pagesRemaining = Math.max(0, effectiveDailyPages - pagesUsed);
          if (pagesRemaining < scannedPagesCount) {
            const msg = AI_COPY.formatPageBudgetLimit(pagesRemaining, effectiveDailyPages);
            res.status(429).json({
              error: msg,
              message: msg,
              code: 'OCR_PAGE_LIMIT',
              pagesRemaining,
              pagesLimit: effectiveDailyPages,
            });
            return;
          }

          // Check student call share before accepting upload
          const effectiveChunkSize = parseInt(process.env.OCR_CHUNK_PAGE_SIZE || '', 10) || OCR_CHUNK_PAGE_SIZE;
          const chunksNeeded = Math.ceil(scannedPagesCount / effectiveChunkSize);
          const callShare = await checkStudentCallShare(userId, chunksNeeded);
          if (!callShare.allowed) {
            res.status(429).json({
              error: callShare.message,
              message: callShare.message,
              code: 'AI_CALL_LIMIT',
              callsRemaining: callShare.callsRemaining,
              callsNeeded: chunksNeeded,
              resetTime: callShare.resetTime,
            });
            return;
          }
        }

        // Check student total quota
        const quotaRes = await pool.query<{ total_bytes: string }>(
          `SELECT COALESCE(SUM(file_size_bytes), 0) AS total_bytes
           FROM notes
           WHERE user_id = $1 AND deleted_at IS NULL AND kind = 'file'`,
          [userId]
        );
        const currentBytes = parseInt(quotaRes.rows[0]?.total_bytes || '0', 10);
        if (currentBytes + fileBuffer.length > effectiveQuota) {
          res.status(413).json({
            error: 'Total student notes storage quota exceeded.',
            code: 'QUOTA_EXCEEDED',
          });
          return;
        }

        // SHA-256 Dedupe: if exact same file was already uploaded and read, reuse result!
        const fileHash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
        const cleanName = sanitizeFileName(originalName);
        const storageKey = `${crypto.randomUUID()}_${Date.now()}${detectedType.ext}`;
        const filePath = path.join(STORAGE_DIR, storageKey);

        await fs.promises.writeFile(filePath, fileBuffer);
        await applyRealActivityRule(userId, nodeCheck.chapterId);

        const dedupeRes = await pool.query(
          `SELECT id, body, ocr_status, ocr_engine, pages_done, pages_total, ocr_unread
           FROM notes
           WHERE user_id = $1 AND file_hash = $2 AND deleted_at IS NULL AND ocr_status IN ('read', 'partial')
           ORDER BY created_at DESC LIMIT 1`,
          [userId, fileHash]
        );

        if (dedupeRes.rows.length > 0) {
          const existing = dedupeRes.rows[0];
          console.log(`[Notes Upload Dedupe] Reusing existing OCR read for file_hash=${fileHash} from note ${existing.id}`);

          const insertRes = await pool.query(
            `INSERT INTO notes (
               user_id, enrollment_id, node_id, kind, file_original_name,
               file_mime, file_size_bytes, storage_key, file_hash, ocr_status, ocr_unread,
               ocr_engine, pages_done, pages_total, body, ocr_at, created_at, updated_at
             )
             VALUES ($1, $2, $3, 'file', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, now(), now(), now())
             RETURNING id, user_id, enrollment_id, node_id, kind, file_original_name, file_mime, file_size_bytes,
                       file_hash, ocr_status, ocr_unread, ocr_engine, pages_done, pages_total, body, ocr_at, created_at, updated_at`,
            [
              userId,
              nodeCheck.activeEnrollmentId,
              nodeId,
              cleanName,
              detectedType.mime,
              fileBuffer.length,
              storageKey,
              fileHash,
              existing.ocr_status,
              JSON.stringify(existing.ocr_unread || []),
              existing.ocr_engine,
              existing.pages_done,
              existing.pages_total,
              existing.body,
            ]
          );

          res.status(201).json({ success: true, note: insertRes.rows[0], deduped: true });
          return;
        }

        // Insert file note into DB with initial ocr_status = 'reading'
        const insertRes = await pool.query(
          `INSERT INTO notes (
             user_id, enrollment_id, node_id, kind, file_original_name,
             file_mime, file_size_bytes, storage_key, file_hash, ocr_status, ocr_unread, ocr_at, created_at, updated_at
           )
           VALUES ($1, $2, $3, 'file', $4, $5, $6, $7, $8, 'reading', '[]'::jsonb, now(), now(), now())
           RETURNING id, user_id, enrollment_id, node_id, kind, file_original_name, file_mime, file_size_bytes,
                     file_hash, ocr_status, ocr_unread, ocr_engine, ocr_error_code, ocr_error_message, waiting_reason, ocr_at, created_at, updated_at`,
          [
            userId,
            nodeCheck.activeEnrollmentId,
            nodeId,
            cleanName,
            detectedType.mime,
            fileBuffer.length,
            storageKey,
            fileHash,
          ]
        );

        const newNote = insertRes.rows[0];
        res.status(201).json({ success: true, note: newNote });

        // Background reading starts automatically
        const testSimulateMissingKey = allowTest && req.headers[TEST_HOOK_HEADERS.SIMULATE_MISSING_KEY] === 'true';
        const testChunkSize = allowTest && req.headers[TEST_HOOK_HEADERS.OCR_CHUNK_SIZE] ? parseInt(req.headers[TEST_HOOK_HEADERS.OCR_CHUNK_SIZE] as string, 10) : undefined;
        if (allowTest && testChunkSize) {
          res.setHeader('x-ocr-chunk-size', String(testChunkSize));
        }
        processFileNoteOcr(newNote.id, userId, testSimulateMissingKey, testChunkSize ? { chunkSize: testChunkSize } : undefined).catch((ocrErr: any) => {
          console.error('[OCR Background Error]:', ocrErr.message);
        });
      } catch (innerErr: any) {
        console.error('Error saving uploaded note:', innerErr);
        res.status(500).json({ error: 'Failed to process uploaded file' });
      }
    });

    bb.on('error', (err: any) => {
      console.error('Busboy parsing error:', err);
      if (!processingDone) {
        processingDone = true;
        res.status(400).json({ error: 'Malformed multipart form data', code: 'BAD_REQUEST' });
      }
    });

    req.pipe(bb);
  } catch (err: any) {
    console.error('Error in POST /api/notes/upload:', err);
    res.status(500).json({ error: 'Failed to upload note' });
  }
});

// --------------------------------------------------------------------------
// 3. GET /api/notes?node_id=
// --------------------------------------------------------------------------
notesRouter.get('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const nodeId = req.query.node_id as string;

    if (!nodeId) {
      res.status(400).json({ error: 'node_id query parameter is required', code: 'INVALID_INPUT' });
      return;
    }

    const scopeRes = await loadScopeNotes(userId, nodeId);
    if (!scopeRes) {
      res.status(404).json({ error: 'Node not found or not in active enrollment', code: 'NOT_FOUND' });
      return;
    }

    if (scopeRes.isChapter) {
      res.status(200).json({
        notes: scopeRes.ownNotes,
        collected: scopeRes.collectedNotes,
        use_own_notes: scopeRes.useOwnNotes,
      });
    } else {
      res.status(200).json({
        notes: scopeRes.ownNotes,
      });
    }
  } catch (err: any) {
    console.error('Error in GET /api/notes:', err);
    res.status(500).json({ error: 'Failed to fetch notes' });
  }
});

// --------------------------------------------------------------------------
// 4. GET /api/notes/:id/file (stream file to owner only)
// --------------------------------------------------------------------------
notesRouter.get('/:id/file', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const noteId = req.params.id;

    const noteRes = await pool.query(
      `SELECT id, user_id, node_id, kind, storage_key, file_original_name, file_mime, file_size_bytes, deleted_at
       FROM notes
       WHERE id = $1`,
      [noteId]
    );

    if (noteRes.rows.length === 0) {
      res.status(404).json({ error: 'File note not found', code: 'NOT_FOUND' });
      return;
    }

    const note = noteRes.rows[0];

    // Must belong to user and not soft-deleted and must be a file note
    if (note.user_id !== userId || note.deleted_at !== null || note.kind !== 'file') {
      res.status(404).json({ error: 'File note not found', code: 'NOT_FOUND' });
      return;
    }

    // Verify node is in active enrollment
    const nodeCheck = await verifyActiveEnrollmentNode(userId, note.node_id);
    if (!nodeCheck) {
      res.status(404).json({ error: 'Node not found or not in active enrollment', code: 'NOT_FOUND' });
      return;
    }

    const filePath = getNoteFilePath(note.storage_key);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File not found on storage', code: 'NOT_FOUND' });
      return;
    }

    const safeName = sanitizeFileName(note.file_original_name || 'download');
    res.setHeader('Content-Type', note.file_mime || 'application/octet-stream');
    res.setHeader('Content-Length', note.file_size_bytes);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(safeName)}"`);
    res.setHeader('Cache-Control', 'private, max-age=3600');

    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  } catch (err: any) {
    console.error('Error in GET /api/notes/:id/file:', err);
    res.status(500).json({ error: 'Failed to retrieve file' });
  }
});

// --------------------------------------------------------------------------
// 5. DELETE /api/notes/:id (soft delete, owner only)
// --------------------------------------------------------------------------
notesRouter.delete('/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const noteId = req.params.id;

    // Check ownership and active enrollment scope
    const noteRes = await pool.query(
      `SELECT id, user_id, node_id, deleted_at FROM notes WHERE id = $1`,
      [noteId]
    );
    if (noteRes.rows.length === 0) {
      res.status(404).json({ error: 'Note not found', code: 'NOT_FOUND' });
      return;
    }

    const note = noteRes.rows[0];
    if (note.user_id !== userId || note.deleted_at !== null) {
      res.status(404).json({ error: 'Note not found', code: 'NOT_FOUND' });
      return;
    }

    const nodeCheck = await verifyActiveEnrollmentNode(userId, note.node_id);
    if (!nodeCheck) {
      res.status(404).json({ error: 'Node not found or not in active enrollment', code: 'NOT_FOUND' });
      return;
    }

    // Soft delete: the file stays on disk until a later cleanup
    await pool.query(
      `UPDATE notes
       SET deleted_at = now(), updated_at = now()
       WHERE id = $1 AND user_id = $2`,
      [noteId, userId]
    );

    res.status(200).json({ success: true, message: 'Note deleted successfully' });
  } catch (err: any) {
    console.error('Error in DELETE /api/notes/:id:', err);
    res.status(500).json({ error: 'Failed to delete note' });
  }
});

// --------------------------------------------------------------------------
// 6. PUT /api/notes/settings {chapter_id, use_own_notes}
// --------------------------------------------------------------------------
notesRouter.put('/settings', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { chapter_id, use_own_notes } = req.body || {};

    if (!chapter_id || typeof chapter_id !== 'string') {
      res.status(400).json({ error: 'chapter_id is required', code: 'INVALID_INPUT' });
      return;
    }

    if (typeof use_own_notes !== 'boolean') {
      res.status(400).json({ error: 'use_own_notes must be a boolean', code: 'INVALID_INPUT' });
      return;
    }

    const nodeCheck = await verifyActiveEnrollmentNode(userId, chapter_id);
    if (!nodeCheck || nodeCheck.node.level !== 'chapter') {
      res.status(404).json({ error: 'Chapter not found or not in active enrollment', code: 'NOT_FOUND' });
      return;
    }

    const result = await pool.query(
      `INSERT INTO note_settings (node_id, user_id, use_own_notes, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (node_id, user_id)
       DO UPDATE SET use_own_notes = EXCLUDED.use_own_notes, updated_at = now()
       RETURNING node_id, use_own_notes`,
      [chapter_id, userId, use_own_notes]
    );

    res.status(200).json({
      success: true,
      use_own_notes: result.rows[0].use_own_notes,
    });
  } catch (err: any) {
    console.error('Error in PUT /api/notes/settings:', err);
    res.status(500).json({ error: 'Failed to update note settings' });
  }
});

// --------------------------------------------------------------------------
// 7. GET /api/notes/:id (returns note with ocr_status, ocr_unread, etc.)
// --------------------------------------------------------------------------
notesRouter.get('/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const noteId = req.params.id;

    // Clean any stale OCR jobs (> 5 minutes)
    await cleanStaleOcrJobs();

    const noteRes = await pool.query(
      `SELECT id, user_id, enrollment_id, node_id, kind, body,
              file_original_name, file_mime, file_size_bytes, storage_key,
              ocr_status, ocr_unread, ocr_engine, ocr_error_code, ocr_error_message, waiting_reason, pages_done, pages_total, ocr_at,
              COALESCE(version, 1) as version,
              created_at, updated_at, deleted_at
       FROM notes
       WHERE id = $1`,
      [noteId]
    );

    if (noteRes.rows.length === 0) {
      res.status(404).json({ error: 'Note not found', code: 'NOT_FOUND' });
      return;
    }

    const note = noteRes.rows[0];
    if (note.user_id !== userId || note.deleted_at !== null) {
      res.status(404).json({ error: 'Note not found', code: 'NOT_FOUND' });
      return;
    }

    const nodeCheck = await verifyActiveEnrollmentNode(userId, note.node_id);
    if (!nodeCheck) {
      res.status(404).json({ error: 'Node not found or not in active enrollment', code: 'NOT_FOUND' });
      return;
    }

    // Omit storage_key and deleted_at from client payload
    const { storage_key, deleted_at, ...safeNote } = note;
    res.status(200).json({ success: true, note: safeNote });
  } catch (err: any) {
    console.error('Error in GET /api/notes/:id:', err);
    res.status(500).json({ error: 'Failed to fetch note' });
  }
});

// --------------------------------------------------------------------------
// 8. POST /api/notes/:id/read (start or retry reading for a file note)
// --------------------------------------------------------------------------
notesRouter.post('/:id/read', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const noteId = req.params.id;

    // Clean any stale reading jobs first
    await cleanStaleOcrJobs();

    const noteRes = await pool.query(
      `SELECT id, user_id, enrollment_id, node_id, kind, file_mime, deleted_at
       FROM notes
       WHERE id = $1`,
      [noteId]
    );

    if (noteRes.rows.length === 0) {
      res.status(404).json({ error: 'Note not found', code: 'NOT_FOUND' });
      return;
    }

    const note = noteRes.rows[0];
    if (note.user_id !== userId || note.deleted_at !== null || note.kind !== 'file') {
      res.status(404).json({ error: 'File note not found', code: 'NOT_FOUND' });
      return;
    }

    const nodeCheck = await verifyActiveEnrollmentNode(userId, note.node_id);
    if (!nodeCheck) {
      res.status(404).json({ error: 'Node not found or not in active enrollment', code: 'NOT_FOUND' });
      return;
    }

    const allowTest = isTestHookAllowed(req);
    const testSimulateMissingKey = allowTest && req.headers[TEST_HOOK_HEADERS.SIMULATE_MISSING_KEY] === 'true';
    const testChunkSize = allowTest && req.headers[TEST_HOOK_HEADERS.OCR_CHUNK_SIZE] ? parseInt(req.headers[TEST_HOOK_HEADERS.OCR_CHUNK_SIZE] as string, 10) : undefined;
    if (allowTest && testChunkSize) {
      res.setHeader('x-ocr-chunk-size', String(testChunkSize));
    }

    try {
      const ocrResult = await processFileNoteOcr(noteId, userId, testSimulateMissingKey, testChunkSize ? { chunkSize: testChunkSize } : undefined);
      if (!ocrResult.success) {
        if (ocrResult.code === 'OCR_DAILY_LIMIT') {
          res.status(429).json({
            error: AI_COPY.LIMIT_TITLE,
            message: AI_COPY.LIMIT_MESSAGE,
            code: 'OCR_DAILY_LIMIT',
            used: ocrResult.used,
            limit: ocrResult.limit,
          });
          return;
        }
        if (ocrResult.code === 'AI_NOT_CONFIGURED') {
          res.status(503).json({ error: 'AI_NOT_CONFIGURED', message: 'AI service not configured' });
          return;
        }
        res.status(500).json({
          error: ocrResult.code || 'AI_ERROR',
          message: ocrResult.message || AI_COPY.ERROR_MESSAGE,
        });
        return;
      }
      res.status(200).json({ success: true, note: ocrResult.note, status: ocrResult.status });
    } catch (procErr: any) {
      if (procErr.code === 'OCR_DAILY_LIMIT') {
        res.status(429).json({
          error: AI_COPY.LIMIT_TITLE,
          message: AI_COPY.LIMIT_MESSAGE,
          code: 'OCR_DAILY_LIMIT',
          used: procErr.used,
          limit: procErr.limit,
        });
        return;
      }
      if (procErr.code === 'AI_NOT_CONFIGURED') {
        res.status(503).json({ error: 'AI_NOT_CONFIGURED', message: 'AI service not configured' });
        return;
      }
      res.status(500).json({
        error: procErr.code || 'AI_ERROR',
        message: 'Something went wrong, try again',
      });
    }
  } catch (err: any) {
    if (err.code === 'OCR_DAILY_LIMIT') {
      res.status(429).json({
        error: AI_COPY.LIMIT_TITLE,
        message: AI_COPY.LIMIT_MESSAGE,
        code: 'OCR_DAILY_LIMIT',
        used: err.used,
        limit: err.limit,
      });
      return;
    }
    console.error('Error in POST /api/notes/:id/read:', err.name || 'Error');
    res.status(500).json({ error: 'AI_ERROR', message: 'Failed to read note' });
  }
});

// --------------------------------------------------------------------------
// 9. PUT /api/notes/:id/text and PUT /api/notes/:id
// Edits note text (typed notes and recognized file notes)
// --------------------------------------------------------------------------
async function handleUpdateNoteText(req: Request, res: Response): Promise<void> {
  try {
    const userId = req.user!.id;
    const noteId = req.params.id;
    const { body } = req.body || {};

    if (typeof body !== 'string' || !body.trim()) {
      res.status(400).json({ error: 'INVALID_INPUT', message: 'Note body is required' });
      return;
    }

    const noteRes = await pool.query(
      `SELECT id, user_id, node_id, enrollment_id, kind, ocr_status, deleted_at, version
       FROM notes WHERE id = $1`,
      [noteId]
    );

    if (noteRes.rows.length === 0) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Note not found' });
      return;
    }

    const note = noteRes.rows[0];
    if (note.user_id !== userId || note.deleted_at !== null) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Note not found' });
      return;
    }

    const maxAllowedChars = note.kind === 'file' ? MAX_RECOGNIZED_TEXT_CHARS : MAX_NOTE_BODY_CHARS;
    if (body.length > maxAllowedChars) {
      res.status(400).json({
        error: 'BODY_TOO_LONG',
        message: `Note text exceeds maximum allowed length of ${maxAllowedChars} characters`,
      });
      return;
    }

    const nodeCheck = await verifyActiveEnrollmentNode(userId, note.node_id);
    if (!nodeCheck) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Node not found or not in active enrollment' });
      return;
    }

    // File note edit rule: only editable when ocr_status is read or partial
    if (note.kind === 'file') {
      if (note.ocr_status !== 'read' && note.ocr_status !== 'partial') {
        res.status(400).json({
          error: 'NOT_EDITABLE',
          code: 'NOT_EDITABLE',
          message: 'File note recognized text cannot be edited in current state',
        });
        return;
      }
    }

    const updateRes = await pool.query(
      `UPDATE notes
       SET body = $1, version = version + 1, updated_at = now()
       WHERE id = $2 AND user_id = $3
       RETURNING id, user_id, enrollment_id, node_id, kind, body, file_original_name, file_mime,
                 file_size_bytes, ocr_status, ocr_unread, ocr_engine, ocr_error_code, pages_done, pages_total,
                 ocr_at, version, created_at, updated_at`,
      [body.trim(), noteId, userId]
    );

    res.status(200).json({
      success: true,
      note: updateRes.rows[0],
    });
  } catch (err: any) {
    console.error('Error in PUT /api/notes/:id:', err.name || 'Error');
    res.status(500).json({ error: 'SAVE_ERROR', message: 'Failed to update note' });
  }
}

notesRouter.put('/:id/text', requireAuth, handleUpdateNoteText);
notesRouter.put('/:id', requireAuth, handleUpdateNoteText);

