import { Router, Request, Response } from 'express';
import busboy from 'busboy';
import { pool } from '../database/db.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { PROFILE_COMPLETION_XP } from '@smaran/shared';

export const profileRouter = Router();

export interface ProfileChecklist {
  photo_avatar: boolean;
  full_name: boolean;
  class_grade: boolean;
  exam_target: boolean;
  target_exam_date: boolean;
  daily_goal: boolean;
  study_pack: boolean;
  focus_session: boolean;
}

// In-memory rate limiter for avatar uploads (10 uploads per min per user)
const avatarUploadRateLimitMap = new Map<string, { count: number; resetAt: number }>();
function checkAvatarUploadRateLimit(userId: string): boolean {
  const now = Date.now();
  const entry = avatarUploadRateLimitMap.get(userId);
  if (!entry || now > entry.resetAt) {
    avatarUploadRateLimitMap.set(userId, { count: 1, resetAt: now + 60000 });
    return true;
  }
  if (entry.count >= 10) {
    return false;
  }
  entry.count++;
  return true;
}

/**
 * Validate image buffer and detect magic bytes.
 * Rejects SVG, corrupted files, and formats other than PNG, JPEG, or WebP.
 */
function detectImageMagicBytes(buffer: Buffer): { mime: string; format: 'png' | 'jpeg' | 'webp' } | null {
  if (!buffer || buffer.length < 12) return null;

  // Scan first 512 bytes for SVG markers
  const headerStr = buffer.slice(0, Math.min(buffer.length, 512)).toString('utf8').toLowerCase();
  if (
    headerStr.includes('<svg') ||
    headerStr.includes('<?xml') ||
    headerStr.includes('<!doctype svg') ||
    headerStr.includes('xmlns="http://www.w3.org/2000/svg"')
  ) {
    return null; // SVG rejected
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', format: 'png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', format: 'jpeg' };
  }

  // WebP: RIFF at 0..3 and WEBP at 8..11
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { mime: 'image/webp', format: 'webp' };
  }

  return null;
}

