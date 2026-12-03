import {
  AuditLogEntry,
  LoginAccountSummary,
  QuestionPaper,
  StorageFileCategory,
  StorageFileRecord,
  Student,
  StudentMarkRecord,
  SubjectConfig,
  SystemSettings,
  UserProfile,
} from '../types/academic';
import { auth } from './firebase';
import {
  deleteFirebaseStorageFile,
  uploadFileToFirebaseStorage,
} from './firebaseStorageService';
import {
  firestoreFetchBootstrapData,
  firestoreImportStudents,
  firestoreSaveMarks,
  firestoreSaveQuestionPaper,
  firestoreSaveSettings,
  firestoreSaveStudent,
  firestoreSaveSubjectConfig,
  firestoreSaveTeacher,
  signInWithGoogleFirebase,
  signOutFirebase,
} from './firestoreWorkspaceService';
import { logError, logInfo, logWarn } from './logger';
import {
  clearStaticSession,
  staticDeleteStorageFile,
  staticFetchBootstrapData,
  staticFetchLoginAccounts,
  staticImportStudents,
  staticLoginWithAccount,
  staticSaveMarks,
  staticSaveQuestionPaper,
  staticSaveSettings,
  staticSaveStorageFile,
  staticSaveStudent,
  staticSaveSubjectConfig,
  staticSaveTeacher,
} from './staticWorkspaceService';

let authToken: string | null = null;
let activeFirebaseUser: UserProfile | null = null;
let googleSignInInFlight = false;
let backendAvailablePromise: Promise<boolean> | null = null;
let loggedRuntimeMode = false;

export function setAuthToken(token: string | null) {
  authToken = token;
  if (!token) {
    activeFirebaseUser = null;
    clearStaticSession();
  }
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setFirebaseSessionUser(user: UserProfile | null) {
  activeFirebaseUser = user;
  if (user) {
    authToken = 'firebase_google_session';
  } else if (authToken === 'firebase_google_session') {
    authToken = null;
  }
}

export function isFirebaseSessionActive(): boolean {
  return Boolean(activeFirebaseUser && auth?.currentUser);
}

export function isGoogleSignInInProgress(): boolean {
  return googleSignInInFlight;
}

export async function signInWithGoogleApi(): Promise<UserProfile> {
  googleSignInInFlight = true;
  try {
    const user = await signInWithGoogleFirebase();
    setFirebaseSessionUser(user);
    logInfo('Auth', 'Signed in via Google Firebase Auth; Cloud Firestore & Storage active.', {
      uid: user.uid,
      role: user.role,
    });
    return user;
  } finally {
    googleSignInInFlight = false;
  }
}

export async function signOutAll(): Promise<void> {
  authToken = null;
  activeFirebaseUser = null;
  clearStaticSession();
  await signOutFirebase().catch((err) => {
    logWarn('Auth', 'Firebase signOut returned warning.', {
      reason: err instanceof Error ? err.message : String(err),
    });
  });
}

class NonJsonResponseError extends Error {
  constructor(url: string, contentType: string) {
    super(`Expected JSON from ${url} but received "${contentType || 'unknown'}".`);
    this.name = 'NonJsonResponseError';
  }
}

async function detectApiBackend(): Promise<boolean> {
  if (!backendAvailablePromise) {
    backendAvailablePromise = (async () => {
      try {
        const res = await fetch('/api/health', {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || !contentType.includes('application/json')) {
          if (!loggedRuntimeMode) {
            loggedRuntimeMode = true;
            logInfo(
              'Runtime',
              'Static hosting environment detected (no Express /api backend). Using browser workspace store + Firebase Cloud Services.',
              {
                healthStatus: res.status,
                contentType: contentType || 'none',
              }
            );
          }
          return false;
        }
        const json = (await res.json().catch(() => null)) as { ok?: boolean } | null;
        const ok = Boolean(json && json.ok === true);
        if (!loggedRuntimeMode) {
          loggedRuntimeMode = true;
          logInfo(
            'Runtime',
            ok
              ? 'Connected to Express /api backend.'
              : 'API health check returned false; using static workspace fallback.'
          );
        }
        return ok;
      } catch (err) {
        if (!loggedRuntimeMode) {
          loggedRuntimeMode = true;
          logWarn('Runtime', 'API health probe failed; activating static workspace store.', {
            reason: err instanceof Error ? err.message : String(err),
          });
        }
        return false;
      }
    })();
  }
  return backendAvailablePromise;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  const res = await fetch(url, { ...options, headers });
  const contentType = (res.headers.get('content-type') || '').toLowerCase();

  if (!contentType.includes('application/json')) {
    if (!res.ok) {
      throw new Error(`Request failed (${res.status}) on ${url}`);
    }
    throw new NonJsonResponseError(url, contentType);
  }

  let data: Record<string, unknown>;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch (parseErr) {
    logError('ApiClient', `Failed to parse JSON response from ${url}.`, parseErr);
    throw new Error(`Invalid JSON payload returned from ${url}.`);
  }

  if (!res.ok) {
    const errMsg = typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

async function withStaticFallback<T>(
  operationName: string,
  remoteCall: () => Promise<T>,
  staticCall: () => T
): Promise<T> {
  const hasBackend = await detectApiBackend();
  if (!hasBackend) {
    return staticCall();
  }
  try {
    return await remoteCall();
  } catch (err) {
    if (err instanceof NonJsonResponseError) {
      logWarn(
        'ApiClient',
        `Non-JSON response during ${operationName}; switching to static workspace store.`,
        {
          operationName,
        }
      );
      backendAvailablePromise = Promise.resolve(false);
      return staticCall();
    }
    logError('ApiClient', `Operation ${operationName} failed.`, err);
    throw err;
  }
}

export async function fetchLoginAccounts(): Promise<LoginAccountSummary[]> {
  return withStaticFallback(
    'fetchLoginAccounts',
    async () => {
      const data = await apiFetch<{ accounts?: LoginAccountSummary[] }>('/api/auth/accounts');
      if (!data || !Array.isArray(data.accounts)) {
        throw new NonJsonResponseError('/api/auth/accounts', 'invalid-accounts-shape');
      }
      return data.accounts;
    },
    () => staticFetchLoginAccounts()
  );
}

export async function loginWithAccount(
  identifier: string
): Promise<{ token: string; user: UserProfile }> {
  activeFirebaseUser = null;
  return withStaticFallback(
    'loginWithAccount',
    async () => {
      const data = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier }),
      });
      if (!data?.user || !data?.token) {
        throw new Error('Malformed sign-in response from server.');
      }
      setAuthToken(data.token);
      return data;
    },
    () => {
      const res = staticLoginWithAccount(identifier);
      authToken = res.token;
      return res;
    }
  );
}

