import React, { useCallback, useMemo, useState } from 'react';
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
import {
  fetchBootstrapData,
  importStudentsApi,
  saveMarksApi,
  saveQuestionPaperApi,
  saveSettingsApi,
  saveStudentApi,
  saveSubjectConfigApi,
  saveTeacherApi,
  setAuthToken,
} from './services/apiClient';
import { computeSubjectAttainment } from './services/attainmentEngine';
import {
  AttainmentCalculationResult,
  AuditLogEntry,
  QuestionPaper,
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
      setUserProfile(data.user);
      setSettings(data.settings);
      setStudents(data.students);
      setSubjects(data.subjects);
      setQuestionPapersBySubject(data.questionPapersBySubject);
      setMarksBySubject(data.marksBySubject);
      setTeachers(data.users);
      setAuditLogs(data.auditLogs);

      if (data.user.role === 'TEACHER') {
        const defaultSub =
          data.user.assignedSubjectIds[0] || data.subjects[0]?.id || null;
        setActiveSubjectId((prev) => prev || defaultSub);
      } else if (data.subjects.length > 0) {
        setActiveSubjectId((prev) => prev || data.subjects[0].id);
      }
    } finally {
      setLoadingData(false);
    }
  }, []);

  const handleAuthenticated = async (profile: UserProfile) => {
    setAuthError(null);
    setUserProfile(profile);
    setActiveRoute('overview');
    setActiveSubjectId(profile.assignedSubjectIds[0] || null);
    try {
      await loadWorkspaceData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to load workspace data.');
      setUserProfile(null);
      setAuthToken(null);
    }
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setUserProfile(null);
    setStudents([]);
    setSubjects([]);
    setQuestionPapersBySubject({});
    setMarksBySubject({});
    setTeachers([]);
    setAuditLogs([]);
    setActiveRoute('overview');
    setActiveSubjectId(null);
  };

  // Live deterministic calculations across all loaded subjects
  const calculationsBySubject = useMemo(() => {
    const out: Record<string, AttainmentCalculationResult> = {};
    for (const sub of subjects) {
      out[sub.id] = computeSubjectAttainment(
        sub,
        students,
        questionPapersBySubject[sub.id] ?? [],
        marksBySubject[sub.id] ?? []
      );
    }
    return out;
  }, [subjects, students, questionPapersBySubject, marksBySubject]);

  const handleSaveStudent = async (student: Student, isNew: boolean) => {
    const res = await saveStudentApi(student, isNew);
    setStudents(res.students);
    setSubjects(res.subjects);
  };

  const handleImportStudents = async (imported: Student[]) => {
    const res = await importStudentsApi(imported);
    setStudents(res.students);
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
    setTeachers(res.users);
    setSubjects(res.subjects);
  };

  const handleSaveSubjectConfig = async (updated: SubjectConfig, summary: string) => {
    const res = await saveSubjectConfigApi(updated, summary);
    setSubjects((prev) => prev.map((s) => (s.id === res.subject.id ? res.subject : s)));
  };

  const handleSaveQuestionPaper = async (subjectId: string, qp: QuestionPaper) => {
    const res = await saveQuestionPaperApi(subjectId, qp);
    setQuestionPapersBySubject((prev) => ({ ...prev, [subjectId]: res.questionPapers }));
    setSubjects((prev) => prev.map((s) => (s.id === res.subject.id ? res.subject : s)));
  };

  const handleSaveMarks = async (
    subjectId: string,
    records: StudentMarkRecord[],
    summaryDetail: string
  ) => {
    const res = await saveMarksApi(subjectId, records, summaryDetail);
    setMarksBySubject((prev) => ({ ...prev, [subjectId]: res.marks }));
    setSubjects((prev) => prev.map((s) => (s.id === res.subject.id ? res.subject : s)));
  };

  const handleSaveSettings = async (next: Omit<SystemSettings, 'id'>) => {
    const res = await saveSettingsApi(next);
    setSettings(res.settings);
  };

  if (!userProfile) {
    return (
      <AuthScreen onAuthenticated={handleAuthenticated} externalError={authError} />
    );
  }

  const activeSubject = subjects.find((s) => s.id === activeSubjectId) || subjects[0] || null;

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex">
      <Sidebar
        user={userProfile}
        subjects={subjects}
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
                  subjects={subjects}
                  teachers={teachers}
                  onOpenSubject={(id) => {
                    setActiveSubjectId(id);
                    setActiveRoute('subject');
                  }}
                  onNavigateTab={(tab) => setActiveRoute(tab)}
                />
              )}

              {activeRoute === 'subject' && activeSubject && (
                <SubjectWorkspace
                  subject={activeSubject}
                  user={userProfile}
                  settings={settings}
                  students={students}
                  questionPapers={questionPapersBySubject[activeSubject.id] ?? []}
                  marks={marksBySubject[activeSubject.id] ?? []}
                  calc={calculationsBySubject[activeSubject.id]}
                  onSaveConfig={handleSaveSubjectConfig}
                  onSaveQuestionPaper={(qp) => handleSaveQuestionPaper(activeSubject.id, qp)}
                  onSaveMarks={(recs, detail) =>
                    handleSaveMarks(activeSubject.id, recs, detail)
                  }
                  onSaveStudent={handleSaveStudent}
                  onImportStudents={handleImportStudents}
                />
              )}

              {activeRoute === 'students' && userProfile.role === 'ADMIN' && (
                <StudentManagement
                  students={students}
                  isAdmin={true}
                  onSaveStudent={handleSaveStudent}
                  onImportStudents={handleImportStudents}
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
                  onSaveSettings={handleSaveSettings}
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
                  onSaveSettings={handleSaveSettings}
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