export async function computeProfileCompletion(userId: string) {
  // 1. Fetch user & profile data
  const userRes = await pool.query<{
    email: string;
    first_name: string | null;
    last_name: string | null;
    class_grade: string | null;
    exam_type: string | null;
    target_exam_date: string | null;
    photo_file_id: string | null;
    avatar_choice: string | null;
    avatar_type: string | null;
    avatar_value: string | null;
    avatar_bg: string | null;
    daily_study_goal_minutes: number | null;
  }>(
    `SELECT 
       u.email,
       COALESCE(p.first_name, '') as first_name,
       COALESCE(p.last_name, '') as last_name,
       COALESCE(p.class_grade, '') as class_grade,
       COALESCE(p.exam_type, '') as exam_type,
       p.target_exam_date::text,
       p.photo_file_id::text,
       p.avatar_choice,
       p.avatar_type,
       p.avatar_value,
       p.avatar_bg,
       p.daily_study_goal_minutes
     FROM users u
     LEFT JOIN user_profiles p ON u.id = p.user_id
     WHERE u.id = $1`,
    [userId]
  );

  const profile = userRes.rows[0] || {
    email: '',
    first_name: '',
    last_name: '',
    class_grade: '',
    exam_type: '',
    target_exam_date: null,
    photo_file_id: null,
    avatar_choice: null,
    avatar_type: null,
    avatar_value: null,
    avatar_bg: null,
    daily_study_goal_minutes: null,
  };

  // 2. Query study packs generated count
  const packRes = await pool.query<{ count: string }>(
    `SELECT count(*)::int as count FROM study_packs WHERE user_id = $1`,
    [userId]
  );
  const packCount = parseInt(packRes.rows[0]?.count || '0', 10);

  // 3. Query completed focus sessions count
  const focusRes = await pool.query<{ count: string }>(
    `SELECT count(*)::int as count 
     FROM focus_sessions 
     WHERE user_id = $1 AND (completed = true OR COALESCE(seconds_focused, duration_seconds, actual_seconds, 0) > 0)`,
    [userId]
  );
  const focusCount = parseInt(focusRes.rows[0]?.count || '0', 10);

  // 4. Check the 8 items
  // FIX: photo_avatar is done ONLY when an avatar is explicitly chosen ('photo', 'emoji', 'preset', or legacy avatar_choice).
  // A new user is NOT complete on the avatar item by default.
  const items: ProfileChecklist = {
    photo_avatar: Boolean(
      (profile.avatar_type && ['photo', 'emoji', 'preset'].includes(profile.avatar_type)) ||
      (profile.avatar_choice && profile.avatar_choice.trim().length > 0)
    ),
    full_name: Boolean(
      profile.first_name &&
      profile.first_name.trim().length > 0 &&
      profile.last_name &&
      profile.last_name.trim().length > 0
    ),
    class_grade: Boolean(profile.class_grade && profile.class_grade.trim().length > 0),
    exam_target: Boolean(profile.exam_type && profile.exam_type.trim().length > 0),
    target_exam_date: Boolean(profile.target_exam_date),
    daily_goal: Boolean(profile.daily_study_goal_minutes && profile.daily_study_goal_minutes > 0),
    study_pack: packCount > 0,
    focus_session: focusCount > 0,
  };

  const checklistKeys = Object.keys(items) as (keyof ProfileChecklist)[];
  const completedCount = checklistKeys.filter((k) => items[k]).length;
  const percentage = Math.round((completedCount / checklistKeys.length) * 100);

  // 5. If 100% complete, award 50 XP idempotently with event_key = 'profile_completion_100'
  let awardedXp = false;
  if (percentage === 100) {
    const existingXp = await pool.query(
      `SELECT id FROM xp_events WHERE user_id = $1 AND event_key = 'profile_completion_100'`,
      [userId]
    );
    if (existingXp.rows.length === 0) {
      await pool.query(
        `INSERT INTO xp_events (user_id, points, xp_amount, reason, event_key)
         VALUES ($1, $2, $2, 'Profile Completion 100%', 'profile_completion_100')`,
        [userId, PROFILE_COMPLETION_XP]
      );
      awardedXp = true;
    }
  }

  // Days to target exam calculation
  let daysRemaining: number | null = null;
  if (profile.target_exam_date) {
    const targetD = new Date(profile.target_exam_date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffMs = targetD.getTime() - today.getTime();
    daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  }

  return {
    percentage,
    completion_pct: percentage,
    completed_count: completedCount,
    total: checklistKeys.length,
    total_count: checklistKeys.length,
    items,
    profile,
    avatar_type: profile.avatar_type || null,
    avatar_value: profile.avatar_value || null,
    avatar_bg: profile.avatar_bg || null,
    exam_target: profile.exam_type || null,
    target_exam_date: profile.target_exam_date || null,
    days_remaining: daysRemaining,
    awarded_100_xp: awardedXp,
    xp_awarded: awardedXp,
  };
}

/**
 * GET /api/user/profile-completion
 * Returns 8-item checklist, completion percentage, target exam details, and 100% XP status.
 */
profileRouter.get('/profile-completion', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  try {
    const data = await computeProfileCompletion(userId);
    res.json(data);
  } catch (err: any) {
    console.error('[ProfileRouter] Profile completion error:', err);
    res.status(500).json({ error: 'Failed to compute profile completion' });
  }
});

/**
 * GET /api/profile/avatar (or /api/user/avatar)
 * Serves avatar info (JSON if requested) or binary photo for the OWNER only.
 * Cache-Control: private, X-Content-Type-Options: nosniff
 */