export interface BootstrapPayload {
  user: UserProfile;
  settings: SystemSettings;
  students: Student[];
  subjects: SubjectConfig[];
  questionPapersBySubject: Record<string, QuestionPaper[]>;
  marksBySubject: Record<string, StudentMarkRecord[]>;
  users: UserProfile[];
  auditLogs: AuditLogEntry[];
  storageFiles: StorageFileRecord[];
}

function normalizeBootstrapPayload(data: Partial<BootstrapPayload>): BootstrapPayload {
  if (!data || !data.user || !data.settings) {
    throw new Error('Workspace bootstrap payload is incomplete.');
  }
  return {
    user: {
      ...data.user,
      assignedSubjectIds: Array.isArray(data.user.assignedSubjectIds)
        ? data.user.assignedSubjectIds
        : [],
    },
    settings: data.settings,
    students: Array.isArray(data.students) ? data.students : [],
    subjects: Array.isArray(data.subjects) ? data.subjects : [],
    questionPapersBySubject:
      data.questionPapersBySubject && typeof data.questionPapersBySubject === 'object'
        ? data.questionPapersBySubject
        : {},
    marksBySubject:
      data.marksBySubject && typeof data.marksBySubject === 'object' ? data.marksBySubject : {},
    users: Array.isArray(data.users) ? data.users : [],
    auditLogs: Array.isArray(data.auditLogs) ? data.auditLogs : [],
    storageFiles: Array.isArray(data.storageFiles) ? data.storageFiles : [],
  };
}

export async function fetchBootstrapData(): Promise<BootstrapPayload> {
  if (isFirebaseSessionActive() && activeFirebaseUser) {
    const raw = await firestoreFetchBootstrapData(activeFirebaseUser);
    return normalizeBootstrapPayload(raw);
  }
  const raw = await withStaticFallback(
    'fetchBootstrapData',
    () => apiFetch<BootstrapPayload>('/api/bootstrap'),
    () => staticFetchBootstrapData()
  );
  return normalizeBootstrapPayload(raw);
}

export async function saveMarksApi(
  subjectId: string,
  records: StudentMarkRecord[],
  summaryDetail: string
): Promise<{ marks: StudentMarkRecord[]; subject: SubjectConfig }> {
  if (isFirebaseSessionActive() && activeFirebaseUser) {
    return firestoreSaveMarks(activeFirebaseUser, subjectId, records, summaryDetail);
  }
  return withStaticFallback(
    'saveMarksApi',
    () =>
      apiFetch<{ marks: StudentMarkRecord[]; subject: SubjectConfig }>(
        `/api/subjects/${encodeURIComponent(subjectId)}/marks`,
        {
          method: 'PUT',
          body: JSON.stringify({ records, summaryDetail }),
        }
      ),
    () => staticSaveMarks(subjectId, records, summaryDetail)
  );
}

