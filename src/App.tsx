import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu } from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuditAndSettings } from './components/AuditAndSettings';
import { AuthScreen } from './components/AuthScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ReportsPanel } from './components/ReportsPanel';
import { AdminRoute, Sidebar } from './components/Sidebar';
import { StudentManagement } from './components/StudentManagement';
import { SubjectWorkspace } from './components/SubjectWorkspace';
import { TeacherManagement } from './components/TeacherManagement';
import { resolveUserSemesterId } from './data/subjectTemplates';
import {
  deleteCloudFileApi,
  fetchBootstrapData,
  importStudentsApi,
  isFirebaseSessionActive,
  isGoogleSignInInProgress,
  saveMarksApi,
  saveQuestionPaperApi,
  saveSettingsApi,
  saveStudentApi,
  saveSubjectConfigApi,
  saveTeacherApi,
  setAuthToken,
  setFirebaseSessionUser,
  signOutAll,
  uploadCloudFileApi,
} from './services/apiClient';
import { computeSubjectAttainment } from './services/attainmentEngine';
import {
  listenFirebaseAuthState,
  resolveFirebaseUserProfile,
  subscribeFirestoreCore,
  subscribeFirestoreSubjectDetails,
} from './services/firestoreWorkspaceService';
import { logError } from './services/logger';
import {
  AttainmentCalculationResult,
  AuditLogEntry,
  QuestionPaper,
  StorageFileCategory,
  StorageFileRecord,
  Student,
  StudentMarkRecord,
  SubjectConfig,
  SystemSettings,
  UserProfile,
} from './types/academic';

