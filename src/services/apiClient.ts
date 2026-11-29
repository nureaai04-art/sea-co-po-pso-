import {
  AuditLogEntry,
  LoginAccountSummary,
  QuestionPaper,
  Student,
  StudentMarkRecord,
  SubjectConfig,
  SystemSettings,
  UserProfile,
} from '../types/academic';

let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchLoginAccounts(): Promise<LoginAccountSummary[]> {
  const data = await apiFetch<{ accounts: LoginAccountSummary[] }>('/api/auth/accounts');
  return data.accounts;
}

export async function loginWithAccount(
  identifier: string
): Promise<{ token: string; user: UserProfile }> {
  const data = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier }),
  });
  setAuthToken(data.token);
  return data;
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
}

export async function fetchBootstrapData(): Promise<BootstrapPayload> {
  return apiFetch<BootstrapPayload>('/api/bootstrap');
}

export async function saveMarksApi(
  subjectId: string,
  records: StudentMarkRecord[],
  summaryDetail: string
): Promise<{ marks: StudentMarkRecord[]; subject: SubjectConfig }> {
  return apiFetch<{ marks: StudentMarkRecord[]; subject: SubjectConfig }>(
    `/api/subjects/${encodeURIComponent(subjectId)}/marks`,
    {
      method: 'PUT',
      body: JSON.stringify({ records, summaryDetail }),
    }
  );
}

export async function saveQuestionPaperApi(
  subjectId: string,
  qp: QuestionPaper
): Promise<{ questionPapers: QuestionPaper[]; subject: SubjectConfig }> {
  return apiFetch<{ questionPapers: QuestionPaper[]; subject: SubjectConfig }>(
    `/api/subjects/${encodeURIComponent(subjectId)}/question-papers/${encodeURIComponent(
      qp.assessmentId
    )}`,
    {
      method: 'PUT',
      body: JSON.stringify(qp),
    }
  );
}

export async function saveSubjectConfigApi(
  subject: SubjectConfig,
  summary: string
): Promise<{ subject: SubjectConfig }> {
  return apiFetch<{ subject: SubjectConfig }>(
    `/api/subjects/${encodeURIComponent(subject.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify({ subject, summary }),
    }
  );
}

export async function saveStudentApi(
  student: Student,
  isNew: boolean
): Promise<{ students: Student[]; subjects: SubjectConfig[] }> {
  return apiFetch<{ students: Student[]; subjects: SubjectConfig[] }>(
    `/api/students/${encodeURIComponent(student.id)}`,
    {
      method: 'PUT',
      body: JSON.stringify({ student, isNew }),
    }
  );
}

export async function importStudentsApi(
  students: Student[]
): Promise<{ students: Student[] }> {
  return apiFetch<{ students: Student[] }>('/api/students/import', {
    method: 'POST',
    body: JSON.stringify({ students }),
  });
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
  return apiFetch<{ users: UserProfile[]; subjects: SubjectConfig[] }>('/api/teachers', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function saveSettingsApi(
  settings: Omit<SystemSettings, 'id'>
): Promise<{ settings: SystemSettings }> {
  return apiFetch<{ settings: SystemSettings }>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
}
