import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, BookOpen, Clock, Eye, Lock, Users } from 'lucide-react';
import {
  AttainmentCalculationResult,
  QuestionPaper,
  StorageFileCategory,
  StorageFileRecord,
  Student,
  StudentMarkRecord,
  SubjectConfig,
  SystemSettings,
  UserProfile,
} from '../types/academic';
import { isExcludedAssessment } from '../services/attainmentEngine';
import { AttainmentViews } from './AttainmentViews';
import { MappingMatrixEditor } from './MappingMatrixEditor';
import { MarksEntrySheet } from './MarksEntrySheet';
import { QuestionPaperPanel } from './QuestionPaperPanel';
import { ReportsPanel } from './ReportsPanel';
import { StudentManagement } from './StudentManagement';
import { SubjectConfigPanel } from './SubjectConfigPanel';

type SubjectTab =
  | 'overview'
  | 'students'
  | 'config'
  | 'question-paper'
  | 'co-attainment'
  | 'co-po'
  | 'po-attainment'
  | 'co-pso'
  | 'pso-attainment'
  | 'reports'
  | `asm_${string}`;

interface SubjectWorkspaceProps {
  subject: SubjectConfig;
  user: UserProfile;
  settings: SystemSettings | null;
  students: Student[];
  questionPapers: QuestionPaper[];
  marks: StudentMarkRecord[];
  calc: AttainmentCalculationResult;
  storageFiles?: StorageFileRecord[];
  onSaveConfig: (updated: SubjectConfig, summary: string) => Promise<void>;
  onSaveQuestionPaper: (qp: QuestionPaper) => Promise<void>;
  onSaveMarks: (records: StudentMarkRecord[], summaryDetail: string) => Promise<void>;
  onSaveStudent: (student: Student, isNew: boolean) => Promise<void>;
  onImportStudents: (students: Student[]) => Promise<void>;
  onUploadCloudFile?: (params: {
    file: Blob | File;
    fileName: string;
    contentType: string;
    category: StorageFileCategory;
    subjectId?: string | null;
    assessmentId?: string | null;
  }) => Promise<StorageFileRecord>;
  onDeleteCloudFile?: (record: StorageFileRecord) => Promise<void>;
}

