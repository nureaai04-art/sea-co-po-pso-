import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  Search,
  Users,
} from 'lucide-react';
import { getProgramOutcomes } from '../data/subjectTemplates';
import {
  AttainmentCalculationResult,
  StudentAttainmentResult,
  SubjectConfig,
} from '../types/academic';

interface AttainmentViewsProps {
  subject: SubjectConfig;
  calc: AttainmentCalculationResult;
  view: 'CO' | 'PO' | 'PSO';
}

const PrerequisiteGateBanner: React.FC<{ calc: AttainmentCalculationResult }> = ({ calc }) => {
  const gate = calc.prerequisiteGate;
  return (
    <div
      className={`rounded-2xl border p-4 text-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 ${
        gate.isMet
          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
          : 'bg-amber-50 border-amber-200 text-amber-900'
      }`}
    >
      <div className="flex items-start gap-2.5">
        {gate.isMet ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        ) : (
          <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        )}
        <div>
          <div className="font-bold">
            {gate.isMet
              ? 'Two IA + SEE Gate Satisfied — Cohort & Student Attainment Active'
              : 'Calculation Gate Locked — Requires Required IAs + SEE'}
          </div>
          <div className="mt-0.5 text-[11px] opacity-90">{gate.message}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0 font-mono text-[11px]">
        {gate.requiredLabels.map((lbl) => {
          const done = gate.enteredLabels.includes(lbl);
          return (
            <span
              key={lbl}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold ${
                done
                  ? 'bg-white border-emerald-300 text-emerald-800'
                  : 'bg-white border-amber-300 text-amber-800'
              }`}
            >
              {done ? '✓' : '✕'} {lbl}
            </span>
          );
        })}
      </div>
    </div>
  );
};

interface StudentAttainmentSectionProps {
  subject: SubjectConfig;
  calc: AttainmentCalculationResult;
  mode: 'CO' | 'PO' | 'PSO';
}

const StudentAttainmentSection: React.FC<StudentAttainmentSectionProps> = ({
  subject,
  calc,
  mode,
}) => {
  const [search, setSearch] = useState('');
  const [sectionFilter, setSectionFilter] = useState<'ALL' | 'Batch 1' | 'Batch 2'>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const poList = useMemo(() => getProgramOutcomes(calc.poFramework), [calc.poFramework]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return calc.studentResults.filter((s) => {
      if (sectionFilter !== 'ALL' && s.section !== sectionFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.usn || '').toLowerCase().includes(q) ||
        String(s.serialNo).includes(q)
      );
    });
  }, [calc.studentResults, search, sectionFilter]);

  const calculatedCount = useMemo(
    () => filteredStudents.filter((s) => s.eligible).length,
    [filteredStudents]
  );

  const renderStatus = (stu: StudentAttainmentResult) => {
    if (stu.eligible) {
      return (
        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Calculated
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-amber-700 font-semibold whitespace-nowrap">
        <Lock className="w-3 h-3" />
        Pending ({stu.missingAssessments.join(', ') || 'Marks'})
      </span>
    );
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#0F2952]" />
            <h3 className="text-base font-bold text-slate-900">
              Student-Wise {mode} Attainment ({calculatedCount} / {filteredStudents.length} Students)
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {mode === 'CO'
              ? 'Calculated per student ONLY when required IA1, IA2 & SEE marks are entered: Student CO[i] = (CIE % × Weight + SEE % × Weight) converted to 0.00–3.00.'
              : `Calculated per student ONLY when required IA1, IA2 & SEE marks are entered: Student ${mode}[j] = Σ(M[i][j] × Student Final CO[i]) ÷ Σ(M[i][j]).`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student or USN..."
              className="pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 w-48"
            />
          </div>
          {calc.studentResults.some((s) => s.section === 'Batch 2') && (
            <select
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value as 'ALL' | 'Batch 1' | 'Batch 2')}
              className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-white text-slate-700"
            >
              <option value="ALL">All Batches</option>
              <option value="Batch 1">Batch 1 (1–30)</option>
              <option value="Batch 2">Batch 2 (31–60)</option>
            </select>
          )}
        </div>
      </div>

      <div className="overflow-x-auto erp-scroll">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
              <th className="py-2.5 px-3">#</th>
              <th className="py-2.5 px-3">USN</th>
              <th className="py-2.5 px-3">Student Name</th>
              <th className="py-2.5 px-3">Batch</th>
              {mode === 'CO' &&
                subject.cos.map((c) => (
                  <th key={c.code} className="py-2.5 px-3 text-right font-mono">
                    {c.code}
                  </th>
                ))}
              {mode === 'PO' &&
                poList.map((p) => (
                  <th key={p.code} className="py-2.5 px-2.5 text-right font-mono">
                    {p.code}
                  </th>
                ))}
              {mode === 'PSO' &&
                subject.psos.map((p) => (
                  <th key={p.code} className="py-2.5 px-3 text-right font-mono">
                    {p.code}
                  </th>
                ))}
              <th className="py-2.5 px-3 text-right">Avg {mode}</th>
              <th className="py-2.5 px-3">Gate Status</th>
              {mode === 'CO' && <th className="py-2.5 px-2 text-right">Detail</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredStudents.map((stu) => {
              const isExpanded = expandedId === stu.studentId;
              const colSpanCount =
                6 +
                (mode === 'CO'
                  ? subject.cos.length + 1
                  : mode === 'PO'
                  ? poList.length
                  : subject.psos.length);

              return (
                <React.Fragment key={stu.studentId}>
                  <tr
                    className={`hover:bg-slate-50/80 ${
                      !stu.eligible ? 'bg-slate-50/40 text-slate-500' : ''
                    }`}
                  >
                    <td className="py-2.5 px-3 font-mono tabular-nums">{stu.serialNo}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">{stu.usn || 'NULL'}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                      {stu.name}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">{stu.section}</td>

                    {mode === 'CO' &&
                      subject.cos.map((c) => {
                        const score = stu.coScores[c.code];
                        const val = stu.eligible ? score?.finalCoLevel ?? null : null;
                        return (
                          <td
                            key={c.code}
                            className="py-2.5 px-3 text-right font-mono tabular-nums"
                            title={
                              stu.eligible && score
                                ? `CIE: ${score.internalPct ?? '—'}% (${score.internalLevel ?? '—'}) · SEE: ${score.externalPct ?? '—'}% (${score.externalLevel ?? '—'})`
                                : 'Requires 2 IAs + SEE'
                            }
                          >
                            {val !== null ? (
                              <span className="font-semibold text-[#0F2952]">{val.toFixed(2)}</span>
                            ) : (
                              '—'
                            )}
                          </td>
                        );
                      })}

                    {mode === 'PO' &&
                      poList.map((p) => {
                        const val = stu.eligible ? stu.poScores[p.code] ?? null : null;
                        return (
                          <td
                            key={p.code}
                            className="py-2.5 px-2.5 text-right font-mono tabular-nums"
                          >
                            {val !== null ? (
                              <span className="font-semibold text-[#0F2952]">{val.toFixed(2)}</span>
                            ) : (
                              '—'
                            )}
                          </td>
                        );
                      })}

                    {mode === 'PSO' &&
                      subject.psos.map((p) => {
                        const val = stu.eligible ? stu.psoScores[p.code] ?? null : null;
                        return (
                          <td
                            key={p.code}
                            className="py-2.5 px-3 text-right font-mono tabular-nums"
                          >
                            {val !== null ? (
                              <span className="font-semibold text-[#0F2952]">{val.toFixed(2)}</span>
                            ) : (
                              '—'
                            )}
                          </td>
                        );
                      })}

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                      {mode === 'CO'
                        ? stu.averageCo !== null
                          ? stu.averageCo.toFixed(2)
                          : '—'
                        : mode === 'PO'
                        ? stu.averagePo !== null
                          ? stu.averagePo.toFixed(2)
                          : '—'
                        : stu.averagePso !== null
                        ? stu.averagePso.toFixed(2)
                        : '—'}
                    </td>
                    <td className="py-2.5 px-3">{renderStatus(stu)}</td>
                    {mode === 'CO' && (
                      <td className="py-2.5 px-2 text-right">
                        {stu.eligible && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedId(isExpanded ? null : stu.studentId)
                            }
                            className="p-1 rounded-lg hover:bg-slate-200/70 text-slate-600 cursor-pointer"
                            title="Inspect CIE & SEE breakdown"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>

                  {mode === 'CO' && isExpanded && stu.eligible && (
                    <tr className="bg-blue-50/40">
                      <td colSpan={colSpanCount} className="p-4">
                        <div className="text-[11px] font-bold text-[#0F2952] mb-2">
                          {stu.name} ({stu.usn || `#${stu.serialNo}`}) — Individual CO, PO &amp; PSO Breakdown
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 mb-3">
                          {subject.cos.map((c) => {
                            const s = stu.coScores[c.code];
                            return (
                              <div
                                key={c.code}
                                className="p-2.5 rounded-xl bg-white border border-slate-200 text-[11px] flex items-center justify-between gap-2"
                              >
                                <div>
                                  <span className="font-mono font-bold text-[#0F2952]">
                                    {c.code}
                                  </span>
                                  <div className="text-slate-500 mt-0.5">
                                    CIE: {s?.internalPct !== null ? `${s.internalPct}%` : '—'} · SEE:{' '}
                                    {s?.externalPct !== null ? `${s.externalPct}%` : '—'}
                                  </div>
                                </div>
                                <div className="text-right font-mono">
                                  <div className="font-bold text-slate-900">
                                    {s?.finalCoLevel !== null ? s.finalCoLevel.toFixed(2) : '—'}
                                  </div>
                                  <div className="text-[10px] text-slate-400">Final / 3.00</div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                          {poList.map((p) => (
                            <span
                              key={p.code}
                              className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-700"
                            >
                              {p.code}:{' '}
                              <strong className="text-[#0F2952]">
                                {stu.poScores[p.code] !== null &&
                                stu.poScores[p.code] !== undefined
                                  ? (stu.poScores[p.code] as number).toFixed(2)
                                  : 'N/A'}
                              </strong>
                            </span>
                          ))}
                          {subject.psos.map((p) => (
                            <span
                              key={p.code}
                              className="px-2 py-1 rounded-lg bg-teal-50 border border-teal-200 text-teal-900"
                            >
                              {p.code}:{' '}
                              <strong>
                                {stu.psoScores[p.code] !== null &&
                                stu.psoScores[p.code] !== undefined
                                  ? (stu.psoScores[p.code] as number).toFixed(2)
                                  : 'N/A'}
                              </strong>
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            {filteredStudents.length === 0 && (
              <tr>
                <td colSpan={12} className="py-8 text-center text-xs text-slate-500">
                  No students match your current search or batch filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const AttainmentViews: React.FC<AttainmentViewsProps> = ({ subject, calc, view }) => {
  if (view === 'CO') {
    return (
      <div className="space-y-6">
        <PrerequisiteGateBanner calc={calc} />

        {/* Formula & Blockers Banner */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                CO &amp; Final CO Attainment Engine (0.00 – 3.00 Scale)
              </h2>
              <div className="text-xs text-slate-500 mt-1 space-y-0.5">
                <div>
                  Stage 1 (Direct):{' '}
                  <span className="font-mono font-semibold text-[#0F2952]">
                    {calc.directFormulaUsed}
                  </span>
                </div>
                <div>
                  Stage 2 (Final):{' '}
                  <span className="font-mono font-semibold text-[#0F2952]">
                    {calc.finalFormulaUsed}
                  </span>
                </div>
              </div>
            </div>
            <div className="text-xs text-slate-500 font-mono">
              CIE Qualifying: ≥{subject.thresholds.questionQualifyingPct}% · SEE Pass: ≥
              {subject.thresholds.seeQualifyingPct ?? 35}% · L3 ≥{subject.thresholds.level3MinPct}%
              {' · '}L2 ≥{subject.thresholds.level2MinPct}% · L1 ≥{subject.thresholds.level1MinPct}%
            </div>
          </div>

          {calc.blockers.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-amber-600" />
                Incomplete Marks / Pending Items (NULL &amp; Absent values are strictly excluded, never treated as zero):
              </div>
              <ul className="list-disc pl-5 space-y-0.5">
                {calc.blockers.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Final CO Summary Table */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-base font-bold text-slate-900">
              1. Course Outcome Summary &amp; Final CO Attainment
            </h3>
          </div>
          <div className="overflow-x-auto erp-scroll">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">CO</th>
                  <th className="py-3 px-4">Syllabus Description</th>
                  <th className="py-3 px-4 text-right">Assessed Qs</th>
                  <th className="py-3 px-4 text-right">Internal CO (0–3)</th>
                  <th className="py-3 px-4 text-right">External CO (0–3)</th>
                  <th className="py-3 px-4 text-right">Direct CO (0–3)</th>
                  <th className="py-3 px-4 text-right">Indirect CO (0–3)</th>
                  <th className="py-3 px-4 text-right">Final CO (0–3)</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {calc.coResults.map((co) => (
                  <tr key={co.coCode} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-bold text-[#0F2952]">{co.coCode}</td>
                    <td className="py-3 px-4 text-slate-700 max-w-md">{co.description}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {co.assessedQuestionsCount} / {co.mappedQuestionsCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {co.internalLevel !== null ? co.internalLevel.toFixed(2) : 'Pending'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {co.externalLevel !== null ? co.externalLevel.toFixed(2) : 'Pending'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {co.directLevel !== null ? co.directLevel.toFixed(2) : 'Pending'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                      {co.indirectLevel !== null ? co.indirectLevel.toFixed(2) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                      {co.finalCoLevel !== null ? co.finalCoLevel.toFixed(2) : 'Incomplete'}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={
                          co.completionStatus === 'Calculated'
                            ? 'text-emerald-700 font-semibold'
                            : co.completionStatus === 'Incomplete Marks'
                            ? 'text-amber-700 font-semibold'
                            : 'text-slate-500'
                        }
                      >
                        {co.completionStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Student-Wise CO Attainment Table */}
        <StudentAttainmentSection subject={subject} calc={calc} mode="CO" />

        {/* Question-level Traceability Table */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-base font-bold text-slate-900">
              2. Question-by-Question Calculation Traceability
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Question Attainment % = (Qualified attempted students / Valid attempted students) × 100
              {' · '}Blank/NULL and Absent entries excluded from both numerator &amp; denominator.
            </p>
          </div>
          <div className="overflow-x-auto erp-scroll">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Assessment</th>
                  <th className="py-3 px-4">Question</th>
                  <th className="py-3 px-4">CO Allocation</th>
                  <th className="py-3 px-4 text-right">Max</th>
                  <th className="py-3 px-4 text-right">Threshold</th>
                  <th className="py-3 px-4 text-right">Attempted</th>
                  <th className="py-3 px-4 text-right">NULL Pending</th>
                  <th className="py-3 px-4 text-right">Qualified</th>
                  <th className="py-3 px-4 text-right">Attainment %</th>
                  <th className="py-3 px-4 text-right">Level (0–3)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {calc.questionResults.map((q) => (
                  <tr key={`${q.assessmentId}_${q.questionId}`} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-semibold text-slate-800">
                      {q.assessmentCategory}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#0F2952]">
                      {q.questionNo}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700">
                      {q.coAllocations.map((a) => `${a.coCode}(${a.allocatedMax})`).join(', ')}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{q.maxMarks}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                      ≥ {q.qualifyingThresholdMarks}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {q.enteredCount}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                      {q.pendingCount}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                      {q.meetingThresholdCount}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {q.attainmentPct !== null ? `${q.attainmentPct.toFixed(2)}%` : 'NULL'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#0F2952]">
                      {q.level !== null ? q.level : 'Pending'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  const rows = view === 'PO' ? calc.poResults : calc.psoResults;
  const frameworkLabel =
    calc.poFramework === 'GAPC_V3_12'
      ? 'PO1–PO12 · Legacy GAPC v3'
      : 'PO1–PO11 · NBA Revised SAR 2025 GAPC v4.0';
  const title =
    view === 'PO'
      ? `Program Outcome (${frameworkLabel}) Attainment Engine`
      : 'Program Specific Outcome (PSO) Attainment Engine';

  return (
    <div className="space-y-5">
      <PrerequisiteGateBanner calc={calc} />

      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Weighted Formula:{' '}
            <span className="font-mono font-semibold text-[#0F2952]">
              {view} Attainment[j] = Σ(M[i][j] × Final CO[i]) ÷ Σ(M[i][j])
            </span>
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs text-slate-600">
          <Calculator className="w-4 h-4 text-blue-600" />
          <span>Unmapped entries remain N/A, never zero</span>
        </div>
      </div>

      {/* PO / PSO Visual Bar Chart */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-[#0F2952]" />
          <h3 className="text-sm font-bold text-slate-900">
            {view} Attainment Bar Overview (0.00 – 3.00)
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {rows.map((item) => {
            const pct = item.attainmentValue !== null ? (item.attainmentValue / 3) * 100 : 0;
            return (
              <div
                key={item.code}
                className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#0F2952]">{item.code}</span>
                  <span className="font-mono font-bold text-slate-900">
                    {item.attainmentValue !== null ? item.attainmentValue.toFixed(2) : 'N/A'}
                  </span>
                </div>
                <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      item.attainmentValue !== null ? 'bg-teal-600' : 'bg-slate-300'
                    }`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>
                <div className="text-[11px] text-slate-500 truncate" title={item.title}>
                  {item.title}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto erp-scroll">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-3 px-4">{view}</th>
                <th className="py-3 px-4">Outcome Title / Description</th>
                <th className="py-3 px-4">Mapped COs &amp; Levels</th>
                <th className="py-3 px-4 text-right">Σ(M × CO)</th>
                <th className="py-3 px-4 text-right">Σ(M)</th>
                <th className="py-3 px-4 text-right">{view} Attainment (0–3)</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((item) => (
                <tr key={item.code} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono font-bold text-[#0F2952]">{item.code}</td>
                  <td className="py-3 px-4 text-slate-700 max-w-xs">{item.title}</td>
                  <td className="py-3 px-4 font-mono text-slate-700">
                    {item.mappedCos.length > 0
                      ? item.mappedCos
                          .map(
                            (m) =>
                              `${m.coCode}:M${m.mappingLevel}(CO=${
                                m.finalCoLevel !== null ? m.finalCoLevel.toFixed(2) : '?'
                              })`
                          )
                          .join(', ')
                      : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {item.weightedSum !== null && item.weightedSum !== undefined
                      ? item.weightedSum.toFixed(2)
                      : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {item.mappingWeightSum !== null && item.mappingWeightSum !== undefined
                      ? item.mappingWeightSum
                      : '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                    {item.attainmentValue !== null ? item.attainmentValue.toFixed(2) : '—'}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        item.status === 'Calculated'
                          ? 'text-emerald-700'
                          : item.status === 'Incomplete CO'
                          ? 'text-amber-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {item.status === 'Calculated' && <CheckCircle2 className="w-3.5 h-3.5" />}
                      {item.status === 'Not Mapped' || item.status === 'Mapping Pending'
                        ? 'Not Mapped / N/A'
                        : item.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Student-Wise PO or PSO Attainment Table */}
      <StudentAttainmentSection subject={subject} calc={calc} mode={view} />
    </div>
  );
};