profileRouter.get('/avatar', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const acceptHeader = (req.headers.accept || '').toLowerCase();
  const format = ((req.query.format as string) || '').toLowerCase();

  try {
    const profileRes = await pool.query(
      `SELECT avatar_type, avatar_value, avatar_bg, avatar_choice FROM user_profiles WHERE user_id = $1`,
      [userId]
    );
    const profile = profileRes.rows[0];

    // If client requested JSON representation
    if (acceptHeader.includes('application/json') || format === 'json') {
      const photoRes = await pool.query(
        `SELECT mime_type, file_size_bytes FROM profile_avatar_photos WHERE user_id = $1`,
        [userId]
      );
      res.json({
        avatar_type: profile?.avatar_type || null,
        avatar_value: profile?.avatar_value || null,
        avatar_bg: profile?.avatar_bg || null,
        has_photo: photoRes.rows.length > 0,
      });
      return;
    }

    // Otherwise serve binary photo for the authenticated owner
    const photoRes = await pool.query(
      `SELECT photo_bytes, mime_type FROM profile_avatar_photos WHERE user_id = $1`,
      [userId]
    );

    if (photoRes.rows.length === 0) {
      res.status(404).json({ error: 'No avatar photo found' });
      return;
    }

    const row = photoRes.rows[0];
    res.setHeader('Content-Type', row.mime_type);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(row.photo_bytes);
  } catch (err: any) {
    console.error('[ProfileRouter] Avatar fetch error:', err);
    res.status(500).json({ error: 'Failed to retrieve avatar' });
  }
});

/**
 * POST /api/profile/avatar (or /api/user/avatar)
 * Saves an emoji or preset avatar choice with optional background color.
 */
profileRouter.post('/avatar', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const { avatar_type, avatar_value, avatar_bg } = req.body;

  if (!avatar_type || !['emoji', 'preset', 'photo'].includes(avatar_type)) {
    res.status(400).json({ error: 'Invalid avatar_type. Must be emoji, preset, or photo.' });
    return;
  }

  if (avatar_type === 'emoji' || avatar_type === 'preset') {
    if (!avatar_value || typeof avatar_value !== 'string' || avatar_value.trim().length === 0) {
      res.status(400).json({ error: `avatar_value required for ${avatar_type} avatar` });
      return;
    }
  } else if (avatar_type === 'photo') {
    const photoCheck = await pool.query(`SELECT 1 FROM profile_avatar_photos WHERE user_id = $1`, [userId]);
    if (photoCheck.rows.length === 0) {
      res.status(400).json({ error: 'No uploaded photo found. Please upload a photo first.' });
      return;
    }
  }

  try {
    await pool.query(
      `INSERT INTO user_profiles (user_id, avatar_type, avatar_value, avatar_bg, avatar_choice)
       VALUES ($1, $2, $3, $4, $3)
       ON CONFLICT (user_id)
       DO UPDATE SET
         avatar_type = $2,
         avatar_value = $3,
         avatar_bg = $4,
         avatar_choice = $3`,
      [userId, avatar_type, avatar_value, avatar_bg || null]
    );

    const completion = await computeProfileCompletion(userId);
    res.json({
      success: true,
      avatar_type,
      avatar_value,
      avatar_bg: avatar_bg || null,
      completion,
    });
  } catch (err: any) {
    console.error('[ProfileRouter] Save avatar error:', err);
    res.status(500).json({ error: 'Failed to update avatar' });
  }
});

/**
 * POST /api/profile/avatar/photo (or /api/profile/avatar/upload)
 * Handles client-cropped photo upload with magic byte inspection and size verification.
 */
