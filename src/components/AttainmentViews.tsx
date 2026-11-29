import React from 'react';
import { AlertCircle, BarChart3, Calculator, CheckCircle2 } from 'lucide-react';
import { AttainmentCalculationResult, SubjectConfig } from '../types/academic';

interface AttainmentViewsProps {
  subject: SubjectConfig;
  calc: AttainmentCalculationResult;
  view: 'CO' | 'PO' | 'PSO';
}

export const AttainmentViews: React.FC<AttainmentViewsProps> = ({ subject, calc, view }) => {
  if (view === 'CO') {
    return (
      <div className="space-y-6">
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

        {/* Visual CO Attainment Chart */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#0F2952]" />
              <h3 className="text-base font-bold text-slate-900">
                Course Outcome Attainment Profile (0.00 – 3.00)
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[11px] font-medium text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" />
                CIE (Internal)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-teal-500" />
                SEE (External)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#0F2952]" />
                Final CO
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {calc.coResults.map((co) => {
              const ciePct = co.internalLevel !== null ? (co.internalLevel / 3) * 100 : 0;
              const seePct = co.externalLevel !== null ? (co.externalLevel / 3) * 100 : 0;
              const finalPct = co.finalCoLevel !== null ? (co.finalCoLevel / 3) * 100 : 0;
              return (
                <div
                  key={co.coCode}
                  className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#0F2952]">{co.coCode}</span>
                    <span className="font-mono font-bold text-slate-900">
                      {co.finalCoLevel !== null ? `${co.finalCoLevel.toFixed(2)} / 3.00` : 'Pending'}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="w-10 text-[10px] font-mono text-slate-500">CIE</span>
                      <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-sky-500 rounded-full transition-all"
                          style={{ width: `${Math.min(100, ciePct)}%` }}
                        />
                      </div>
                      <span className="w-9 text-right font-mono text-[10px] text-slate-700">
                        {co.internalLevel !== null ? co.internalLevel.toFixed(2) : '—'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-10 text-[10px] font-mono text-slate-500">SEE</span>
                      <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal-500 rounded-full transition-all"
                          style={{ width: `${Math.min(100, seePct)}%` }}
                        />
                      </div>
                      <span className="w-9 text-right font-mono text-[10px] text-slate-700">
                        {co.externalLevel !== null ? co.externalLevel.toFixed(2) : '—'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-10 text-[10px] font-mono font-semibold text-[#0F2952]">
                        Final
                      </span>
                      <div className="flex-1 h-2.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#0F2952] rounded-full transition-all"
                          style={{ width: `${Math.min(100, finalPct)}%` }}
                        />
                      </div>
                      <span className="w-9 text-right font-mono font-bold text-[10px] text-[#0F2952]">
                        {co.finalCoLevel !== null ? co.finalCoLevel.toFixed(2) : '—'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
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
    </div>
  );
};