export const SubjectWorkspace: React.FC<SubjectWorkspaceProps> = ({
  subject,
  user,
  settings,
  students,
  questionPapers,
  marks,
  calc,
  storageFiles = [],
  onSaveConfig,
  onSaveQuestionPaper,
  onSaveMarks,
  onSaveStudent,
  onImportStudents,
  onUploadCloudFile,
  onDeleteCloudFile,
}) => {
  const [activeTab, setActiveTab] = useState<SubjectTab>('overview');
  const isAdmin = user.role === 'ADMIN';
  const safeAssessments = useMemo(
    () =>
      (Array.isArray(subject?.assessments) ? subject.assessments : []).filter(
        (a) => !isExcludedAssessment(a)
      ),
    [subject?.assessments]
  );
  const safeQuestionPapers = Array.isArray(questionPapers) ? questionPapers : [];
  const safeAssignedSubjectIds = Array.isArray(user?.assignedSubjectIds)
    ? user.assignedSubjectIds
    : [];
  const canEdit = isAdmin || safeAssignedSubjectIds.includes(subject.id);

  const activeStudentsCount = useMemo(
    () => (Array.isArray(students) ? students : []).filter((s) => s.status === 'ACTIVE').length,
    [students]
  );

  const tabs: Array<{ id: SubjectTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'students', label: 'Student List' },
    { id: 'config', label: 'Setup & COs' },
    ...safeAssessments.map((a) => ({
      id: `asm_${a.id}` as SubjectTab,
      label: a.category === 'PROJECT' ? 'Project CIE' : a.category,
    })),
    { id: 'question-paper', label: 'Question–CO Map' },
    { id: 'co-attainment', label: 'CO Attainment' },
    { id: 'co-po', label: 'CO–PO Matrix' },
    { id: 'po-attainment', label: 'PO Attainment' },
    { id: 'co-pso', label: 'CO–PSO Matrix' },
    { id: 'pso-attainment', label: 'PSO Attainment' },
    { id: 'reports', label: 'Reports' },
  ];

  const activeAsm = activeTab.startsWith('asm_')
    ? safeAssessments.find((a) => `asm_${a.id}` === activeTab)
    : undefined;

  return (
    <motion.div
      key={subject.id}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-5"
    >
      {/* Subject Gradient Header */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0B1F44] via-[#153E82] to-[#0284C7] text-white p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="text-xs font-mono text-cyan-200 mb-1">
              {subject.code} · {subject.semester} · {subject.academicYear} · {subject.credits}{' '}
              Credits · {subject.type}
            </div>
            <h1 className="text-2xl font-bold tracking-tight">{subject.name}</h1>
            <div className="text-xs text-blue-100/90 mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                Faculty:{' '}
                <strong className="text-white">
                  {subject.assignedTeacherName || 'Unassigned'}
                </strong>
              </span>
              <span>·</span>
              <span>
                Students: <strong className="font-mono text-white">{activeStudentsCount}</strong>
              </span>
              <span>·</span>
              <span>
                COs: <strong className="font-mono text-white">{subject.cos.length}</strong>
              </span>
              <span>·</span>
              <span>
                Config: <strong className="font-mono text-white">v{subject.configVersion}</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-col items-start lg:items-end gap-1 text-xs">
            <div className="inline-flex items-center gap-1.5 text-cyan-100">
              <Clock className="w-3.5 h-3.5" />
              <span>
                {subject.lastCalculatedAt
                  ? `Calculated ${new Date(subject.lastCalculatedAt).toLocaleString()}`
                  : 'Pending initial marks'}
              </span>
            </div>
            <div className="text-[11px] text-blue-100/80">
              {canEdit ? 'Editable Workspace' : 'View-Only Access'} · Marks: {calc.marksStatus} · CO:{' '}
              {calc.coStatus} · PO: {calc.poStatus}
            </div>
          </div>
        </div>
      </div>

      {/* View-Only Permission Banner for Other Subjects */}
      {!canEdit && (
        <div className="p-4 rounded-2xl bg-slate-100 border border-slate-300 text-xs text-slate-700 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Eye className="w-4 h-4 text-slate-600 shrink-0" />
            <span>
              <strong>View-Only Access:</strong> You can inspect all marks, question papers,
              CO–PO–PSO auto-mappings, and attainment reports for <strong>{subject.code}</strong>,
              but only the assigned Subject Teacher or Admin can modify marks or configuration.
            </span>
          </div>
          <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-600 shrink-0">
            <Lock className="w-3.5 h-3.5" />
            Read-Only
          </span>
        </div>
      )}

      {/* Subject Warnings */}
      {subject.configWarnings && subject.configWarnings.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Subject Configuration & Verification Notes</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-amber-800">
            {subject.configWarnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Horizontal Scrollable Subject Sub-navigation */}
      <div className="bg-white rounded-2xl border border-slate-200 p-1.5 overflow-x-auto erp-scroll">
        <div className="flex items-center gap-1 min-w-max">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Tab Content */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {calc.assessmentStats.map((stat) => {
              const pctDone =
                stat.totalEligible > 0
                  ? Math.round(((stat.enteredCount + stat.absentCount) / stat.totalEligible) * 100)
                  : 0;
              return (
                <button
                  key={stat.assessmentId}
                  type="button"
                  onClick={() => setActiveTab(`asm_${stat.assessmentId}` as SubjectTab)}
                  className="bg-white rounded-2xl border border-slate-200 p-5 text-left hover:border-blue-400 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-mono font-bold text-blue-700">
                      {stat.category}
                    </span>
                    <span className="text-xs font-mono text-slate-500">{pctDone}%</span>
                  </div>
                  <div className="text-sm font-bold text-slate-900 truncate mb-2">
                    {stat.name}
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mb-2.5">
                    <div
                      className="h-full bg-gradient-to-r from-blue-600 to-teal-500"
                      style={{ width: `${pctDone}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {stat.enteredCount} entered · {stat.absentCount} AB · {stat.pendingCount} NULL
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="flex items-center gap-2 mb-3">
                <BookOpen className="w-4 h-4 text-blue-700" />
                <h3 className="text-base font-bold text-slate-900">
                  Course Outcomes ({subject.cos.length})
                </h3>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {subject.cos.map((co) => (
                  <div key={co.code} className="py-2.5 flex items-start gap-3">
                    <span className="font-mono font-bold text-[#0F2952] shrink-0">{co.code}</span>
                    <span className="text-slate-700">{co.description}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="flex items-center gap-2 mb-3">
                <Users className="w-4 h-4 text-blue-700" />
                <h3 className="text-base font-bold text-slate-900">
                  Attainment Progress Summary
                </h3>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500">Marks Completion</span>
                  <span className="font-semibold text-slate-900">{calc.marksStatus}</span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500">CO Attainment Status</span>
                  <span className="font-semibold text-slate-900">{calc.coStatus}</span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500">PO Attainment Status</span>
                  <span className="font-semibold text-slate-900">{calc.poStatus}</span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500">PSO Attainment Status</span>
                  <span className="font-semibold text-slate-900">{calc.psoStatus}</span>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <span className="text-slate-500">Calculation Gate</span>
                  <span
                    className={`font-semibold text-right ${
                      calc.prerequisiteGate.isMet ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {calc.prerequisiteGate.isMet
                      ? `Unlocked (${calc.prerequisiteGate.requiredLabels.join(' + ')})`
                      : `Locked (Missing ${calc.prerequisiteGate.missingLabels.join(', ') || 'Marks'})`}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500">Students Calculated</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {calc.prerequisiteGate.eligibleStudentsCount} /{' '}
                    {calc.prerequisiteGate.totalActiveStudents}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-500">Final CO Formula</span>
                  <span className="font-mono text-slate-800">{calc.formulaUsed}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'students' && (
        <StudentManagement
          students={students}
          isAdmin={isAdmin}
          onSaveStudent={onSaveStudent}
          onImportStudents={onImportStudents}
        />
      )}

      {activeTab === 'config' && (
        <SubjectConfigPanel
          key={subject.id}
          subject={subject}
          isAdmin={isAdmin}
          readOnly={!canEdit}
          onSaveConfig={onSaveConfig}
        />
      )}

      {activeAsm && (
        <MarksEntrySheet
          subjectCode={subject.code}
          assessment={activeAsm}
          questionPaper={safeQuestionPapers.find((q) => q.assessmentId === activeAsm.id)}
          subjectCos={subject.cos}
          thresholds={subject.thresholds}
          students={students}
          existingMarks={marks}
          actor={user}
          readOnly={!canEdit}
          onSaveMarks={onSaveMarks}
          onSaveQuestionPaper={onSaveQuestionPaper}
        />
      )}

      {activeTab === 'question-paper' && (
        <QuestionPaperPanel
          subject={subject}
          questionPapers={questionPapers}
          readOnly={!canEdit}
          storageFiles={storageFiles}
          onSaveQuestionPaper={onSaveQuestionPaper}
          onUploadCloudFile={onUploadCloudFile}
          onDeleteCloudFile={onDeleteCloudFile}
        />
      )}

      {activeTab === 'co-attainment' && (
        <AttainmentViews subject={subject} calc={calc} view="CO" />
      )}

      {activeTab === 'co-po' && (
        <MappingMatrixEditor
          key={`${subject.id}_PO`}
          subject={subject}
          questionPapers={questionPapers}
          mode="PO"
          readOnly={!canEdit}
          onSaveMatrix={onSaveConfig}
        />
      )}

      {activeTab === 'po-attainment' && (
        <AttainmentViews subject={subject} calc={calc} view="PO" />
      )}

      {activeTab === 'co-pso' && (
        <MappingMatrixEditor
          key={`${subject.id}_PSO`}
          subject={subject}
          questionPapers={questionPapers}
          mode="PSO"
          readOnly={!canEdit}
          onSaveMatrix={onSaveConfig}
        />
      )}

      {activeTab === 'pso-attainment' && (
        <AttainmentViews subject={subject} calc={calc} view="PSO" />
      )}

      {activeTab === 'reports' && (
        <ReportsPanel
          subjects={[subject]}
          students={students}
          settings={settings}
          calculationsBySubject={{ [subject.id]: calc }}
          marksBySubject={{ [subject.id]: marks }}
          isAdmin={false}
          user={user}
          preselectedSubjectId={subject.id}
          storageFiles={storageFiles}
          onUploadCloudFile={onUploadCloudFile}
          onDeleteCloudFile={onDeleteCloudFile}
        />
      )}
    </motion.div>
  );
};
