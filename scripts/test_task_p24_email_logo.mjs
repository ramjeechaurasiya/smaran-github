/**
 * scripts/test_task_p24_email_logo.mjs
 * Verification suite for Task P24 / P24-FIX: Real Product Logo in Emails & Admin Preview
 *
 * Verifies:
 * 1. OTP email html contains <img src="cid:smaran-logo"> and no old text wordmark span
 * 2. OTP email has an attachment with cid smaran-logo, filename ending .png, valid PNG signature, < 60 KB
 * 3. Password reset email has same image cid and valid PNG attachment
 * 4. New login alert email has same image cid and valid PNG attachment
 * 5. No email html contains "http://" or "https://" image src
 * 6. Subjects and key body phrases unchanged
 * 7. Admin preview html contains data:image/png;base64, and does NOT contain "cid:"
 * 8. Plain-text versions do not contain "cid" or "<img"
 * 9. Logo loads from built dist without crashing
 * 10. Email still builds when the logo file is missing (simulated without touching real files)
 *
 * Uses built API in apps/api/dist. Never sends real mail.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const CHECKS = [
  'CHECK_1_OTP_EMAIL_HTML_LOGO',
  'CHECK_2_OTP_EMAIL_ATTACHMENT',
  'CHECK_3_PASSWORD_RESET_HTML_AND_ATTACHMENT',
  'CHECK_4_NEW_LOGIN_ALERT_HTML_AND_ATTACHMENT',
  'CHECK_5_NO_REMOTE_IMAGE_SRCS',
  'CHECK_6_SUBJECTS_AND_BODY_KEY_PHRASES',
  'CHECK_7_ADMIN_PREVIEW_BASE64_AND_NO_CID',
  'CHECK_8_PLAIN_TEXT_NO_CID_OR_IMG',
  'CHECK_9_LOGO_LOADS_FROM_DIST_WITHOUT_CRASHING',
  'CHECK_10_EMAIL_BUILDS_WHEN_LOGO_FILE_MISSING',
];

const results = {};
function pass(name, detail = '') {
  results[name] = { status: 'PASS', detail };
  console.log(`[PASS] ${name}${detail ? ` -> ${detail}` : ''}`);
}

function fail(name, detail = '') {
  results[name] = { status: 'FAIL', detail };
  console.error(`[FAIL] ${name}${detail ? ` -> ${detail}` : ''}`);
}

function isPngBuffer(buf) {
  if (!buf || buf.length < 8) return false;
  return (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  );
}

async function main() {
  console.log('=== TASK P24 / P24-FIX: Real Product Logo in Emails & Admin Preview ===\n');

  let emailService;
  let adminRoutes;

  try {
    emailService = await import('../apps/api/dist/services/email.service.js');
    adminRoutes = await import('../apps/api/dist/routes/admin.routes.js');
  } catch (err) {
    console.error('[SETUP_OR_RUNTIME_ERROR] Failed to import built apps/api/dist modules:', err);
    process.exit(1);
  }

  const {
    buildOtpEmailOptions,
    buildPasswordResetEmailOptions,
    buildNewLoginAlertEmailOptions,
    sendOtpEmail,
    sendPasswordResetEmail,
    sendNewLoginAlertEmail,
    setTransporter,
    setLogoPathCandidates,
    EMAIL_LOGO_CID,
  } = emailService;

  const { adminRouter } = adminRoutes;

  // Set up mock transport to capture sendMail calls without network
  const capturedMails = [];
  const mockTransport = {
    sendMail: async (mailOpts) => {
      capturedMails.push(mailOpts);
      return { messageId: 'mock-test-id' };
    },
  };
  setTransporter(mockTransport);

  try {
    // ------------------------------------------------------------------------
    // 1. OTP Email HTML Logo
    // ------------------------------------------------------------------------
    const otpOpts = buildOtpEmailOptions({
      to: 'student@example.com',
      name: 'Aditi Sharma',
      otp: '654321',
    });

    const otpHasLogoImg = otpOpts.html.includes(`<img src="cid:${EMAIL_LOGO_CID}"`);
    const otpHasAltText = otpOpts.html.includes('alt="Smaran स्मरण"');
    const otpHasNoOldSpan = !otpOpts.html.includes('logo-hindi');

    if (otpHasLogoImg && otpHasAltText && otpHasNoOldSpan) {
      pass('CHECK_1_OTP_EMAIL_HTML_LOGO', 'OTP email contains <img src="cid:smaran-logo"> and no old text wordmark span');
    } else {
      fail(
        'CHECK_1_OTP_EMAIL_HTML_LOGO',
        `hasLogoImg=${otpHasLogoImg}, hasAltText=${otpHasAltText}, hasNoOldSpan=${otpHasNoOldSpan}`
      );
    }

    // ------------------------------------------------------------------------
    // 2. OTP Email Attachment
    // ------------------------------------------------------------------------
    const otpAttachment = otpOpts.attachments?.find((a) => a.cid === EMAIL_LOGO_CID);
    const otpAttachValidFilename = otpAttachment?.filename?.endsWith('.png');
    const otpAttachContent =
      otpAttachment?.content || (otpAttachment?.path ? fs.readFileSync(otpAttachment.path) : null);
    const otpAttachIsPng = isPngBuffer(otpAttachContent);
    const otpAttachSizeOk = otpAttachContent ? otpAttachContent.length < 60 * 1024 : false;

    if (otpAttachment && otpAttachValidFilename && otpAttachIsPng && otpAttachSizeOk) {
      pass(
        'CHECK_2_OTP_EMAIL_ATTACHMENT',
        `Valid PNG attachment found (cid=${otpAttachment.cid}, file=${otpAttachment.filename}, size=${otpAttachContent.length} bytes < 60KB)`
      );
    } else {
      fail(
        'CHECK_2_OTP_EMAIL_ATTACHMENT',
        `found=${!!otpAttachment}, validFilename=${otpAttachValidFilename}, isPng=${otpAttachIsPng}, sizeOk=${otpAttachSizeOk}`
      );
    }

    // ------------------------------------------------------------------------
    // 3. Password Reset HTML and Attachment
    // ------------------------------------------------------------------------
    const pwdOpts = buildPasswordResetEmailOptions({
      to: 'student@example.com',
      name: 'Rohan Verma',
      resetToken: 'test-token-abc',
    });

    const pwdHasLogoImg = pwdOpts.html.includes(`<img src="cid:${EMAIL_LOGO_CID}"`);
    const pwdHasNoOldSpan = !pwdOpts.html.includes('logo-hindi');
    const pwdAttachment = pwdOpts.attachments?.find((a) => a.cid === EMAIL_LOGO_CID);
    const pwdAttachContent =
      pwdAttachment?.content || (pwdAttachment?.path ? fs.readFileSync(pwdAttachment.path) : null);
    const pwdAttachOk =
      pwdAttachment?.filename?.endsWith('.png') && isPngBuffer(pwdAttachContent) && pwdAttachContent.length < 60 * 1024;

    if (pwdHasLogoImg && pwdHasNoOldSpan && pwdAttachOk) {
      pass(
        'CHECK_3_PASSWORD_RESET_HTML_AND_ATTACHMENT',
        `Password reset has <img src="cid:smaran-logo">, no old span, and valid PNG attachment (${pwdAttachContent.length} bytes)`
      );
    } else {
      fail(
        'CHECK_3_PASSWORD_RESET_HTML_AND_ATTACHMENT',
        `hasLogoImg=${pwdHasLogoImg}, hasNoOldSpan=${pwdHasNoOldSpan}, attachOk=${pwdAttachOk}`
      );
    }

    // ------------------------------------------------------------------------
    // 4. New Login Alert HTML and Attachment
    // ------------------------------------------------------------------------
    const loginOpts = buildNewLoginAlertEmailOptions({
      to: 'student@example.com',
      name: 'Pooja Iyer',
      timeIst: '13 Nov 2026, 09:15 AM IST',
      deviceType: 'Laptop',
      browser: 'Chrome 122',
      os: 'Windows 11',
      city: 'Delhi',
      country: 'India',
      ip: '198.51.100.25',
    });

    const loginHasLogoImg = loginOpts.html.includes(`<img src="cid:${EMAIL_LOGO_CID}"`);
    const loginHasNoOldSpan = !loginOpts.html.includes('logo-hindi');
    const loginAttachment = loginOpts.attachments?.find((a) => a.cid === EMAIL_LOGO_CID);
    const loginAttachContent =
      loginAttachment?.content || (loginAttachment?.path ? fs.readFileSync(loginAttachment.path) : null);
    const loginAttachOk =
      loginAttachment?.filename?.endsWith('.png') &&
      isPngBuffer(loginAttachContent) &&
      loginAttachContent.length < 60 * 1024;

    if (loginHasLogoImg && loginHasNoOldSpan && loginAttachOk) {
      pass(
        'CHECK_4_NEW_LOGIN_ALERT_HTML_AND_ATTACHMENT',
        `New login alert has <img src="cid:smaran-logo">, no old span, and valid PNG attachment (${loginAttachContent.length} bytes)`
      );
    } else {
      fail(
        'CHECK_4_NEW_LOGIN_ALERT_HTML_AND_ATTACHMENT',
        `hasLogoImg=${loginHasLogoImg}, hasNoOldSpan=${loginHasNoOldSpan}, attachOk=${loginAttachOk}`
      );
    }

    // Real sender execution through transport seam
    await sendOtpEmail({ to: 'student@example.com', otp: '112233' });
    await sendPasswordResetEmail({ to: 'student@example.com', resetToken: 'tok123' });
    await sendNewLoginAlertEmail({
      to: 'student@example.com',
      timeIst: '13 Nov 2026, 09:15 AM IST',
      deviceType: 'Phone',
      browser: 'Mobile Safari',
      os: 'iOS 17',
      city: 'Bengaluru',
      country: 'India',
      ip: '203.0.113.10',
    });

    if (capturedMails.length !== 3) {
      console.warn(`[WARN] Captured mails count is ${capturedMails.length}, expected 3`);
    }

    // ------------------------------------------------------------------------
    // 5. No Remote Image Sources in Email HTML
    // ------------------------------------------------------------------------
    const allHtmls = [otpOpts.html, pwdOpts.html, loginOpts.html];
    const remoteImgRegex = /<img[^>]+src=["']https?:\/\/[^"']+["']/i;
    const hasRemoteImg = allHtmls.some((h) => remoteImgRegex.test(h));

    if (!hasRemoteImg) {
      pass('CHECK_5_NO_REMOTE_IMAGE_SRCS', 'Zero remote (http:// or https://) image src in email HTMLs');
    } else {
      fail('CHECK_5_NO_REMOTE_IMAGE_SRCS', 'Found remote image src in email HTML');
    }

    // ------------------------------------------------------------------------
    // 6. Subjects and Body Key Phrases
    // ------------------------------------------------------------------------
    const requiredPhrases = [
      { text: otpOpts.html, phrase: 'Verify your email' },
      { text: otpOpts.html, phrase: 'This code will expire in 10 minutes' },
      { text: otpOpts.html, phrase: 'Smaran will never ask for your OTP over phone or WhatsApp.' },
      {
        text: otpOpts.html,
        phrase: 'Built for Indian students preparing for JEE, NEET, Boards, SSC & Banking.',
      },
      { text: pwdOpts.html, phrase: 'Reset your Smaran password' },
      { text: pwdOpts.subject, phrase: 'Reset your Smaran password' },
      { text: loginOpts.html, phrase: 'New login to your Smaran account' },
      { text: loginOpts.html, phrase: "If this wasn't you, secure your account immediately" },
      { text: loginOpts.html, phrase: 'If this was you, you can safely ignore this message.' },
    ];

    const allPhrasesPresent = requiredPhrases.every((item) => item.text.includes(item.phrase));
    if (allPhrasesPresent) {
      pass('CHECK_6_SUBJECTS_AND_BODY_KEY_PHRASES', 'All exact subjects and critical body key phrases unchanged');
    } else {
      const missing = requiredPhrases.filter((item) => !item.text.includes(item.phrase)).map((m) => m.phrase);
      fail('CHECK_6_SUBJECTS_AND_BODY_KEY_PHRASES', `Missing required phrases: ${missing.join('; ')}`);
    }

    // ------------------------------------------------------------------------
    // 7. Admin Preview Base64 and No CID
    // ------------------------------------------------------------------------
    const emailTemplatesRoute = adminRouter.stack.find(
      (layer) => layer.route && layer.route.path === '/email-templates'
    );

    if (!emailTemplatesRoute) {
      fail('CHECK_7_ADMIN_PREVIEW_BASE64_AND_NO_CID', 'Route /email-templates not found in adminRouter stack');
    } else {
      const handler = emailTemplatesRoute.route.stack[emailTemplatesRoute.route.stack.length - 1].handle;
      let previewResult = null;
      const mockRes = {
        json: (data) => {
          previewResult = data;
        },
        status: () => mockRes,
      };

      await handler({}, mockRes);

      const templates = previewResult?.templates || [];
      const has3Templates = templates.length === 3;
      const allHaveBase64Logo = templates.every(
        (t) => t.html && t.html.includes('<img src="data:image/png;base64,')
      );
      const noneHaveCid = templates.every((t) => t.html && !t.html.includes('cid:'));

      if (has3Templates && allHaveBase64Logo && noneHaveCid) {
        pass(
          'CHECK_7_ADMIN_PREVIEW_BASE64_AND_NO_CID',
          'All 3 preview templates contain data:image/png;base64, and zero "cid:"'
        );
      } else {
        fail(
          'CHECK_7_ADMIN_PREVIEW_BASE64_AND_NO_CID',
          `has3=${has3Templates}, allBase64=${allHaveBase64Logo}, noneCid=${noneHaveCid}`
        );
      }
    }

    // ------------------------------------------------------------------------
    // 8. Plain-text versions do not contain "cid" or "<img"
    // ------------------------------------------------------------------------
    const textVersions = [
      otpOpts.text,
      pwdOpts.text,
      loginOpts.text,
    ];

    const textHasCid = textVersions.some((t) => t && t.toLowerCase().includes('cid'));
    const textHasImg = textVersions.some((t) => t && t.includes('<img'));

    if (!textHasCid && !textHasImg) {
      pass('CHECK_8_PLAIN_TEXT_NO_CID_OR_IMG', 'Plain-text versions contain zero "cid" and zero "<img"');
    } else {
      fail('CHECK_8_PLAIN_TEXT_NO_CID_OR_IMG', `textHasCid=${textHasCid}, textHasImg=${textHasImg}`);
    }

    // ------------------------------------------------------------------------
    // 9. Logo loads from built dist without crashing
    // ------------------------------------------------------------------------
    try {
      const distOtpOpts = buildOtpEmailOptions({
        to: 'student@example.com',
        name: 'Test Student',
        otp: '987654',
      });
      const distAttach = distOtpOpts.attachments?.find((a) => a.cid === EMAIL_LOGO_CID);
      const distAttachContent =
        distAttach?.content || (distAttach?.path ? fs.readFileSync(distAttach.path) : null);
      const distValidPng = isPngBuffer(distAttachContent);

      if (distAttach && distValidPng) {
        pass(
          'CHECK_9_LOGO_LOADS_FROM_DIST_WITHOUT_CRASHING',
          `Built dist resolved logo without crashing (cid=${distAttach.cid}, size=${distAttachContent.length} bytes)`
        );
      } else {
        fail('CHECK_9_LOGO_LOADS_FROM_DIST_WITHOUT_CRASHING', 'Attachment missing or not valid PNG');
      }
    } catch (err) {
      fail('CHECK_9_LOGO_LOADS_FROM_DIST_WITHOUT_CRASHING', `Threw error: ${err.message}`);
    }

    // ------------------------------------------------------------------------
    // 10. Email still builds when the logo file is missing
    // ------------------------------------------------------------------------
    try {
      // Simulate missing file via exported test seam without modifying real files
      setLogoPathCandidates(['/nonexistent/test/path/smaran_logo_missing.png']);

      const missingOpts = buildOtpEmailOptions({
        to: 'student@example.com',
        name: 'Fallback Student',
        otp: '123123',
      });

      const missingHasNoAttach = !missingOpts.attachments || missingOpts.attachments.length === 0;
      const missingHasNoImg = !missingOpts.html.includes('<img');
      const missingHasSmaran = missingOpts.html.includes('Smaran');
      const missingHasHindi = missingOpts.html.includes('स्मरण');

      if (missingHasNoAttach && missingHasNoImg && missingHasSmaran && missingHasHindi) {
        pass(
          'CHECK_10_EMAIL_BUILDS_WHEN_LOGO_FILE_MISSING',
          'No throw, no attachment, no <img>, text header contains "Smaran" and "स्मरण"'
        );
      } else {
        fail(
          'CHECK_10_EMAIL_BUILDS_WHEN_LOGO_FILE_MISSING',
          `noAttach=${missingHasNoAttach}, noImg=${missingHasNoImg}, hasSmaran=${missingHasSmaran}, hasHindi=${missingHasHindi}`
        );
      }
    } catch (err) {
      fail('CHECK_10_EMAIL_BUILDS_WHEN_LOGO_FILE_MISSING', `Threw error: ${err.message}`);
    } finally {
      // Restore normal candidate resolution
      setLogoPathCandidates(null);
    }
  } catch (err) {
    console.error('[SETUP_OR_RUNTIME_ERROR]', err);
    process.exit(1);
  } finally {
    // Deterministic teardown
    setTransporter(null);
    setLogoPathCandidates(null);
  }

  // --------------------------------------------------------------------------
  // Summary
  // --------------------------------------------------------------------------
  console.log('\n============================= SUMMARY =============================');
  let passCount = 0;
  CHECKS.forEach((chk) => {
    const res = results[chk];
    const status = res?.status || 'NOT RUN';
    if (status === 'PASS') passCount++;
    console.log(`${chk.padEnd(46)} : ${status}${res?.detail ? ` (${res.detail})` : ''}`);
  });
  console.log('==================================================================');
  console.log(`Passed: ${passCount}/${CHECKS.length}`);

  const allPassed = passCount === CHECKS.length;
  process.exit(allPassed ? 0 : 1);
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
