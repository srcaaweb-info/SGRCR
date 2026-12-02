import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({ prompt: 'consent' });

// Clean Google Sign-In provider for Author Login Page (profile + email only, no Drive/Sheets scopes)
const authorGoogleProvider = new GoogleAuthProvider();
authorGoogleProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory token cache only (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedUser: User | null = null;

export const DEFAULT_DRIVE_FOLDER_NAME = 'SGRCR Manuscript Submissions';
export const DEFAULT_SPREADSHEET_TITLE = 'SGRCR Manuscript Submission Log';

const TARGETS_STORAGE_KEY = 'sgrcr_workspace_targets';

export interface WorkspaceTargets {
  spreadsheetId: string;
  spreadsheetUrl: string;
  spreadsheetTitle?: string;
  sheetTabName?: string;
  folderId: string;
  folderUrl: string;
  folderName?: string;
}

export interface SubmissionWorkspacePayload {
  referenceId: string;
  timestamp: string;
  deliveryChannel: string;
  authorName: string;
  email: string;
  affiliation: string;
  coAuthors?: string;
  articleType: string;
  title: string;
  abstract?: string;
  keywords?: string;
  message?: string;
  fileName?: string;
  fileSize?: number;
}

export interface WorkspaceLogResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  sheetTabName: string;
  folderId: string;
  folderUrl: string;
  manuscriptFileId?: string;
  manuscriptFileUrl?: string;
  dossierFileId?: string;
  dossierFileUrl?: string;
  updatedRange?: string;
}

export interface SheetLogRow {
  referenceId: string;
  timestamp: string;
  deliveryChannel: string;
  authorName: string;
  email: string;
  affiliation: string;
  coAuthors: string;
  articleType: string;
  title: string;
  abstract: string;
  keywords: string;
  message: string;
  fileName: string;
  fileSize: string;
  driveFileLink: string;
  driveFolderLink: string;
}

export interface DriveFolderFile {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  size?: string;
  createdTime?: string;
}

export const SUBMISSION_SHEET_HEADERS = [
  'Reference ID',
  'Submission Timestamp',
  'Delivery Channel',
  'Corresponding Author',
  'Institutional Email',
  'Affiliation',
  'Co-Authors',
  'Article Category',
  'Manuscript Title',
  'Abstract',
  'Keywords',
  'Cover Letter / Remarks',
  'File Name',
  'File Size',
  'Google Drive File Link',
  'Google Drive Folder Link',
];

export const initAuthorAuth = (onChange: (user: User | null) => void) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    cachedUser = user;
    onChange(user);
  });
};

export const authorGoogleSignIn = async (): Promise<User> => {
  const result = await signInWithPopup(auth, authorGoogleProvider);
  cachedUser = result.user;
  return result.user;
};

export const initWorkspaceAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    cachedUser = user;
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string }> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to obtain Google Workspace access token. Please try signing in again.');
    }
    cachedAccessToken = credential.accessToken;
    cachedUser = result.user;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => cachedAccessToken;
export const getCurrentWorkspaceUser = (): User | null => cachedUser || auth.currentUser;

export const logoutWorkspace = async (): Promise<void> => {
  cachedAccessToken = null;
  cachedUser = null;
  await auth.signOut();
};

