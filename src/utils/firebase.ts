import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  doc,
  setDoc,
  getDocFromServer,
  serverTimestamp,
  collection,
  getDocs,
  query,
  where,
  orderBy,
  limit,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface FirestoreSubmissionInput {
  id: string;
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
  timestamp: string;
}

function clampString(val: string | undefined, maxLength: number): string {
  return (val || '').trim().slice(0, maxLength);
}

export async function saveSubmissionToFirestore(
  data: FirestoreSubmissionInput
): Promise<void> {
  const cleanId = clampString(data.id, 64).replace(/[^a-zA-Z0-9_-]/g, '-');
  const path = `submissions/${cleanId}`;

  const payload: Record<string, unknown> = {
    id: cleanId,
    authorName: clampString(data.authorName, 200),
    email: clampString(data.email, 200).toLowerCase(),
    affiliation: clampString(data.affiliation, 300),
    articleType: clampString(data.articleType || 'Original research article', 100),
    title: clampString(data.title, 500),
    timestamp: clampString(data.timestamp || new Date().toISOString(), 120),
    status: 'submitted',
    submittedByUid: auth.currentUser?.uid || 'public',
    createdAt: serverTimestamp(),
  };

  if (data.coAuthors?.trim()) payload.coAuthors = clampString(data.coAuthors, 500);
  if (data.abstract?.trim()) payload.abstract = clampString(data.abstract, 5000);
  if (data.keywords?.trim()) payload.keywords = clampString(data.keywords, 500);
  if (data.message?.trim()) payload.message = clampString(data.message, 3000);
  if (data.fileName?.trim()) payload.fileName = clampString(data.fileName, 300);
  if (typeof data.fileSize === 'number' && data.fileSize >= 0) {
    payload.fileSize = data.fileSize;
  }

  try {
    await setDoc(doc(db, 'submissions', cleanId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAuthorSubmissionsFromFirestore(
  email: string,
  isAdminUser = false
): Promise<FirestoreSubmissionInput[]> {
  const path = 'submissions';
  try {
    const colRef = collection(db, path);
    const q = isAdminUser
      ? query(colRef, orderBy('createdAt', 'desc'), limit(100))
      : query(colRef, where('email', '==', email.trim().toLowerCase()), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FirestoreSubmissionInput);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