profileRouter.post(['/avatar/photo', '/avatar/upload'], requireAuth, async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.id;

  if (!checkAvatarUploadRateLimit(userId)) {
    res.status(429).json({ error: 'Too many avatar upload attempts. Please wait a minute.' });
    return;
  }

  const contentType = (req.headers['content-type'] || '').toLowerCase();

  const handleBuffer = async (buffer: Buffer, claimedMime?: string, filename?: string) => {
    if (!buffer || buffer.length < 12) {
      res.status(400).json({ error: 'File is corrupted or too small' });
      return;
    }

    if (buffer.length > 100 * 1024) {
      res.status(400).json({ error: 'Photo exceeds 100 KB limit' });
      return;
    }

    // Check SVG markers
    const headerStr = buffer.slice(0, Math.min(buffer.length, 512)).toString('utf8').toLowerCase();
    if (
      headerStr.includes('<svg') ||
      headerStr.includes('<?xml') ||
      headerStr.includes('<!doctype svg') ||
      headerStr.includes('xmlns="http://www.w3.org/2000/svg"')
    ) {
      res.status(400).json({ error: 'SVG files are not allowed for avatar photos' });
      return;
    }

    // Detect magic bytes
    const detected = detectImageMagicBytes(buffer);
    if (!detected) {
      res.status(400).json({ error: 'Invalid image format. Only PNG, JPEG, or WebP allowed.' });
      return;
    }

    // Check mismatched extension or MIME type
    const lowerName = (filename || '').toLowerCase();
    const lowerClaimed = (claimedMime || '').toLowerCase();

    if ((lowerName.endsWith('.png') || lowerClaimed === 'image/png') && detected.format !== 'png') {
      res.status(400).json({ error: 'File content does not match PNG extension or MIME type' });
      return;
    }
    if (
      (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg') || lowerClaimed === 'image/jpeg' || lowerClaimed === 'image/jpg') &&
      detected.format !== 'jpeg'
    ) {
      res.status(400).json({ error: 'File content does not match JPEG extension or MIME type' });
      return;
    }
    if ((lowerName.endsWith('.webp') || lowerClaimed === 'image/webp') && detected.format !== 'webp') {
      res.status(400).json({ error: 'File content does not match WebP extension or MIME type' });
      return;
    }

    try {
      await pool.query(
        `INSERT INTO profile_avatar_photos (user_id, photo_bytes, mime_type, file_size_bytes, updated_at)
         VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (user_id)
         DO UPDATE SET photo_bytes = $2, mime_type = $3, file_size_bytes = $4, updated_at = now()`,
        [userId, buffer, detected.mime, buffer.length]
      );

      await pool.query(
        `INSERT INTO user_profiles (user_id, avatar_type, avatar_value, avatar_bg, avatar_choice)
         VALUES ($1, 'photo', '/api/profile/avatar', null, 'photo')
         ON CONFLICT (user_id)
         DO UPDATE SET
           avatar_type = 'photo',
           avatar_value = '/api/profile/avatar',
           avatar_bg = null,
           avatar_choice = 'photo'`,
        [userId]
      );

      const completion = await computeProfileCompletion(userId);
      res.status(200).json({
        success: true,
        avatar_type: 'photo',
        avatar_value: '/api/profile/avatar',
        avatar_bg: null,
        completion,
      });
    } catch (dbErr: any) {
      console.error('[ProfileRouter] DB save error for photo:', dbErr);
      res.status(500).json({ error: 'Failed to save avatar photo' });
    }
  };

  if (contentType.includes('multipart/form-data')) {
    const bb = busboy({
      headers: req.headers,
      limits: { files: 1, fileSize: 10 * 1024 * 1024 },
    });

    let uploadedBuffer: Buffer | null = null;
    let claimedMime = '';
    let filename = '';
    const chunks: Buffer[] = [];

    bb.on('file', (_fieldname, fileStream, info) => {
      claimedMime = info.mimeType || '';
      filename = info.filename || '';
      fileStream.on('data', (data: Buffer) => chunks.push(data));
      fileStream.on('end', () => {
        uploadedBuffer = Buffer.concat(chunks);
      });
    });

    bb.on('finish', async () => {
      if (!uploadedBuffer) {
        res.status(400).json({ error: 'No file uploaded' });
        return;
      }
      await handleBuffer(uploadedBuffer, claimedMime, filename);
    });

    bb.on('error', (err: any) => {
      console.error('Busboy parsing error:', err);
      res.status(400).json({ error: 'Failed to parse file upload stream' });
    });

    req.pipe(bb);
  } else if (contentType.includes('application/json')) {
    const base64Data = req.body.photo_base64 || req.body.photo || req.body.data;
    if (!base64Data || typeof base64Data !== 'string') {
      res.status(400).json({ error: 'Missing photo data in JSON payload' });
      return;
    }
    const cleanBase64 = base64Data.replace(/^data:image\/[a-z]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    await handleBuffer(buffer, req.body.mime_type, req.body.filename);
  } else {
    // Raw binary / octet-stream
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', async () => {
      const buffer = chunks.length > 0 ? Buffer.concat(chunks) : (Buffer.isBuffer(req.body) ? req.body : null);
      if (!buffer) {
        res.status(400).json({ error: 'No image data received' });
        return;
      }
      await handleBuffer(buffer, contentType, req.query.filename as string);
    });
  }
});

/**
 * DELETE /api/profile/avatar (or /api/user/avatar)
 * Removes avatar choice and deletes uploaded photo.
 */
