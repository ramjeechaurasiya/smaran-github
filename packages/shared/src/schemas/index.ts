import { z } from 'zod';

export const SignUpSchema = z
  .object({
    firstName: z.string().trim().min(1, 'First name is required').max(50),
    lastName: z.string().trim().min(1, 'Last name is required').max(50),
    email: z.string().trim().email('Invalid email address').toLowerCase(),
    password: z
      .string()
      .min(10, 'Password must be at least 10 characters long')
      .max(128, 'Password cannot exceed 128 characters'),
    confirmPassword: z.string(),
    phone: z.string().trim().max(20).optional().or(z.literal('')),
    classGrade: z.string().trim().optional(),
    examType: z.string().trim().optional(),
    termsConsent: z.literal(true, {
      errorMap: () => ({ message: 'You must agree to the Terms and Privacy Policy' }),
    }),
    turnstileToken: z.string().optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords don't match",
    path: ['confirmPassword'],
  });

export const LoginSchema = z.object({
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
  remember: z.boolean().default(false),
  turnstileToken: z.string().optional(),
});

export const VerifyOtpSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  code: z
    .string()
    .trim()
    .length(6, 'Verification code must be exactly 6 digits')
    .regex(/^\d{6}$/, 'Verification code must contain digits only'),
  turnstileToken: z.string().optional(),
});

export const ResendOtpSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  turnstileToken: z.string().optional(),
});

export const TwoFactorChallengeSchema = z.object({
  challengeId: z.string().uuid(),
  code: z.string().trim().min(6).max(16), // 6-digit TOTP or backup code
});

export const ForgotPasswordRequestSchema = z.object({
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  turnstileToken: z.string().optional(),
});

export const SetNewPasswordSchema = z
  .object({
    token: z.string().min(1, 'Reset token is required'),
    password: z
      .string()
      .min(10, 'Password must be at least 10 characters long')
      .max(128),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords don't match",
    path: ['confirmPassword'],
  });

export const UpdateProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(50).optional(),
  lastName: z.string().trim().min(1).max(50).optional(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  phone: z.string().trim().max(20).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  classGrade: z.string().trim().max(50).optional().nullable(),
  examType: z.string().trim().max(50).optional().nullable(),
  targetExamDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});

export const UpdateSettingsSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']).optional(),
  uiLanguage: z.enum(['en', 'hi']).optional(),
  explainLanguage: z.enum(['en', 'hi', 'hinglish']).optional(),
  remindersEnabled: z.boolean().optional(),
  reminderTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  emailReminders: z.boolean().optional(),
  timezone: z.string().optional(),
});

export const CreateTypedNoteSchema = z.object({
  nodeId: z.string().uuid(),
  noteDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  text: z.string().min(10, 'Note text must contain at least 10 characters'),
});

export const ReportPackItemSchema = z.object({
  packId: z.string().uuid(),
  itemIndex: z.number().int().nonnegative(),
  reason: z.string().trim().min(3, 'Please describe why this item looks wrong'),
});

export const AdminLoginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});

export const AdminTwoFactorSchema = z.object({
  challengeId: z.string().uuid(),
  code: z.string().trim().length(6),
});

export const AdminAddSyllabusNodeSchema = z.object({
  versionId: z.string().uuid(),
  parentId: z.string().uuid().nullable().optional(),
  level: z.enum([
    'exam',
    'board_or_stage',
    'class_or_level',
    'stream',
    'subject',
    'section',
    'chapter',
    'subsection',
    'subtopic',
  ]),
  name: z.string().trim().min(1).max(200),
  sortOrder: z.number().int().default(0),
  textbook: z.string().trim().max(200).optional().nullable(),
  sourceName: z.string().trim().max(200).optional().nullable(),
  sourceType: z.enum(['textbook', 'official syllabus', 'exam notification']).optional().nullable(),
  sourceYear: z.number().int().optional().nullable(),
  verified: z.boolean().default(false),
});

export const AdminUpdateSyllabusTitleSchema = z.object({
  name: z.string().trim().min(1).max(200),
});
