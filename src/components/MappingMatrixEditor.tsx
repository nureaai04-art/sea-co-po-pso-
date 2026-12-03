import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, Save, Sparkles } from 'lucide-react';
import { getProgramOutcomes } from '../data/subjectTemplates';
import { deriveCoPoPsoFromQuestions } from '../services/attainmentEngine';
import { MappingLevel, QuestionPaper, SubjectConfig } from '../types/academic';

interface MappingMatrixEditorProps {
  subject: SubjectConfig;
  questionPapers: QuestionPaper[];
  mode: 'PO' | 'PSO';
  readOnly?: boolean;
  onSaveMatrix: (updated: SubjectConfig, summary: string) => Promise<void>;
}

export const MappingMatrixEditor: React.FC<MappingMatrixEditorProps> = ({
  subject,
  questionPapers,
  mode,
  readOnly = false,
  onSaveMatrix,
}) => {
  const [autoSync, setAutoSync] = useState<boolean>(subject.autoMapFromQuestions ?? true);
  const [matrix, setMatrix] = useState<Record<string, Record<string, MappingLevel>>>(() =>
    structuredClone(mode === 'PO' ? subject.coPoMatrix : subject.coPsoMatrix)
  );
  const [confirmApprove, setConfirmApprove] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const derived = useMemo(
    () => deriveCoPoPsoFromQuestions(subject, questionPapers),
    [subject, questionPapers]
  );

  useEffect(() => {
    const nextAuto = subject.autoMapFromQuestions ?? true;
    setAutoSync(nextAuto);
    const nextMatrix = nextAuto
      ? mode === 'PO'
        ? derived.coPoMatrix
        : derived.coPsoMatrix
      : mode === 'PO'
      ? subject.coPoMatrix
      : subject.coPsoMatrix;
    setMatrix(structuredClone(nextMatrix));
  }, [subject, mode, derived]);

  const displayedMatrix = autoSync
    ? mode === 'PO'
      ? derived.coPoMatrix
      : derived.coPsoMatrix
    : matrix;

  const programOutcomes = useMemo(
    () => getProgramOutcomes(subject.poFramework),
    [subject.poFramework]
  );

  const columns =
    mode === 'PO'
      ? (Array.isArray(programOutcomes) ? programOutcomes : []).map((p) => ({
          code: p.code,
          title: p.title,
        }))
      : (Array.isArray(subject?.psos) ? subject.psos : []).map((p) => ({
          code: p.code,
          title: p.description,
        }));

  const setCell = (coCode: string, targetCode: string, val: string) => {
    if (readOnly) return;
    setAutoSync(false);
    setSavedMsg(null);
    const parsed: MappingLevel =
      val === '1' ? 1 : val === '2' ? 2 : val === '3' ? 3 : null;
    setMatrix((prev) => ({
      ...prev,
      [coCode]: {
        ...(prev[coCode] ?? {}),
        [targetCode]: parsed,
      },
    }));
  };

  const handleSyncFromQuestions = async () => {
    if (readOnly) return;
    setAutoSync(true);
    const nextMatrix = mode === 'PO' ? derived.coPoMatrix : derived.coPsoMatrix;
    setMatrix(structuredClone(nextMatrix));
    await handleSave(true, true, nextMatrix);
  };

  const handleSave = async (
    approve: boolean,
    forceAuto?: boolean,
    overrideMatrix?: Record<string, Record<string, MappingLevel>>
  ) => {
    if (readOnly) return;
    setSaving(true);
    try {
      const useAuto = forceAuto ?? autoSync;
      const finalMatrix =
        overrideMatrix ??
        (useAuto
          ? mode === 'PO'
            ? derived.coPoMatrix
            : derived.coPsoMatrix
          : matrix);

      const updated: SubjectConfig =
        mode === 'PO'
          ? {
              ...subject,
              autoMapFromQuestions: useAuto,
              coPoMatrix: finalMatrix,
              mappingApproved: approve,
            }
          : {
              ...subject,
              autoMapFromQuestions: useAuto,
              coPsoMatrix: finalMatrix,
              mappingApproved: approve,
            };

      await onSaveMatrix(
        updated,
        `Updated CO–${mode} mapping matrix for ${subject.code} (Auto-Map: ${useAuto}, Approved: ${approve}).`
      );
      setConfirmApprove(false);
      setSavedMsg(
        `CO–${mode} matrix saved and dependent ${mode} attainment recalculated automatically.`
      );
    } finally {
      setSaving(false);
    }
  };

  const rawDerivations = mode === 'PO' ? derived?.poDerivations : derived?.psoDerivations;
  const derivations = Array.isArray(rawDerivations) ? rawDerivations : [];

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {mode === 'PO'
              ? `CO–PO Articulation Matrix (${
                  subject.poFramework === 'GAPC_V3_12'
                    ? 'PO1–PO12 · Legacy GAPC v3'
                    : 'PO1–PO11 · NBA GAPC v4.0'
                })`
              : 'CO–PSO Articulation Matrix'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {autoSync
              ? 'Automatically applied & calculated from Question–CO–PO/PSO mappings: Ratio = Marks(COᵢ ∩ Outcomeⱼ) ÷ Total Marks(COᵢ).'
              : 'Manual override active · Scale: Blank = 0 (Not Mapped) · 1 = Low · 2 = Medium · 3 = High.'}
          </p>
        </div>
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSyncFromQuestions}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-800 hover:bg-blue-100 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {autoSync ? 'Auto-Derive from Questions' : 'Reset to Auto-Derived'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(subject.mappingApproved)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmApprove(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Approve Mapping
            </button>
          </div>
        )}
      </div>

      {/* Formula & Auto-Derivation Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-700">
          <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
          <span>
            Correlation Formula:{' '}
            <strong className="font-mono text-[#0F2952]">
              Ratio = Marks(COᵢ ∩ {mode}ⱼ) ÷ Total Marks(COᵢ)
            </strong>{' '}
            (≥60% → 3 High · 30–59.99% → 2 Medium · 1–29.99% → 1 Low · &lt;1% → 0)
          </span>
        </div>
        <span className="font-mono text-slate-500">
          {derivations.length} mapped cell(s) derived from {questionPapers.length} assessment(s)
        </span>
      </div>

      {subject.code === '1BCSL306' && mode === 'PO' && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <span>
            <strong>Source Verification Notice (1BCSL306):</strong> The syllabus PDF contained a
            duplicate PO5 entry. Verify CO–PO5 values carefully before approving this matrix.
          </span>
        </div>
      )}

      {savedMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto erp-scroll">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-3 px-4 min-w-[140px]">Course Outcome</th>
                {columns.map((col) => (
                  <th key={col.code} className="py-3 px-2.5 text-center min-w-[88px]" title={col.title}>
                    <div className="font-mono font-bold text-[#0F2952]">{col.code}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {subject.cos.map((co) => (
                <tr key={co.code} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <div className="font-mono font-bold text-[#0F2952]">{co.code}</div>
                    <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                      {co.description}
                    </div>
                  </td>
                  {columns.map((col) => {
                    const val = displayedMatrix?.[co.code]?.[col.code] ?? null;
                    const trace = derivations.find(
                      (d) => d.coCode === co.code && d.targetCode === col.code
                    );
                    return (
                      <td
                        key={col.code}
                        className="py-2 px-1.5 text-center"
                        title={
                          trace
                            ? `${trace.sharedMarks}/${trace.coTotalMarks} marks (${Math.round(
                                trace.ratio * 100
                              )}%)`
                            : 'Not mapped in questions'
                        }
                      >
                        <select
                          disabled={readOnly}
                          value={val === null ? '' : String(val)}
                          onChange={(e) => setCell(co.code, col.code, e.target.value)}
                          className={`w-20 px-1.5 py-1.5 rounded-lg border text-xs font-mono font-semibold text-center ${
                            val === 3
                              ? 'bg-blue-50 border-blue-300 text-blue-900'
                              : val === 2
                              ? 'bg-cyan-50 border-cyan-300 text-cyan-900'
                              : val === 1
                              ? 'bg-slate-100 border-slate-300 text-slate-800'
                              : 'bg-white border-slate-200 text-slate-400'
                          } ${readOnly ? 'cursor-default opacity-90' : 'cursor-pointer'}`}
                        >
                          <option value="">—</option>
                          <option value="1">1 (Low)</option>
                          <option value="2">2 (Med)</option>
                          <option value="3">3 (High)</option>
                        </select>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {confirmApprove && !readOnly && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900 mb-2">
              Approve CO–{mode} Matrix?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed mb-5">
              Approving this matrix updates the subject configuration version, records an audit log
              entry, and immediately recalculates all dependent {mode} attainment results.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmApprove(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(true)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
              >
                {saving ? 'Approving...' : 'Confirm & Approve'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