profileRouter.delete('/avatar', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  try {
    await pool.query(
      `UPDATE user_profiles
       SET avatar_type = null, avatar_value = null, avatar_bg = null, avatar_choice = null, photo_file_id = null
       WHERE user_id = $1`,
      [userId]
    );

    await pool.query(`DELETE FROM profile_avatar_photos WHERE user_id = $1`, [userId]);

    const completion = await computeProfileCompletion(userId);
    res.json({
      success: true,
      avatar_type: null,
      avatar_value: null,
      avatar_bg: null,
      completion,
    });
  } catch (err: any) {
    console.error('[ProfileRouter] Delete avatar error:', err);
    res.status(500).json({ error: 'Failed to reset avatar' });
  }
});

/**
 * PUT /api/user/profile
 * Updates profile fields and recalculates completion.
 */
profileRouter.put('/profile', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const {
    first_name,
    last_name,
    class_grade,
    exam_type,
    target_exam_date,
    daily_study_goal_minutes,
    avatar_choice,
    avatar_type,
    avatar_value,
    avatar_bg,
  } = req.body;

  let validatedExamDate: string | null | undefined = undefined;
  if (target_exam_date !== undefined) {
    if (target_exam_date === null || target_exam_date === '') {
      validatedExamDate = null;
    } else {
      const parsedDate = new Date(target_exam_date);
      if (isNaN(parsedDate.getTime())) {
        return res.status(400).json({ error: 'Target exam date is invalid' });
      }
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const targetDay = new Date(parsedDate);
      targetDay.setHours(0, 0, 0, 0);
      if (targetDay.getTime() <= today.getTime()) {
        return res.status(400).json({ error: 'Target exam date must be in the future' });
      }
      validatedExamDate = target_exam_date;
    }
  }

  const effectiveAvatarType = avatar_type !== undefined ? avatar_type : (avatar_choice ? 'preset' : null);
  const effectiveAvatarValue = avatar_value !== undefined ? avatar_value : (avatar_choice || null);

  try {
    // Upsert into user_profiles
    await pool.query(
      `INSERT INTO user_profiles (
         user_id, 
         first_name, 
         last_name, 
         class_grade, 
         exam_type, 
         target_exam_date, 
         daily_study_goal_minutes, 
         avatar_choice,
         avatar_type,
         avatar_value,
         avatar_bg
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $10, $11, $12)
       ON CONFLICT (user_id)
       DO UPDATE SET
         first_name = COALESCE($2, user_profiles.first_name),
         last_name = COALESCE($3, user_profiles.last_name),
         class_grade = COALESCE($4, user_profiles.class_grade),
         exam_type = COALESCE($5, user_profiles.exam_type),
         target_exam_date = CASE WHEN $9::boolean THEN $6 ELSE user_profiles.target_exam_date END,
         daily_study_goal_minutes = COALESCE($7, user_profiles.daily_study_goal_minutes),
         avatar_choice = COALESCE($8, user_profiles.avatar_choice),
         avatar_type = COALESCE($10, user_profiles.avatar_type),
         avatar_value = COALESCE($11, user_profiles.avatar_value),
         avatar_bg = COALESCE($12, user_profiles.avatar_bg)`,
      [
        userId,
        first_name !== undefined ? first_name : null,
        last_name !== undefined ? last_name : null,
        class_grade !== undefined ? class_grade : null,
        exam_type !== undefined ? exam_type : null,
        validatedExamDate !== undefined ? validatedExamDate : null,
        daily_study_goal_minutes !== undefined ? daily_study_goal_minutes : null,
        avatar_choice !== undefined ? avatar_choice : null,
        validatedExamDate !== undefined,
        effectiveAvatarType !== undefined ? effectiveAvatarType : null,
        effectiveAvatarValue !== undefined ? effectiveAvatarValue : null,
        avatar_bg !== undefined ? avatar_bg : null,
      ]
    );

    const completion = await computeProfileCompletion(userId);
    res.json({
      message: 'Profile updated successfully',
      success: true,
      completion,
      ...completion,
    });
  } catch (err: any) {
    console.error('[ProfileRouter] Profile update error:', err);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});