export function getStoredWorkspaceTargets(): Partial<WorkspaceTargets> {
  try {
    const raw = localStorage.getItem(TARGETS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function setStoredWorkspaceTargets(targets: Partial<WorkspaceTargets>): void {
  try {
    const current = getStoredWorkspaceTargets();
    localStorage.setItem(TARGETS_STORAGE_KEY, JSON.stringify({ ...current, ...targets }));
    window.dispatchEvent(new CustomEvent('sgrcr-workspace-targets-update'));
  } catch {
    // Ignore storage errors
  }
}

export function clearStoredWorkspaceTargets(): void {
  try {
    localStorage.removeItem(TARGETS_STORAGE_KEY);
    window.dispatchEvent(new CustomEvent('sgrcr-workspace-targets-update'));
  } catch {
    // Ignore
  }
}

async function googleFetch(url: string, accessToken: string, init: RequestInit = {}) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    let errDetail = `Google API error (${res.status})`;
    try {
      const errJson = await res.json();
      errDetail = errJson?.error?.message || errDetail;
    } catch {
      // Ignore parse failure
    }
    if (res.status === 401) {
      cachedAccessToken = null;
      throw new Error('Your Google session expired. Please click "Sign in with Google" to reconnect.');
    }
    throw new Error(errDetail);
  }

  return res.json();
}

function escapeDriveQuery(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Finds or creates the dedicated SGRCR submissions folder in Google Drive.
 */
export async function ensureDriveFolder(
  accessToken: string,
  preferredFolderId?: string
): Promise<{ id: string; name: string; url: string }> {
  const stored = getStoredWorkspaceTargets();
  const candidateId = preferredFolderId?.trim() || stored.folderId;

  if (candidateId) {
    try {
      const existing = await googleFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(candidateId)}?fields=id,name,mimeType,trashed,webViewLink`,
        accessToken
      );
      if (existing?.id && !existing.trashed && existing.mimeType === 'application/vnd.google-apps.folder') {
        const url = existing.webViewLink || `https://drive.google.com/drive/folders/${existing.id}`;
        return { id: existing.id, name: existing.name, url };
      }
    } catch {
      // Fall through to search/create
    }
  }

  // Search for app-created folder by exact name
  const q = `name='${escapeDriveQuery(DEFAULT_DRIVE_FOLDER_NAME)}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const listRes = await googleFetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)&pageSize=5`,
    accessToken
  );

  if (Array.isArray(listRes.files) && listRes.files.length > 0) {
    const f = listRes.files[0];
    const url = f.webViewLink || `https://drive.google.com/drive/folders/${f.id}`;
    return { id: f.id, name: f.name, url };
  }

  // Create new folder
  const created = await googleFetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: DEFAULT_DRIVE_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }
  );

  return {
    id: created.id,
    name: created.name || DEFAULT_DRIVE_FOLDER_NAME,
    url: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
}

/**
 * Fetches spreadsheet metadata (title, URL, and actual first tab name) without assuming "Sheet1".
 */
export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<{ id: string; title: string; url: string; firstSheetTitle: string }> {
  const meta = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`,
    accessToken
  );
  const firstSheetTitle = meta?.sheets?.[0]?.properties?.title || 'Submissions';
  return {
    id: meta.spreadsheetId || spreadsheetId,
    title: meta?.properties?.title || DEFAULT_SPREADSHEET_TITLE,
    url: meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    firstSheetTitle,
  };
}

function escapeSheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

/**
 * Ensures the header row exists on the target tab.
 */
async function ensureSheetHeaders(
  accessToken: string,
  spreadsheetId: string,
  sheetTabName: string
): Promise<void> {
  const headerRange = `${escapeSheetName(sheetTabName)}!A1:P1`;
  const existing = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(headerRange)}`,
    accessToken
  );

  const hasValues = Array.isArray(existing?.values) && existing.values.length > 0 && existing.values[0].length > 0;
  if (!hasValues) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(headerRange)}?valueInputOption=USER_ENTERED`,
      accessToken,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          range: headerRange,
          majorDimension: 'ROWS',
          values: [SUBMISSION_SHEET_HEADERS],
        }),
      }
    );
  }
}

/**
 * Finds or creates the Google Sheet for logging manuscript submissions.
 */
export async function ensureSubmissionSpreadsheet(
  accessToken: string,
  folderId: string,
  preferredSpreadsheetId?: string
): Promise<{ id: string; title: string; url: string; sheetTabName: string }> {
  const stored = getStoredWorkspaceTargets();
  const candidateId = preferredSpreadsheetId?.trim() || stored.spreadsheetId;

  if (candidateId) {
    try {
      const meta = await getSpreadsheetMetadata(accessToken, candidateId);
      await ensureSheetHeaders(accessToken, meta.id, meta.firstSheetTitle);
      return {
        id: meta.id,
        title: meta.title,
        url: meta.url,
        sheetTabName: meta.firstSheetTitle,
      };
    } catch {
      // If user explicitly provided a custom ID and it failed, don't silently swallow
      if (preferredSpreadsheetId?.trim()) {
        throw new Error(
          `Could not access Google Sheet ID "${preferredSpreadsheetId.trim()}". Verify the ID and ensure your signed-in Google account has edit access.`
        );
      }
    }
  }

  // Search for app-created spreadsheet in Drive
  const q = `name='${escapeDriveQuery(DEFAULT_SPREADSHEET_TITLE)}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`;
  const listRes = await googleFetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)&pageSize=5`,
    accessToken
  );

  if (Array.isArray(listRes.files) && listRes.files.length > 0) {
    const existingId = listRes.files[0].id;
    const meta = await getSpreadsheetMetadata(accessToken, existingId);
    await ensureSheetHeaders(accessToken, meta.id, meta.firstSheetTitle);
    return {
      id: meta.id,
      title: meta.title,
      url: meta.url,
      sheetTabName: meta.firstSheetTitle,
    };
  }

  // Create new Spreadsheet with tab "Submissions Log"
  const created = await googleFetch('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      properties: { title: DEFAULT_SPREADSHEET_TITLE },
      sheets: [
        {
          properties: {
            title: 'Submissions Log',
            gridProperties: { frozenRowCount: 1 },
          },
        },
      ],
    }),
  });

  const spreadsheetId = created.spreadsheetId;
  const spreadsheetUrl =
    created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
  const sheetTabName = created?.sheets?.[0]?.properties?.title || 'Submissions Log';

  // Move spreadsheet into the SGRCR submissions folder (best effort)
  try {
    await googleFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?addParents=${encodeURIComponent(folderId)}&fields=id`,
      accessToken,
      { method: 'PATCH' }
    );
  } catch {
    // Non-fatal if parent move fails
  }

  await ensureSheetHeaders(accessToken, spreadsheetId, sheetTabName);

  return {
    id: spreadsheetId,
    title: DEFAULT_SPREADSHEET_TITLE,
    url: spreadsheetUrl,
    sheetTabName,
  };
}

