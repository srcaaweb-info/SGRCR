import multer from 'multer';
import nodemailer from 'nodemailer';
import path from 'path';

export const config = {
  api: {
    bodyParser: false,
  },
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB (Note: Vercel serverless limit is 4.5 MB)
  },
  fileFilter: (_req, file, cb) => {
    const allowedExtensions = ['.pdf', '.doc', '.docx', '.rtf', '.odt'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedExtensions.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only document files (.pdf, .doc, .docx, .rtf, .odt) are accepted.'));
    }
  },
});

function runMiddleware(req: any, res: any, fn: any) {
  return new Promise((resolve, reject) => {
    fn(req, res, (result: any) => {
      if (result instanceof Error) {
        return reject(result);
      }
      return resolve(result);
    });
  });
}

const DEFAULT_EDITORIAL_EMAILS = ['publicationsgrcr@gmail.com'];
const DEFAULT_GOOGLE_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1jh-ympBWU7FixAywyGxFCdb_Uu8tI4k7aEqgMZ20saM/edit?gid=0#gid=0';
const DEFAULT_GOOGLE_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbx3bhKKd2j0Ry6Lg8eddJ426Ku-YOYAsvR9dFLv4M1wrhFa7Gj_cfvsOPrkMZ0vS8c/exec';

function escapeHtml(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function sanitizeHeaderText(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[\r\n"]/g, ' ').trim();
}

const FIREBASE_CONFIG = {
  apiKey: process.env.FIREBASE_API_KEY || 'AIzaSyBfdzh578DqQU017zioGBDcHoV5SVBSN1s',
  projectId: process.env.FIREBASE_PROJECT_ID || 'submit-manuscript-sgrcr',
  databaseId: process.env.FIREBASE_DATABASE_ID || '(default)',
};

async function saveToFirestore(docId: string, data: any): Promise<{ saved: boolean; reason?: string }> {
  try {
    if (!FIREBASE_CONFIG.projectId || !FIREBASE_CONFIG.apiKey) {
      return { saved: false, reason: 'Server Firebase env vars not configured' };
    }
    const cleanId = String(docId).trim().slice(0, 64).replace(/[^a-zA-Z0-9_-]/g, '-');
    const docPath = `projects/${FIREBASE_CONFIG.projectId}/databases/${FIREBASE_CONFIG.databaseId}/documents/submissions/${cleanId}`;
    const commitUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/${encodeURIComponent(
      FIREBASE_CONFIG.databaseId
    )}/documents:commit?key=${FIREBASE_CONFIG.apiKey}`;

    // createdAt is included directly in fields (not via updateTransforms) so that
    // Firestore security rules can evaluate `incoming().createdAt is timestamp`.
    const nowIso = new Date().toISOString();

    const fields: Record<string, unknown> = {
      id: { stringValue: cleanId },
      authorName: { stringValue: String(data.authorName || '').trim().slice(0, 200) },
      email: { stringValue: String(data.email || '').trim().toLowerCase().slice(0, 200) },
      affiliation: { stringValue: String(data.affiliation || '').trim().slice(0, 300) },
      articleType: { stringValue: String(data.articleType || 'Original research article').trim().slice(0, 100) },
      title: { stringValue: String(data.title || '').trim().slice(0, 500) },
      timestamp: { stringValue: String(data.timestamp || nowIso).slice(0, 120) },
      status: { stringValue: 'submitted' },
      submittedByUid: { stringValue: 'public' },
      createdAt: { timestampValue: nowIso },
    };
    if (data.coAuthors?.trim()) fields.coAuthors = { stringValue: data.coAuthors.trim().slice(0, 500) };
    if (data.abstract?.trim()) fields.abstract = { stringValue: data.abstract.trim().slice(0, 5000) };
    if (data.keywords?.trim()) fields.keywords = { stringValue: data.keywords.trim().slice(0, 500) };
    if (data.message?.trim()) fields.message = { stringValue: data.message.trim().slice(0, 3000) };
    if (data.fileName?.trim() && data.fileName !== 'None') {
      fields.fileName = { stringValue: data.fileName.trim().slice(0, 300) };
    }
    if (typeof data.fileSize === 'number' && data.fileSize >= 0) {
      fields.fileSize = { integerValue: String(Math.floor(data.fileSize)) };
    }

    const body = {
      writes: [
        {
          currentDocument: { exists: false },
          update: {
            name: docPath,
            fields,
          },
        },
      ],
    };

    const resp = await fetch(commitUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      console.warn('[Vercel Firestore Save Warning]:', resp.status, errText);
      return { saved: false, reason: `HTTP ${resp.status}` };
    }
    return { saved: true };
  } catch (err: any) {
    console.warn('[Vercel Firestore Save Warning]:', err?.message);
    return { saved: false, reason: err?.message };
  }
}

interface GoogleSheetsResult {
  ok: boolean;
  driveFileUrl?: string;
  companyEmailSent?: boolean;
  authorEmailSent?: boolean;
  error?: string;
}

async function forwardToGoogleSheets(
  submission: any,
  file?: any,
  options?: { skipEmails?: boolean }
): Promise<GoogleSheetsResult> {
  const googleScriptUrl = (
    process.env.VITE_GOOGLE_SCRIPT_URL ||
    process.env.GOOGLE_SCRIPT_URL ||
    DEFAULT_GOOGLE_SCRIPT_URL
  ).trim();
  const sheetUrl = (process.env.GOOGLE_SHEET_URL || DEFAULT_GOOGLE_SHEET_URL).trim();

  if (!googleScriptUrl) {
    return { ok: false, error: 'Google Apps Script URL not configured' };
  }

  try {
    const canIncludeBase64 = Boolean(file?.buffer && file.buffer.length <= 25 * 1024 * 1024);
    const payload = {
      spreadsheetUrl: sheetUrl,
      submissionId: submission.id,
      authorName: submission.authorName,
      email: submission.email,
      affiliation: submission.affiliation,
      coAuthors: submission.coAuthors,
      articleType: submission.articleType,
      title: submission.title,
      abstract: submission.abstract,
      keywords: submission.keywords,
      manuscriptLink: submission.manuscriptLink || '',
      message: submission.message,
      timestamp: submission.timestamp,
      skipEmails: Boolean(options?.skipEmails),
      fileName: file ? file.originalname : 'None',
      fileData:
        canIncludeBase64 && file
          ? {
              name: file.originalname,
              type: file.mimetype,
              base64: file.buffer.toString('base64'),
            }
          : null,
    };

    const response = await fetch(googleScriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
    });

    const rawText = await response.text();
    if (!response.ok) {
      return { ok: false, error: `Google Apps Script returned HTTP ${response.status}` };
    }

    const trimmed = rawText.trim();
    if (trimmed.startsWith('<!') || trimmed.toLowerCase().startsWith('<html')) {
      return {
        ok: false,
        error:
          'Google Apps Script returned an HTML page instead of JSON. Ensure Web App is deployed with "Execute as: Me" and "Who has access: Anyone".',
      };
    }

    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && parsed.success === false) {
        return { ok: false, error: parsed.error || 'Google Apps Script reported failure' };
      }
      return {
        ok: true,
        driveFileUrl: parsed?.driveFileUrl && parsed.driveFileUrl !== 'none' ? parsed.driveFileUrl : undefined,
        companyEmailSent: Boolean(parsed?.companyEmailSent),
        authorEmailSent: Boolean(parsed?.authorEmailSent),
      };
    } catch {
      return { ok: false, error: 'Unexpected non-JSON response from Google Apps Script' };
    }
  } catch (err: any) {
    console.warn('[Vercel Google Sheets Pipeline Warning]:', err?.message);
    return { ok: false, error: err?.message || 'Could not reach Google Apps Script' };
  }
}

function getEditorialRecipients(): string[] {
  const envRecipients = process.env.EDITORIAL_RECIPIENT_EMAILS;
  if (envRecipients) {
    return envRecipients.split(',').map((e) => e.trim()).filter(Boolean);
  }
  return DEFAULT_EDITORIAL_EMAILS;
}

function getGmailCredentials() {
  const user = (
    process.env.GMAIL_SMTP_USER ||
    process.env.SMTP_USER ||
    process.env.EMAIL_USER ||
    'publicationsgrcr@gmail.com'
  ).trim();
  const rawPass =
    process.env.GMAIL_SMTP_PASS ||
    process.env.GMAIL_APP_PASSWORD ||
    process.env.SMTP_PASS ||
    process.env.EMAIL_PASS ||
    '';
  const pass = rawPass.replace(/\s+/g, '').trim();
  let fromEmail = (process.env.GMAIL_FROM_EMAIL || user || 'publicationsgrcr@gmail.com').trim();
  if (!fromEmail.includes('@')) {
    fromEmail = user;
  }
  return { user, pass, fromEmail, isConfigured: Boolean(user && pass) };
}

function createGmailTransporter() {
  let host = (process.env.GMAIL_SMTP_HOST || 'smtp.gmail.com').trim();
  if (/^\d+$/.test(host)) host = 'smtp.gmail.com';
  let port = Number(process.env.GMAIL_SMTP_PORT || 465);
  if (isNaN(port) || port <= 0) port = 465;
  const secure = process.env.GMAIL_SMTP_SECURE !== 'false' && port === 465;
  const { user, pass } = getGmailCredentials();

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    tls: {
      rejectUnauthorized: false,
    },
  });
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  }

  try {
    await runMiddleware(req, res, upload.single('attachment'));

    const {
      authorName,
      email,
      affiliation,
      coAuthors = '',
      articleType = 'Original research article',
      title,
      abstract = '',
      keywords = '',
      manuscriptLink = '',
      message = '',
      declaration,
    } = req.body || {};

    const file = req.file;

    if (!authorName?.trim() || !email?.trim() || !affiliation?.trim() || !title?.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: Author Name, Email, Affiliation, and Manuscript Title are mandatory.',
      });
    }

    if (declaration !== 'true' && declaration !== true) {
      return res.status(400).json({
        success: false,
        error: 'You must confirm the COPE publication ethics and originality declaration to submit.',
      });
    }

    if (!file && !manuscriptLink?.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Please upload a manuscript file (.docx / .pdf).',
      });
    }

    const year = new Date().getFullYear();
    const randomSuffix = Math.random().toString(36).substring(2, 7).toUpperCase();
    const referenceId = `SGRCR-${year}-${randomSuffix}`;
    const timestamp = new Date().toLocaleString('en-US', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'full',
      timeStyle: 'medium',
    });

    const editorialRecipients = getEditorialRecipients();
    const cleanSheetUrl = (process.env.GOOGLE_SHEET_URL || DEFAULT_GOOGLE_SHEET_URL).trim();

    const safeAuthorName = escapeHtml(authorName);
    const safeEmail = escapeHtml(email);
    const safeAffiliation = escapeHtml(affiliation);
    const safeCoAuthors = escapeHtml(coAuthors);
    const safeTitle = escapeHtml(title);
    const safeArticleType = escapeHtml(articleType);
    const safeAbstract = escapeHtml(abstract);
    const safeKeywords = escapeHtml(keywords);
    const safeManuscriptLink = escapeHtml(manuscriptLink);
    const safeMessage = escapeHtml(message);

    const emailSubject = `[SGRCR Submission Ref: ${referenceId}] ${sanitizeHeaderText(title)} — ${sanitizeHeaderText(authorName)}`;

    const emailHtml = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1f0707; margin: 0; padding: 0; background: #f9f6f5;">
  <div style="max-width: 680px; margin: 24px auto; background: #ffffff; border: 1px solid #e5d8d6; border-radius: 12px; overflow: hidden;">
    <div style="background: #1f0707; color: #ffffff; padding: 28px 32px; border-bottom: 4px solid #a13533;">
      <h1 style="margin: 0; font-size: 20px; color: #ffffff;">SRCAA Global Review of Contemporary Research (SGRCR)</h1>
      <p style="margin: 6px 0 0; font-size: 12px; color: #c97775; font-weight: 600; text-transform: uppercase;">Official Manuscript Submission Dossier · Frequency: Quarterly</p>
    </div>
    <div style="padding: 28px 32px;">
      <div style="display: inline-block; background: #fbeeed; border: 1px solid #f2cfcd; color: #781f1d; padding: 6px 14px; border-radius: 6px; font-weight: 700; font-size: 13px; margin-bottom: 16px;">
        Reference ID: ${referenceId}
      </div>
      <p style="margin-top: 0; color: #581e1d; font-size: 14px;">
        Submitted on <strong>${escapeHtml(timestamp)} (IST)</strong>.
      </p>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 14px;">
        <tr><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb; font-weight: 600; color: #581e1d; width: 34%;">Corresponding Author</td><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb;"><strong>${safeAuthorName}</strong></td></tr>
        <tr><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb; font-weight: 600; color: #581e1d;">Institutional Email</td><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb;"><a href="mailto:${safeEmail}" style="color: #781f1d;">${safeEmail}</a></td></tr>
        <tr><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb; font-weight: 600; color: #581e1d;">Affiliation</td><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb;">${safeAffiliation}</td></tr>
        ${safeCoAuthors ? `<tr><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb; font-weight: 600; color: #581e1d;">Co-Authors</td><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb;">${safeCoAuthors}</td></tr>` : ''}
        <tr><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb; font-weight: 600; color: #581e1d;">Manuscript Title</td><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb;"><strong>${safeTitle}</strong></td></tr>
        <tr><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb; font-weight: 600; color: #581e1d;">Category</td><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb;">${safeArticleType}</td></tr>
        ${safeAbstract ? `<tr><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb; font-weight: 600; color: #581e1d;">Abstract</td><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb;">${safeAbstract.replace(/\n/g, '<br/>')}</td></tr>` : ''}
        ${safeKeywords ? `<tr><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb; font-weight: 600; color: #581e1d;">Keywords</td><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb;">${safeKeywords}</td></tr>` : ''}
        <tr><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb; font-weight: 600; color: #581e1d;">Attached File</td><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb;">${file ? `${escapeHtml(file.originalname)} (${(file.size / (1024 * 1024)).toFixed(2)} MB)` : 'None'}</td></tr>
        ${safeManuscriptLink ? `<tr><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb; font-weight: 600; color: #581e1d;">Manuscript Link</td><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb;"><a href="${safeManuscriptLink}" style="color: #781f1d;">${safeManuscriptLink}</a></td></tr>` : ''}
        ${safeMessage ? `<tr><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb; font-weight: 600; color: #581e1d;">Cover Letter / Remarks</td><td style="padding: 8px 10px; border-bottom: 1px solid #f3eceb;">${safeMessage.replace(/\n/g, '<br/>')}</td></tr>` : ''}
      </table>
    </div>
    <div style="background: #1a0707; color: #cfb6b3; padding: 18px 32px; text-align: center; font-size: 12px;">
      SGRCR Editorial Office — Shakti Research Centre and Academia (SRCAA), Bommanahalli Town, Bengaluru – 560076, Karnataka, India
    </div>
  </div>
</body>
</html>`;

    const emailText = `SRCAA GLOBAL REVIEW OF CONTEMPORARY RESEARCH (SGRCR)
Reference ID: ${referenceId}
Timestamp: ${timestamp}
Corresponding Author: ${authorName} (${email})
Affiliation: ${affiliation}
Co-Authors: ${coAuthors || 'N/A'}
Title: ${title}
Category: ${articleType}
Abstract: ${abstract || 'N/A'}
Keywords: ${keywords || 'N/A'}
Attached File: ${file ? `${file.originalname} (${(file.size / (1024 * 1024)).toFixed(2)} MB)` : 'None'}
${manuscriptLink ? `Manuscript Link: ${manuscriptLink}\n` : ''}Cover Letter / Remarks: ${message || 'None'}`;

    const { user: fromAddress, isConfigured } = getGmailCredentials();
    let smtpDeliveryStatus: 'sent' | 'relayed_apps_script' | 'relayed_formsubmit' | 'simulated_dev' | 'fallback_recorded' =
      'simulated_dev';
    let deliveryMessage = '';
    let smtpCompanySent = false;
    let smtpAuthorSent = false;

    if (isConfigured) {
      try {
        const transporter = createGmailTransporter();
        const mailAttachments = file
          ? [
              {
                filename: file.originalname,
                content: file.buffer,
                contentType: file.mimetype,
              },
            ]
          : [];

        await transporter.sendMail({
          from: `"SGRCR Editorial Secretariat" <${fromAddress}>`,
          to: editorialRecipients.join(', '),
          replyTo: `"${sanitizeHeaderText(authorName)}" <${sanitizeHeaderText(email)}>`,
          subject: emailSubject,
          text: emailText,
          html: emailHtml,
          attachments: mailAttachments,
        });
        smtpCompanySent = true;

        try {
          await transporter.sendMail({
            from: `"SGRCR Editorial Office" <${fromAddress}>`,
            to: sanitizeHeaderText(email),
            subject: `[Receipt Confirmation: ${referenceId}] Manuscript Received — SGRCR`,
            html: `<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #1f0707;">
              <h2 style="color: #781f1d;">Manuscript Submission Received</h2>
              <p>Dear ${safeAuthorName},</p>
              <p>Thank you for submitting your manuscript to <strong>SRCAA Global Review of Contemporary Research (SGRCR)</strong>.</p>
              <p><strong>Reference ID:</strong> ${referenceId}<br/><strong>Title:</strong> ${safeTitle}<br/><strong>Category:</strong> ${safeArticleType}</p>
              <p>Warm regards,<br/><strong>Editorial Secretariat — SGRCR</strong><br/>Shakti Research Centre and Academia (SRCAA), Bengaluru – 560076, Karnataka, India</p>
            </div>`,
          });
          smtpAuthorSent = true;
        } catch (ackErr: any) {
          console.warn('[Vercel Author Ack Email Warning]:', ackErr?.message);
        }

        smtpDeliveryStatus = 'sent';
        deliveryMessage = `Manuscript submission Ref: ${referenceId} has been transmitted via Gmail SMTP.`;
      } catch (smtpErr: any) {
        console.error('[Vercel Gmail SMTP Error]:', smtpErr);
        smtpDeliveryStatus = 'fallback_recorded';
        deliveryMessage = `Manuscript Ref: ${referenceId} logged. Gmail SMTP returned: ${smtpErr?.message || 'Auth error'}.`;
      }
    }

    // Forward record to Google Sheets & Google Drive (and let Apps Script send both-side emails if SMTP didn't)
    const sheetsResult = await forwardToGoogleSheets(
      {
        id: referenceId,
        authorName,
        email,
        affiliation,
        coAuthors,
        articleType,
        title,
        abstract,
        keywords,
        manuscriptLink,
        message,
        timestamp,
      },
      file,
      { skipEmails: smtpCompanySent && smtpAuthorSent }
    );

    const finalCompanyEmailSent = smtpCompanySent || Boolean(sheetsResult.companyEmailSent);
    const finalAuthorEmailSent = smtpAuthorSent || Boolean(sheetsResult.authorEmailSent);

    if (!smtpCompanySent && sheetsResult.companyEmailSent) {
      smtpDeliveryStatus = 'relayed_apps_script';
      deliveryMessage = `Manuscript Ref: ${referenceId} recorded in Google Sheets & Drive and emailed via Google Apps Script.`;
    } else if (!finalCompanyEmailSent) {
      // Last-resort FormSubmit relay to editorial inbox if neither SMTP nor Apps Script sent email
      try {
        const relayResp = await fetch(
          `https://formsubmit.co/ajax/${encodeURIComponent(editorialRecipients[0] || 'publicationsgrcr@gmail.com')}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              _subject: emailSubject,
              _template: 'table',
              Reference_ID: referenceId,
              Submission_Timestamp: timestamp,
              Corresponding_Author: authorName,
              Author_Email: email,
              Affiliation: affiliation,
              Co_Authors: coAuthors || 'None',
              Article_Category: articleType,
              Manuscript_Title: title,
              Abstract: abstract || 'Attached in Manuscript File',
              Keywords: keywords || 'See Manuscript',
              Attached_File_Name: file ? `${file.originalname} (${(file.size / 1024).toFixed(1)} KB)` : 'None',
              Cover_Letter_Remarks: message || 'None',
            }),
          }
        );
        if (relayResp.ok) {
          smtpDeliveryStatus = 'relayed_formsubmit';
          deliveryMessage = `Manuscript Ref: ${referenceId} relayed to ${editorialRecipients[0]}. Configure GMAIL_SMTP_PASS or redeploy Google Apps Script for direct both-side emails.`;
        }
      } catch {
        // Non-blocking
      }
      if (!deliveryMessage) {
        deliveryMessage = `Manuscript Ref: ${referenceId} registered. Configure GMAIL_SMTP_PASS or redeploy Google Apps Script for email delivery.`;
      }
    }

    // Save record to Firebase Firestore
    const firestoreResult = await saveToFirestore(referenceId, {
      authorName,
      email,
      affiliation,
      coAuthors,
      articleType,
      title,
      abstract,
      keywords,
      message,
      fileName: file ? file.originalname : 'None',
      fileSize: file ? file.size : 0,
      timestamp,
    });

    return res.status(200).json({
      success: true,
      referenceId,
      timestamp,
      provider: 'gmail',
      smtpStatus: smtpDeliveryStatus,
      gmailConfigured: isConfigured,
      message: deliveryMessage,
      editorialInboxes: editorialRecipients,
      googleSheetUrl: cleanSheetUrl,
      pipelines: {
        email: {
          companySent: finalCompanyEmailSent,
          authorSent: finalAuthorEmailSent,
          via: smtpCompanySent ? 'gmail_smtp' : sheetsResult.companyEmailSent ? 'google_apps_script' : smtpDeliveryStatus,
        },
        googleSheets: {
          ok: sheetsResult.ok,
          driveFileUrl: sheetsResult.driveFileUrl || null,
          error: sheetsResult.error || null,
        },
        firestoreSaved: firestoreResult.saved,
      },
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      error: error.message || 'An error occurred while processing your manuscript submission.',
    });
  }
}
