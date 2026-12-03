import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Filter,
  FolderArchive,
  Trash2,
} from 'lucide-react';
import { isExcludedAssessment } from '../services/attainmentEngine';
import {
  buildSubjectPdfBlob,
  buildWorkbookXlsxBlob,
  exportRowsToCsv,
  exportSubjectPdfReport,
  exportWorkbookToXlsx,
} from '../services/exportService';
import {
  AttainmentCalculationResult,
  StorageFileCategory,
  StorageFileRecord,
  Student,
  StudentMarkRecord,
  SubjectConfig,
  SystemSettings,
  UserProfile,
} from '../types/academic';

interface ReportsPanelProps {
  subjects: SubjectConfig[];
  students: Student[];
  settings: SystemSettings | null;
  calculationsBySubject: Record<string, AttainmentCalculationResult>;
  marksBySubject: Record<string, StudentMarkRecord[]>;
  isAdmin: boolean;
  user?: UserProfile;
  preselectedSubjectId?: string | null;
  storageFiles?: StorageFileRecord[];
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

export const ReportsPanel: React.FC<ReportsPanelProps> = ({
  subjects,
  students,
  settings,
  calculationsBySubject,
  marksBySubject,
  isAdmin,
  user,
  preselectedSubjectId,
  storageFiles = [],
  onUploadCloudFile,
  onDeleteCloudFile,
}) => {
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudFeedback, setCloudFeedback] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const safeSubjects = Array.isArray(subjects) ? subjects : [];
  const safeStudents = Array.isArray(students) ? students : [];
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    preselectedSubjectId || safeSubjects[0]?.id || ''
  );
  const [sectionFilter, setSectionFilter] = useState<'ALL' | 'Batch 1' | 'Batch 2'>('ALL');
  const [reportScope, setReportScope] = useState<'SUBJECT' | 'CONSOLIDATED'>(
    preselectedSubjectId ? 'SUBJECT' : isAdmin ? 'CONSOLIDATED' : 'SUBJECT'
  );

  const selectedSubject = safeSubjects.find((s) => s.id === selectedSubjectId) || safeSubjects[0];
  const selectedCalc = selectedSubject ? calculationsBySubject?.[selectedSubject.id] : undefined;
  const selectedMarks = selectedSubject ? marksBySubject?.[selectedSubject.id] ?? [] : [];

  const filteredStudents = useMemo(
    () =>
      safeStudents.filter(
        (s) => s.status === 'ACTIVE' && (sectionFilter === 'ALL' || s.section === sectionFilter)
      ),
    [safeStudents, sectionFilter]
  );

  const buildSubjectWorkbookSheets = () => {
    if (!selectedSubject || !selectedCalc) return [];
    const markMap = new Map(selectedMarks.map((m) => [`${m.studentId}__${m.assessmentId}`, m]));
    return [
      {
        name: 'Student Marks',
        rows: filteredStudents.map((stu) => {
          const row: Record<string, string | number | null> = {
            'Serial No': stu.serialNo,
            USN: stu.usn ?? 'NULL',
            Name: stu.name,
            Batch: stu.section,
          };
          for (const asm of selectedSubject.assessments.filter((a) => !isExcludedAssessment(a))) {
            const rec = markMap.get(`${stu.id}__${asm.id}`);
            if (asm.choiceScheme === 'ANY_2_OF_4') {
              row[`${asm.category} Choice`] =
                rec?.status === 'ABSENT' ? 'ABSENT' : rec?.chosenPair ?? '—';
            }
            if (asm.choiceScheme === 'VTU_5_MODULES_OR') {
              const modChoices = rec?.seeModuleChoices
                ? [1, 2, 3, 4, 5]
                    .map((m) => rec.seeModuleChoices?.[m as 1 | 2 | 3 | 4 | 5])
                    .filter((v): v is number => v !== undefined)
                    .join(',')
                : '';
              row[`${asm.category} Choices`] =
                rec?.status === 'ABSENT' ? 'ABSENT' : modChoices || '—';
            }
            row[`${asm.category} Raw (/${asm.rawMax})`] =
              rec?.status === 'ABSENT' ? 'ABSENT' : rec?.rawTotal ?? 'NULL';
            row[`${asm.category} Scaled (/${asm.scaledMax})`] =
              rec?.status === 'ABSENT' ? 'ABSENT' : rec?.scaledTotal ?? 'NULL';
          }
          return row;
        }),
      },
      {
        name: 'Question Attainment',
        rows: selectedCalc.questionResults.map((q) => ({
          Assessment: q.assessmentCategory,
          Question: q.questionNo,
          Max: q.maxMarks,
          COs: q.coAllocations.map((a) => `${a.coCode}(${a.allocatedMax})`).join(', '),
          Attempted: q.enteredCount,
          Pending: q.pendingCount,
          Qualified: q.meetingThresholdCount,
          Percentage: q.attainmentPct !== null ? `${q.attainmentPct.toFixed(2)}%` : 'NULL',
          Level: q.level !== null ? q.level : 'Pending',
        })),
      },
      {
        name: 'Final CO Attainment',
        rows: selectedCalc.coResults.map((c) => ({
          CO: c.coCode,
          Description: c.description,
          InternalLevel: c.internalLevel !== null ? c.internalLevel.toFixed(2) : 'Pending',
          ExternalLevel: c.externalLevel !== null ? c.externalLevel.toFixed(2) : 'Pending',
          DirectLevel: c.directLevel !== null ? c.directLevel.toFixed(2) : 'Pending',
          IndirectLevel: c.indirectLevel !== null ? c.indirectLevel.toFixed(2) : '—',
          FinalCO: c.finalCoLevel !== null ? c.finalCoLevel.toFixed(2) : 'Incomplete',
          Status: c.completionStatus,
        })),
      },
      {
        name: 'PO & PSO Attainment',
        rows: [
          ...selectedCalc.poResults.map((p) => ({
            Outcome: p.code,
            Title: p.title,
            MappedCOs: p.mappedCos.map((m) => `${m.coCode}(${m.mappingLevel})`).join(', ') || '—',
            WeightedSum:
              p.weightedSum !== null && p.weightedSum !== undefined
                ? p.weightedSum.toFixed(2)
                : '—',
            MappingWeightSum:
              p.mappingWeightSum !== null && p.mappingWeightSum !== undefined
                ? p.mappingWeightSum
                : '—',
            Attainment:
              p.attainmentValue !== null ? p.attainmentValue.toFixed(2) : 'N/A',
            Status: p.status,
          })),
          ...selectedCalc.psoResults.map((p) => ({
            Outcome: p.code,
            Title: p.title,
            MappedCOs: p.mappedCos.map((m) => `${m.coCode}(${m.mappingLevel})`).join(', ') || '—',
            WeightedSum:
              p.weightedSum !== null && p.weightedSum !== undefined
                ? p.weightedSum.toFixed(2)
                : '—',
            MappingWeightSum:
              p.mappingWeightSum !== null && p.mappingWeightSum !== undefined
                ? p.mappingWeightSum
                : '—',
            Attainment:
              p.attainmentValue !== null ? p.attainmentValue.toFixed(2) : 'N/A',
            Status: p.status,
          })),
        ],
      },
      {
        name: 'Student CO Attainment',
        rows: selectedCalc.studentResults
          .filter((sr) => sectionFilter === 'ALL' || sr.section === sectionFilter)
          .map((sr) => {
            const row: Record<string, string | number | null> = {
              'Serial No': sr.serialNo,
              USN: sr.usn ?? 'NULL',
              Name: sr.name,
              Batch: sr.section,
              Status: sr.eligible
                ? 'Calculated'
                : `Pending (${sr.missingAssessments.join(', ') || 'Marks'})`,
            };
            for (const c of selectedSubject.cos) {
              const val = sr.eligible ? sr.coScores[c.code]?.finalCoLevel ?? null : null;
              row[c.code] = val !== null ? Number(val.toFixed(2)) : 'Pending';
            }
            row['Avg CO'] = sr.averageCo !== null ? Number(sr.averageCo.toFixed(2)) : 'Pending';
            return row;
          }),
      },
      {
        name: 'Student PO & PSO Attainment',
        rows: selectedCalc.studentResults
          .filter((sr) => sectionFilter === 'ALL' || sr.section === sectionFilter)
          .map((sr) => {
            const row: Record<string, string | number | null> = {
              'Serial No': sr.serialNo,
              USN: sr.usn ?? 'NULL',
              Name: sr.name,
              Batch: sr.section,
              Status: sr.eligible
                ? 'Calculated'
                : `Pending (${sr.missingAssessments.join(', ') || 'Marks'})`,
            };
            for (const po of selectedCalc.poResults) {
              const val = sr.eligible ? sr.poScores[po.code] ?? null : null;
              row[po.code] = val !== null ? Number(val.toFixed(2)) : sr.eligible ? 'N/A' : 'Pending';
            }
            row['Avg PO'] = sr.averagePo !== null ? Number(sr.averagePo.toFixed(2)) : 'Pending';
            for (const pso of selectedCalc.psoResults) {
              const val = sr.eligible ? sr.psoScores[pso.code] ?? null : null;
              row[pso.code] = val !== null ? Number(val.toFixed(2)) : sr.eligible ? 'N/A' : 'Pending';
            }
            row['Avg PSO'] = sr.averagePso !== null ? Number(sr.averagePso.toFixed(2)) : 'Pending';
            return row;
          }),
      },
    ];
  };

  const handleSubjectExcel = () => {
    if (!selectedSubject || !selectedCalc) return;
    exportWorkbookToXlsx(
      `${selectedSubject.code}_Combined_CO_PO_PSO_Report.xlsx`,
      buildSubjectWorkbookSheets()
    );
  };

  const canSaveSubjectToCloud = Boolean(
    onUploadCloudFile &&
      selectedSubject &&
      selectedCalc &&
      (isAdmin ||
        user?.role === 'ADMIN' ||
        (user?.assignedSubjectIds ?? []).includes(selectedSubject.id))
  );

  const canDeleteArchiveFile = (rec: StorageFileRecord) =>
    Boolean(
      onDeleteCloudFile &&
        (isAdmin ||
          user?.role === 'ADMIN' ||
          (rec.subjectId && (user?.assignedSubjectIds ?? []).includes(rec.subjectId)))
    );

  const handleSavePdfToCloud = async () => {
    if (!onUploadCloudFile || !selectedSubject || !selectedCalc) return;
    setCloudBusy(true);
    setCloudError(null);
    setCloudFeedback(null);
    try {
      const blob = buildSubjectPdfBlob({
        subject: selectedSubject,
        settings,
        students: filteredStudents,
        marks: selectedMarks,
        calc: selectedCalc,
      });
      const rec = await onUploadCloudFile({
        file: blob,
        fileName: `${selectedSubject.code}_CO_PO_PSO_Report_${new Date().toISOString().slice(0, 10)}.pdf`,
        contentType: 'application/pdf',
        category: 'REPORT_PDF',
        subjectId: selectedSubject.id,
      });
      setCloudFeedback(`Saved "${rec.name}" to Firebase Storage.`);
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Unable to save PDF report to Storage.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSaveExcelToCloud = async () => {
    if (!onUploadCloudFile || !selectedSubject || !selectedCalc) return;
    setCloudBusy(true);
    setCloudError(null);
    setCloudFeedback(null);
    try {
      const blob = buildWorkbookXlsxBlob(buildSubjectWorkbookSheets());
      const rec = await onUploadCloudFile({
        file: blob,
        fileName: `${selectedSubject.code}_Combined_OBE_Report_${new Date().toISOString().slice(0, 10)}.xlsx`,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        category: 'REPORT_XLSX',
        subjectId: selectedSubject.id,
      });
      setCloudFeedback(`Saved "${rec.name}" to Firebase Storage.`);
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Unable to save Excel report to Storage.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleDeleteArchive = async (rec: StorageFileRecord) => {
    if (!onDeleteCloudFile) return;
    setCloudBusy(true);
    setCloudError(null);
    try {
      await onDeleteCloudFile(rec);
      setCloudFeedback(`Removed "${rec.name}" from Cloud Archive.`);
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Unable to remove archived file.');
    } finally {
      setCloudBusy(false);
    }
  };

  const visibleArchiveFiles = useMemo(() => {
    const safeFiles = Array.isArray(storageFiles) ? storageFiles : [];
    if (reportScope === 'CONSOLIDATED') {
      return safeFiles;
    }
    if (!selectedSubject) return [];
    return safeFiles.filter((f) => f.subjectId === selectedSubject.id);
  }, [storageFiles, reportScope, selectedSubject]);

  const handleConsolidatedExcel = () => {
    exportWorkbookToXlsx('SEA_College_Consolidated_OBE_Overview.xlsx', [
      {
        name: 'All Subjects Overview',
        rows: subjects.map((sub) => {
          const calc = calculationsBySubject[sub.id];
          const avgCo =
            calc && calc.coResults.some((c) => c.finalCoLevel !== null)
              ? (
                  calc.coResults
                    .filter((c) => c.finalCoLevel !== null)
                    .reduce((a, c) => a + (c.finalCoLevel ?? 0), 0) /
                  calc.coResults.filter((c) => c.finalCoLevel !== null).length
                ).toFixed(2)
              : 'Pending';
          return {
            Code: sub.code,
            Subject: sub.name,
            Faculty: sub.assignedTeacherName ?? 'Unassigned',
            MarksStatus: sub.marksStatus,
            COStatus: sub.coStatus,
            POStatus: sub.poStatus,
            PSOStatus: sub.psoStatus,
            AvgFinalCO: avgCo,
            LastCalculated: sub.lastCalculatedAt ?? 'Not Calculated',
          };
        }),
      },
    ]);
  };

  const handleSubjectCsv = () => {
    if (!selectedSubject || !selectedCalc) return;
    exportRowsToCsv(
      `${selectedSubject.code}_CO_Attainment.csv`,
      [
        'CO',
        'Description',
        'Internal Level',
        'External Level',
        'Direct Level',
        'Indirect Level',
        'Final CO',
        'Status',
      ],
      selectedCalc.coResults.map((c) => [
        c.coCode,
        c.description,
        c.internalLevel !== null ? c.internalLevel.toFixed(2) : null,
        c.externalLevel !== null ? c.externalLevel.toFixed(2) : null,
        c.directLevel !== null ? c.directLevel.toFixed(2) : null,
        c.indirectLevel !== null ? c.indirectLevel.toFixed(2) : null,
        c.finalCoLevel !== null ? c.finalCoLevel.toFixed(2) : null,
        c.completionStatus,
      ])
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-5"
    >
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Academic Attainment Reports & Institutional Exports
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Export verified Excel (.xlsx), CSV, and formatted NBA/VTU institutional PDF reports
            with college header, faculty details, and calculation tables.
          </p>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => setReportScope('CONSOLIDATED')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                reportScope === 'CONSOLIDATED'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              Consolidated Admin
            </button>
            <button
              type="button"
              onClick={() => setReportScope('SUBJECT')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                reportScope === 'SUBJECT'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              Subject Report
            </button>
          </div>
        )}
      </div>

      {/* Filters Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
            <Filter className="w-3.5 h-3.5" />
            <span>Filters:</span>
          </div>
          {reportScope === 'SUBJECT' && (
            <select
              value={selectedSubject?.id ?? ''}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          )}
          {students.some((s) => s.section === 'Batch 2') && (
            <select
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value as 'ALL' | 'Batch 1' | 'Batch 2')}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white"
            >
              <option value="ALL">All Batches (Batch 1 &amp; Batch 2)</option>
              <option value="Batch 1">Batch 1 (1–30)</option>
              <option value="Batch 2">Batch 2 (31–60)</option>
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {reportScope === 'CONSOLIDATED' ? (
            <button
              type="button"
              onClick={handleConsolidatedExcel}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export Consolidated Excel
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleSubjectCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={handleSubjectExcel}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel Workbook
              </button>
              <button
                type="button"
                disabled={!selectedSubject || !selectedCalc}
                onClick={() => {
                  if (selectedSubject && selectedCalc) {
                    exportSubjectPdfReport({
                      subject: selectedSubject,
                      settings,
                      students: filteredStudents,
                      marks: selectedMarks,
                      calc: selectedCalc,
                    });
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                Download PDF Report
              </button>
              {canSaveSubjectToCloud && (
                <>
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={handleSaveExcelToCloud}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-teal-300 bg-teal-50 text-teal-900 hover:bg-teal-100 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    Save Excel to Cloud
                  </button>
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={handleSavePdfToCloud}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-300 bg-blue-50 text-blue-900 hover:bg-blue-100 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    Save PDF to Cloud
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {cloudError && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{cloudError}</span>
        </div>
      )}
      {cloudFeedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{cloudFeedback}</span>
        </div>
      )}

      {/* Preview Table */}
      {reportScope === 'CONSOLIDATED' ? (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto erp-scroll">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4">Assigned Teacher</th>
                  <th className="py-3 px-4">Marks</th>
                  <th className="py-3 px-4">CO</th>
                  <th className="py-3 px-4">PO</th>
                  <th className="py-3 px-4">PSO</th>
                  <th className="py-3 px-4 text-right">Avg Final CO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjects.map((sub) => {
                  const calc = calculationsBySubject[sub.id];
                  const validCos = calc?.coResults.filter((c) => c.finalCoLevel !== null) ?? [];
                  const avgCo =
                    validCos.length > 0
                      ? (
                          validCos.reduce((a, c) => a + (c.finalCoLevel ?? 0), 0) /
                          validCos.length
                        ).toFixed(2)
                      : 'Pending';
                  return (
                    <tr key={sub.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-[#0F2952]">{sub.code}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{sub.name}</td>
                      <td className="py-3 px-4 text-slate-600">
                        {sub.assignedTeacherName ?? 'Unassigned'}
                      </td>
                      <td className="py-3 px-4">{sub.marksStatus}</td>
                      <td className="py-3 px-4">{sub.coStatus}</td>
                      <td className="py-3 px-4">{sub.poStatus}</td>
                      <td className="py-3 px-4">{sub.psoStatus}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {avgCo}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        selectedSubject &&
        selectedCalc && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
            <div className="border-b border-slate-100 pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {selectedSubject.code} · {selectedSubject.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {settings?.collegeName || 'SEA College of Engineering and Technology'} ·{' '}
                  {selectedSubject.semester} · Formula: {selectedCalc.formulaUsed}
                </p>
              </div>
              <div className="text-xs font-mono text-slate-500">
                Config v{selectedSubject.configVersion}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-xs text-slate-500 mb-1">Final CO Calculated</div>
                <div className="text-xl font-bold font-mono text-[#0F2952]">
                  {selectedCalc.coResults.filter((c) => c.finalCoLevel !== null).length} /{' '}
                  {selectedCalc.coResults.length}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-xs text-slate-500 mb-1">POs Articulated &amp; Computed</div>
                <div className="text-xl font-bold font-mono text-[#0F2952]">
                  {selectedCalc.poResults.filter((p) => p.status === 'Calculated').length} /{' '}
                  {selectedCalc.poResults.length}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-xs text-slate-500 mb-1">PSOs Computed</div>
                <div className="text-xl font-bold font-mono text-[#0F2952]">
                  {selectedCalc.psoResults.filter((p) => p.status === 'Calculated').length} /{' '}
                  {selectedCalc.psoResults.length}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-xs text-slate-500 mb-1">Students Computed (2 IA + SEE)</div>
                <div className="text-xl font-bold font-mono text-[#0F2952]">
                  {selectedCalc.prerequisiteGate.eligibleStudentsCount} /{' '}
                  {selectedCalc.prerequisiteGate.totalActiveStudents}
                </div>
              </div>
            </div>
          </div>
        )
      )}

      {/* Firebase Cloud Storage Archive */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FolderArchive className="w-4 h-4 text-blue-700" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Cloud Storage Archive ({visibleArchiveFiles.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Saved PDF/Excel reports, question papers, imports, and backups stored in Firebase Storage.
              </p>
            </div>
          </div>
        </div>
        <div className="overflow-x-auto erp-scroll">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">File Name</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Size</th>
                <th className="py-2.5 px-4">Uploaded By</th>
                <th className="py-2.5 px-4">Saved At</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleArchiveFiles.map((f) => (
                <tr key={f.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-semibold text-slate-900">{f.name}</td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-blue-800">{f.category}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-600">
                    {(f.sizeBytes / 1024).toFixed(1)} KB
                  </td>
                  <td className="py-2.5 px-4 text-slate-700">{f.uploadedByName}</td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500">
                    {new Date(f.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      {f.downloadUrl && !f.downloadUrl.startsWith('local://unavailable') && (
                        <a
                          href={f.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          download={f.name}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Open
                        </a>
                      )}
                      {canDeleteArchiveFile(f) && (
                        <button
                          type="button"
                          disabled={cloudBusy}
                          onClick={() => handleDeleteArchive(f)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                          title="Delete archived file"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {visibleArchiveFiles.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                    No files archived yet. Click &ldquo;Save PDF to Cloud&rdquo; or &ldquo;Save Excel to Cloud&rdquo; above to archive reports.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </motion.div>
  );
};