function AppShell() {
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [loadingData, setLoadingData] = useState(false);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [subjects, setSubjects] = useState<SubjectConfig[]>([]);
  const [teachers, setTeachers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [storageFiles, setStorageFiles] = useState<StorageFileRecord[]>([]);

  const [questionPapersBySubject, setQuestionPapersBySubject] = useState<
    Record<string, QuestionPaper[]>
  >({});
  const [marksBySubject, setMarksBySubject] = useState<Record<string, StudentMarkRecord[]>>({});

  const [activeRoute, setActiveRoute] = useState<AdminRoute>('overview');
  const [activeSubjectId, setActiveSubjectId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingData(true);
    try {
      const data = await fetchBootstrapData();
      const safeSubjects = Array.isArray(data.subjects) ? data.subjects : [];
      const safeStudents = Array.isArray(data.students) ? data.students : [];
      const safeAssigned = Array.isArray(data.user.assignedSubjectIds)
        ? data.user.assignedSubjectIds
        : [];

      setUserProfile({ ...data.user, assignedSubjectIds: safeAssigned });
      setSettings(data.settings);
      setStudents(safeStudents);
      setSubjects(safeSubjects);
      setQuestionPapersBySubject(data.questionPapersBySubject ?? {});
      setMarksBySubject(data.marksBySubject ?? {});
      setTeachers(Array.isArray(data.users) ? data.users : []);
      setAuditLogs(Array.isArray(data.auditLogs) ? data.auditLogs : []);
      setStorageFiles(Array.isArray(data.storageFiles) ? data.storageFiles : []);

      if (data.user.role === 'TEACHER') {
        const defaultSub = safeAssigned[0] || safeSubjects[0]?.id || null;
        setActiveSubjectId((prev) => prev || defaultSub);
      } else if (safeSubjects.length > 0) {
        setActiveSubjectId((prev) => prev || safeSubjects[0].id);
      }
    } finally {
      setLoadingData(false);
    }
  }, []);

  const handleAuthenticated = useCallback(
    async (profile: UserProfile) => {
      setAuthError(null);
      const safeAssigned = Array.isArray(profile.assignedSubjectIds)
        ? profile.assignedSubjectIds
        : [];
      setUserProfile({ ...profile, assignedSubjectIds: safeAssigned });
      setActiveRoute('overview');
      setActiveSubjectId(safeAssigned[0] || null);
      setLoadingData(true);
      try {
        await loadWorkspaceData();
      } catch (err) {
        logError('Workspace', 'Failed to load workspace bootstrap data.', err);
        setAuthError(err instanceof Error ? err.message : 'Unable to load workspace data.');
        setUserProfile(null);
        setAuthToken(null);
        setLoadingData(false);
      }
    },
    [loadWorkspaceData]
  );

  // Restore verified Firebase Google session on page refresh
  useEffect(() => {
    const unsub = listenFirebaseAuthState((fbUser) => {
      if (!fbUser) return;
      if (isGoogleSignInInProgress() || isFirebaseSessionActive()) return;

      void resolveFirebaseUserProfile(fbUser)
        .then((profile) => {
          setFirebaseSessionUser(profile);
          return handleAuthenticated(profile);
        })
        .catch((err) => {
          logError('AuthRestore', 'Unable to restore Firebase session.', err);
          setFirebaseSessionUser(null);
          setAuthError(err instanceof Error ? err.message : 'Firebase authentication failed.');
        });
    });
    return () => unsub();
  }, [handleAuthenticated]);

  // Real-time Firestore subscriptions for core collections when signed in via Firebase
  useEffect(() => {
    if (!userProfile || !isFirebaseSessionActive()) return;
    return subscribeFirestoreCore(userProfile, {
      onSettings: (next) => setSettings(next),
      onStudents: (list) => setStudents(list),
      onSubjects: (list) => setSubjects(list),
      onStorageFiles: (files) => setStorageFiles(files),
      onAuditLogs:
        userProfile.role === 'ADMIN' ? (logs) => setAuditLogs(logs) : undefined,
    });
  }, [userProfile?.uid, userProfile?.role]);

  // Real-time Firestore subscription for the active subject's question papers & marks
  useEffect(() => {
    if (!userProfile || !activeSubjectId || !isFirebaseSessionActive()) return;
    return subscribeFirestoreSubjectDetails(
      activeSubjectId,
      (qps) => {
        setQuestionPapersBySubject((prev) => ({ ...prev, [activeSubjectId]: qps }));
      },
      (marks) => {
        setMarksBySubject((prev) => ({ ...prev, [activeSubjectId]: marks }));
      }
    );
  }, [userProfile?.uid, activeSubjectId]);

  const handleSignOut = async () => {
    await signOutAll();
    setUserProfile(null);
    setStudents([]);
    setSubjects([]);
    setQuestionPapersBySubject({});
    setMarksBySubject({});
    setTeachers([]);
    setAuditLogs([]);
    setStorageFiles([]);
    setActiveRoute('overview');
    setActiveSubjectId(null);
  };

  // Live deterministic calculations across all loaded subjects
  const calculationsBySubject = useMemo(() => {
    const out: Record<string, AttainmentCalculationResult> = {};
    const safeSubjects = Array.isArray(subjects) ? subjects : [];
    const safeStudents = Array.isArray(students) ? students : [];
    for (const sub of safeSubjects) {
      if (!sub || !sub.id) continue;
      try {
        out[sub.id] = computeSubjectAttainment(
          sub,
          safeStudents,
          questionPapersBySubject?.[sub.id] ?? [],
          marksBySubject?.[sub.id] ?? []
        );
      } catch (err) {
        logError('AttainmentEngine', `Failed attainment calculation for ${sub.id}.`, err);
      }
    }
    return out;
  }, [subjects, students, questionPapersBySubject, marksBySubject]);

  const handleSaveStudent = async (student: Student, isNew: boolean) => {
    const res = await saveStudentApi(student, isNew);
    setStudents(Array.isArray(res.students) ? res.students : []);
    setSubjects(Array.isArray(res.subjects) ? res.subjects : []);
  };

  const handleImportStudents = async (imported: Student[]) => {
    const res = await importStudentsApi(imported);
    setStudents(Array.isArray(res.students) ? res.students : []);
  };

  const handleSaveTeacher = async (params: {
    uid?: string;
    email: string;
    username?: string;
    displayName: string;
    department: string;
    assignedSubjectIds: string[];
    status: 'ACTIVE' | 'INACTIVE';
  }) => {
    const res = await saveTeacherApi(params);
    setTeachers(Array.isArray(res.users) ? res.users : []);
    setSubjects(Array.isArray(res.subjects) ? res.subjects : []);
  };

  const handleSaveSubjectConfig = async (updated: SubjectConfig, summary: string) => {
    const res = await saveSubjectConfigApi(updated, summary);
    setSubjects((prev) => (prev ?? []).map((s) => (s.id === res.subject.id ? res.subject : s)));
  };

  const handleSaveQuestionPaper = async (subjectId: string, qp: QuestionPaper) => {
    const res = await saveQuestionPaperApi(subjectId, qp);
    setQuestionPapersBySubject((prev) => ({ ...prev, [subjectId]: res.questionPapers }));
    setSubjects((prev) => (prev ?? []).map((s) => (s.id === res.subject.id ? res.subject : s)));
  };

  const handleSaveMarks = async (
    subjectId: string,
    records: StudentMarkRecord[],
    summaryDetail: string
  ) => {
    const res = await saveMarksApi(subjectId, records, summaryDetail);
    setMarksBySubject((prev) => ({ ...prev, [subjectId]: res.marks }));
    setSubjects((prev) => (prev ?? []).map((s) => (s.id === res.subject.id ? res.subject : s)));
  };

  const handleSaveSettings = async (next: Omit<SystemSettings, 'id'>) => {
    const res = await saveSettingsApi(next);
    setSettings(res.settings);
  };

  const handleUploadCloudFile = async (params: {
    file: Blob | File;
    fileName: string;
    contentType: string;
    category: StorageFileCategory;
    subjectId?: string | null;
    assessmentId?: string | null;
  }): Promise<StorageFileRecord> => {
    if (!userProfile) {
      throw new Error('Authentication required to upload files.');
    }
    const record = await uploadCloudFileApi({ ...params, user: userProfile });
    setStorageFiles((prev) => [record, ...(prev ?? []).filter((f) => f.id !== record.id)]);
    return record;
  };

  const handleDeleteCloudFile = async (record: StorageFileRecord) => {
    await deleteCloudFileApi(record);
    setStorageFiles((prev) => (prev ?? []).filter((f) => f.id !== record.id));
  };

  if (!userProfile) {
    return (
      <AuthScreen onAuthenticated={handleAuthenticated} externalError={authError} />
    );
  }

  const safeSubjects = Array.isArray(subjects) ? subjects : [];
  const activeSubject = safeSubjects.find((s) => s.id === activeSubjectId) || safeSubjects[0] || null;
  const activeCalc = activeSubject ? calculationsBySubject[activeSubject.id] : undefined;

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex">
      <Sidebar
        user={userProfile}
        subjects={safeSubjects}
        activeRoute={activeRoute}
        activeSubjectId={activeSubjectId}
        onNavigate={(route, subId) => {
          setActiveRoute(route);
          if (subId) setActiveSubjectId(subId);
        }}
        onSignOut={handleSignOut}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Institutional Top Bar */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-700 cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm font-semibold text-slate-800 truncate">
              {settings?.collegeName || 'SEA College of Engineering and Technology'}
              <span className="text-slate-400 mx-2">·</span>
              <span className="text-slate-500 font-normal">
                {settings?.academicYear || '2026-27 (ODD)'}
              </span>
              <span className="text-slate-400 mx-2 hidden md:inline">·</span>
              <span className="text-blue-700 font-semibold hidden md:inline">
                {resolveUserSemesterId(userProfile) === 'SEM7' ? '7th Sem (AI&DS)' : '3rd Sem (Sec D)'}
              </span>
            </div>
          </div>

          <div className="text-xs text-slate-600 shrink-0 hidden sm:block">
            {userProfile.role === 'ADMIN' ? 'Admin – Class Teacher' : 'Subject Teacher'} ·{' '}
            <strong className="text-slate-900">{userProfile.displayName}</strong>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loadingData ? (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse"
                />
              ))}
            </div>
          ) : (
            <>
              {activeRoute === 'overview' && (
                <AdminDashboard
                  user={userProfile}
                  students={students}
                  subjects={safeSubjects}
                  teachers={teachers}
                  onOpenSubject={(id) => {
                    setActiveSubjectId(id);
                    setActiveRoute('subject');
                  }}
                  onNavigateTab={(tab) => setActiveRoute(tab)}
                />
              )}

              {activeRoute === 'subject' && activeSubject && activeCalc && (
                <SubjectWorkspace
                  subject={activeSubject}
                  user={userProfile}
                  settings={settings}
                  students={students}
                  questionPapers={questionPapersBySubject[activeSubject.id] ?? []}
                  marks={marksBySubject[activeSubject.id] ?? []}
                  calc={activeCalc}
                  storageFiles={storageFiles}
                  onSaveConfig={handleSaveSubjectConfig}
                  onSaveQuestionPaper={(qp) => handleSaveQuestionPaper(activeSubject.id, qp)}
                  onSaveMarks={(recs, detail) =>
                    handleSaveMarks(activeSubject.id, recs, detail)
                  }
                  onSaveStudent={handleSaveStudent}
                  onImportStudents={handleImportStudents}
                  onUploadCloudFile={handleUploadCloudFile}
                  onDeleteCloudFile={handleDeleteCloudFile}
                />
              )}

              {activeRoute === 'students' && userProfile.role === 'ADMIN' && (
                <StudentManagement
                  students={students}
                  semesterId={resolveUserSemesterId(userProfile)}
                  isAdmin={true}
                  onSaveStudent={handleSaveStudent}
                  onImportStudents={handleImportStudents}
                  onUploadCloudFile={handleUploadCloudFile}
                />
              )}

              {activeRoute === 'teachers' && userProfile.role === 'ADMIN' && (
                <TeacherManagement
                  subjects={subjects}
                  users={teachers}
                  onSaveTeacher={handleSaveTeacher}
                />
              )}

              {activeRoute === 'reports' && (
                <ReportsPanel
                  subjects={subjects}
                  students={students}
                  settings={settings}
                  calculationsBySubject={calculationsBySubject}
                  marksBySubject={marksBySubject}
                  isAdmin={userProfile.role === 'ADMIN'}
                  user={userProfile}
                  storageFiles={storageFiles}
                  onUploadCloudFile={handleUploadCloudFile}
                  onDeleteCloudFile={handleDeleteCloudFile}
                />
              )}

              {activeRoute === 'audit' && userProfile.role === 'ADMIN' && (
                <AuditAndSettings
                  mode="audit"
                  user={userProfile}
                  settings={settings}
                  auditLogs={auditLogs}
                  students={students}
                  subjects={subjects}
                  storageFiles={storageFiles}
                  onSaveSettings={handleSaveSettings}
                  onUploadCloudFile={handleUploadCloudFile}
                  onDeleteCloudFile={handleDeleteCloudFile}
                />
              )}

              {activeRoute === 'settings' && (
                <AuditAndSettings
                  mode="settings"
                  user={userProfile}
                  settings={settings}
                  auditLogs={auditLogs}
                  students={students}
                  subjects={subjects}
                  storageFiles={storageFiles}
                  onSaveSettings={handleSaveSettings}
                  onUploadCloudFile={handleUploadCloudFile}
                  onDeleteCloudFile={handleDeleteCloudFile}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