export async function ensureWorkspaceTargets(
  accessToken: string,
  options?: { spreadsheetId?: string; folderId?: string }
): Promise<WorkspaceTargets> {
  const folder = await ensureDriveFolder(accessToken, options?.folderId);
  const sheet = await ensureSubmissionSpreadsheet(accessToken, folder.id, options?.spreadsheetId);

  const targets: WorkspaceTargets = {
    folderId: folder.id,
    folderUrl: folder.url,
    folderName: folder.name,
    spreadsheetId: sheet.id,
    spreadsheetUrl: sheet.url,
    spreadsheetTitle: sheet.title,
    sheetTabName: sheet.sheetTabName,
  };
  setStoredWorkspaceTargets(targets);
  return targets;
}

/**
 * Uploads a File or Blob to Google Drive using multipart/related upload.
 */
async function uploadFileToDrive(
  accessToken: string,
  folderId: string,
  fileName: string,
  content: Blob,
  mimeType: string,
  description?: string
): Promise<{ id: string; name: string; webViewLink: string }> {
  const boundary = '-------sgrcr_drive_boundary_' + Math.random().toString(36).slice(2);
  const metadata = {
    name: fileName,
    parents: [folderId],
    ...(description ? { description } : {}),
  };

  const preamble =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType || 'application/octet-stream'}\r\n\r\n`;
  const closing = `\r\n--${boundary}--`;

  const body = new Blob([preamble, content, closing], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,size',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!res.ok) {
    let msg = `Drive upload failed (${res.status})`;
    try {
      const j = await res.json();
      msg = j?.error?.message || msg;
    } catch {
      // Ignore
    }
    throw new Error(msg);
  }

  const data = await res.json();
  return {
    id: data.id,
    name: data.name || fileName,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}

function formatBytesHuman(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'N/A';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

/**
 * Logs a manuscript submission to Google Drive (manuscript file + dossier log)
 * and appends a structured row to Google Sheets.
 */
export async function logSubmissionToDriveAndSheet(
  accessToken: string,
  submission: SubmissionWorkspacePayload,
  file?: File | Blob | null,
  options?: { spreadsheetId?: string; folderId?: string }
): Promise<WorkspaceLogResult> {
  const targets = await ensureWorkspaceTargets(accessToken, options);

  let manuscriptFileId: string | undefined;
  let manuscriptFileUrl: string | undefined;

  if (file) {
    const safeName = submission.fileName || (file instanceof File ? file.name : 'manuscript.pdf');
    const uploaded = await uploadFileToDrive(
      accessToken,
      targets.folderId,
      `${submission.referenceId}_${safeName}`,
      file,
      file.type || 'application/octet-stream',
      `SGRCR Submission ${submission.referenceId} | Author: ${submission.authorName} (${submission.email}) | Title: ${submission.title}`
    );
    manuscriptFileId = uploaded.id;
    manuscriptFileUrl = uploaded.webViewLink;
  }

  // Always upload a structured Submission Dossier Log (.txt) into Google Drive
  const dossierContent = [
    '================================================================================',
    'SRCAA GLOBAL REVIEW OF CONTEMPORARY RESEARCH (SGRCR)',
    'MANUSCRIPT SUBMISSION LOG DOSSIER',
    '================================================================================',
    `Reference ID:         ${submission.referenceId}`,
    `Timestamp:            ${submission.timestamp}`,
    `Delivery Channel:     ${submission.deliveryChannel}`,
    `Corresponding Author: ${submission.authorName}`,
    `Institutional Email:  ${submission.email}`,
    `Affiliation:          ${submission.affiliation}`,
    `Co-Authors:           ${submission.coAuthors || 'None'}`,
    `Article Category:     ${submission.articleType}`,
    `Manuscript Title:     ${submission.title}`,
    `Keywords:             ${submission.keywords || 'N/A'}`,
    `Attached File:        ${submission.fileName || 'None'} (${formatBytesHuman(submission.fileSize)})`,
    `Drive File Link:      ${manuscriptFileUrl || 'N/A'}`,
    `Drive Folder Link:    ${targets.folderUrl}`,
    `Google Sheet Log:     ${targets.spreadsheetUrl}`,
    '',
    'ABSTRACT:',
    submission.abstract || 'N/A',
    '',
    'COVER LETTER / REMARKS:',
    submission.message || 'None provided',
    '================================================================================',
  ].join('\n');

  const dossierUpload = await uploadFileToDrive(
    accessToken,
    targets.folderId,
    `${submission.referenceId}_Submission_Dossier.txt`,
    new Blob([dossierContent], { type: 'text/plain;charset=utf-8' }),
    'text/plain',
    `Submission log dossier for ${submission.referenceId}`
  );

  // Append row to Google Sheet
  const tabName = targets.sheetTabName || 'Submissions Log';
  const appendRange = `${escapeSheetName(tabName)}!A:P`;
  const rowValues = [
    submission.referenceId,
    submission.timestamp,
    submission.deliveryChannel,
    submission.authorName,
    submission.email,
    submission.affiliation,
    submission.coAuthors || '',
    submission.articleType,
    submission.title,
    submission.abstract || '',
    submission.keywords || '',
    submission.message || '',
    submission.fileName || '',
    formatBytesHuman(submission.fileSize),
    manuscriptFileUrl || dossierUpload.webViewLink,
    targets.folderUrl,
  ];

  const appendRes = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(targets.spreadsheetId)}/values/${encodeURIComponent(appendRange)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        range: appendRange,
        majorDimension: 'ROWS',
        values: [rowValues],
      }),
    }
  );

  return {
    spreadsheetId: targets.spreadsheetId,
    spreadsheetUrl: targets.spreadsheetUrl,
    sheetTabName: tabName,
    folderId: targets.folderId,
    folderUrl: targets.folderUrl,
    manuscriptFileId,
    manuscriptFileUrl,
    dossierFileId: dossierUpload.id,
    dossierFileUrl: dossierUpload.webViewLink,
    updatedRange: appendRes?.updates?.updatedRange,
  };
}

export async function fetchSheetLogRows(
  accessToken: string,
  spreadsheetId: string,
  sheetTabName?: string
): Promise<SheetLogRow[]> {
  let tab = sheetTabName;
  if (!tab) {
    const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
    tab = meta.firstSheetTitle;
  }
  const range = `${escapeSheetName(tab)}!A2:P200`;
  const data = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`,
    accessToken
  );

  const rows: string[][] = Array.isArray(data?.values) ? data.values : [];
  return rows
    .filter((r) => r.length > 0 && r.some((cell) => String(cell).trim() !== ''))
    .map((r) => ({
      referenceId: r[0] || '',
      timestamp: r[1] || '',
      deliveryChannel: r[2] || '',
      authorName: r[3] || '',
      email: r[4] || '',
      affiliation: r[5] || '',
      coAuthors: r[6] || '',
      articleType: r[7] || '',
      title: r[8] || '',
      abstract: r[9] || '',
      keywords: r[10] || '',
      message: r[11] || '',
      fileName: r[12] || '',
      fileSize: r[13] || '',
      driveFileLink: r[14] || '',
      driveFolderLink: r[15] || '',
    }))
    .reverse();
}

export async function fetchDriveFolderFiles(
  accessToken: string,
  folderId: string
): Promise<DriveFolderFile[]> {
  const q = `'${escapeDriveQuery(folderId)}' in parents and trashed=false`;
  const data = await googleFetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&orderBy=createdTime desc&pageSize=50&fields=files(id,name,mimeType,webViewLink,size,createdTime)`,
    accessToken
  );
  return Array.isArray(data?.files) ? data.files : [];
}