export async function saveQuestionPaperApi(
  subjectId: string,
  qp: QuestionPaper
): Promise<{ questionPapers: QuestionPaper[]; subject: SubjectConfig }> {
  if (isFirebaseSessionActive() && activeFirebaseUser) {
    return firestoreSaveQuestionPaper(activeFirebaseUser, subjectId, qp);
  }
  return withStaticFallback(
    'saveQuestionPaperApi',
    () =>
      apiFetch<{ questionPapers: QuestionPaper[]; subject: SubjectConfig }>(
        `/api/subjects/${encodeURIComponent(subjectId)}/question-papers/${encodeURIComponent(
          qp.assessmentId
        )}`,
        {
          method: 'PUT',
          body: JSON.stringify(qp),
        }
      ),
    () => staticSaveQuestionPaper(subjectId, qp)
  );
}

export async function saveSubjectConfigApi(
  subject: SubjectConfig,
  summary: string
): Promise<{ subject: SubjectConfig }> {
  if (isFirebaseSessionActive() && activeFirebaseUser) {
    return firestoreSaveSubjectConfig(activeFirebaseUser, subject, summary);
  }
  return withStaticFallback(
    'saveSubjectConfigApi',
    () =>
      apiFetch<{ subject: SubjectConfig }>(`/api/subjects/${encodeURIComponent(subject.id)}`, {
        method: 'PUT',
        body: JSON.stringify({ subject, summary }),
      }),
    () => staticSaveSubjectConfig(subject, summary)
  );
}

export async function saveStudentApi(
  student: Student,
  isNew: boolean
): Promise<{ students: Student[]; subjects: SubjectConfig[] }> {
  if (isFirebaseSessionActive() && activeFirebaseUser) {
    return firestoreSaveStudent(activeFirebaseUser, student, isNew);
  }
  return withStaticFallback(
    'saveStudentApi',
    () =>
      apiFetch<{ students: Student[]; subjects: SubjectConfig[] }>(
        `/api/students/${encodeURIComponent(student.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify({ student, isNew }),
        }
      ),
    () => staticSaveStudent(student, isNew)
  );
}

export async function importStudentsApi(
  students: Student[]
): Promise<{ students: Student[] }> {
  if (isFirebaseSessionActive() && activeFirebaseUser) {
    return firestoreImportStudents(activeFirebaseUser, students);
  }
  return withStaticFallback(
    'importStudentsApi',
    () =>
      apiFetch<{ students: Student[] }>('/api/students/import', {
        method: 'POST',
        body: JSON.stringify({ students }),
      }),
    () => staticImportStudents(students)
  );
}

export async function saveTeacherApi(params: {
  uid?: string;
  email: string;
  username?: string;
  displayName: string;
  department: string;
  assignedSubjectIds: string[];
  status: 'ACTIVE' | 'INACTIVE';
}): Promise<{ users: UserProfile[]; subjects: SubjectConfig[] }> {
  if (isFirebaseSessionActive() && activeFirebaseUser) {
    return firestoreSaveTeacher(activeFirebaseUser, params);
  }
  return withStaticFallback(
    'saveTeacherApi',
    () =>
      apiFetch<{ users: UserProfile[]; subjects: SubjectConfig[] }>('/api/teachers', {
        method: 'POST',
        body: JSON.stringify(params),
      }),
    () => staticSaveTeacher(params)
  );
}

export async function saveSettingsApi(
  settings: Omit<SystemSettings, 'id'>
): Promise<{ settings: SystemSettings }> {
  if (isFirebaseSessionActive() && activeFirebaseUser) {
    return firestoreSaveSettings(activeFirebaseUser, settings);
  }
  return withStaticFallback(
    'saveSettingsApi',
    () =>
      apiFetch<{ settings: SystemSettings }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      }),
    () => staticSaveSettings(settings)
  );
}

export async function uploadCloudFileApi(params: {
  file: Blob | File;
  fileName: string;
  contentType: string;
  category: StorageFileCategory;
  user: UserProfile;
  subjectId?: string | null;
  assessmentId?: string | null;
}): Promise<StorageFileRecord> {
  if (isFirebaseSessionActive() && activeFirebaseUser) {
    return uploadFileToFirebaseStorage(params);
  }
  const hasBackend = await detectApiBackend();
  if (!hasBackend) {
    return staticSaveStorageFile(params);
  }
  throw new Error(
    'Sign in with Google on the login screen to upload files to Firebase Cloud Storage.'
  );
}

export async function deleteCloudFileApi(record: StorageFileRecord): Promise<void> {
  if (isFirebaseSessionActive() && activeFirebaseUser) {
    return deleteFirebaseStorageFile(record);
  }
  const hasBackend = await detectApiBackend();
  if (!hasBackend) {
    staticDeleteStorageFile(record);
    return;
  }
  throw new Error(
    'Sign in with Google on the login screen to delete files from Firebase Cloud Storage.'
  );
}
