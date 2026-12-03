import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Save, Trash2 } from 'lucide-react';
import { isExcludedAssessment } from '../services/attainmentEngine';
import {
  AssessmentCategory,
  AssessmentComponent,
  CourseOutcome,
  PoFramework,
  PsoDef,
  SubjectConfig,
} from '../types/academic';

interface SubjectConfigPanelProps {
  subject: SubjectConfig;
  isAdmin: boolean;
  readOnly?: boolean;
  onSaveConfig: (updated: SubjectConfig, summary: string) => Promise<void>;
}

export const SubjectConfigPanel: React.FC<SubjectConfigPanelProps> = ({
  subject,
  isAdmin,
  readOnly = false,
  onSaveConfig,
}) => {
  const sanitizeSubjectDraft = (src: SubjectConfig): SubjectConfig => {
    const cloned = structuredClone(src);
    cloned.assessments = (cloned.assessments ?? []).filter((a) => !isExcludedAssessment(a));
    return cloned;
  };

  const [draft, setDraft] = useState<SubjectConfig>(() => sanitizeSubjectDraft(subject));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(sanitizeSubjectDraft(subject));
    setMessage(null);
    setError(null);
  }, [subject]);

  const cieSeeTotal =
    Number(draft.weights.internalWeight ?? 50) + Number(draft.weights.externalWeight ?? 50);
  const indirectEnabled = Boolean(
    draft.weights.indirectEnabled || draft.weights.mode === 'DIRECT_INDIRECT'
  );
  const directIndirectTotal =
    Number(draft.weights.directWeight ?? 80) + Number(draft.weights.indirectWeight ?? 20);

  const addCo = () => {
    const nextIdx = draft.cos.length + 1;
    const newCo: CourseOutcome = {
      code: `CO${nextIdx}`,
      description: '',
      bloomLevel: 'L2',
      isVerifiedFromSource: true,
    };
    setDraft({ ...draft, cos: [...draft.cos, newCo] });
  };

  const removeCo = (code: string) => {
    setDraft({
      ...draft,
      cos: draft.cos.filter((c) => c.code !== code),
    });
  };

  const addAssessment = () => {
    const id = `comp_${Date.now().toString(36)}`;
    const newComp: AssessmentComponent = {
      id,
      name: 'New Assessment / Lab Component',
      category: 'LAB',
      rawMax: 25,
      scaledMax: 25,
      isRequired: true,
      mappedCos: draft.cos.map((c) => c.code),
      rubricScale: 'DIRECT_MARKS',
    };
    setDraft({ ...draft, assessments: [...draft.assessments, newComp] });
  };

  const addPso = () => {
    const code = `PSO${draft.psos.length + 1}`;
    const newPso: PsoDef = { code, description: '' };
    setDraft({ ...draft, psos: [...draft.psos, newPso] });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    setError(null);
    setMessage(null);

    if (Math.abs(cieSeeTotal - 100) > 0.01) {
      setError(`CIE + SEE weights must total exactly 100% (currently ${cieSeeTotal}%).`);
      return;
    }

    if (indirectEnabled && Math.abs(directIndirectTotal - 100) > 0.01) {
      setError(
        `Direct + Indirect weights must total exactly 100% (currently ${directIndirectTotal}%).`
      );
      return;
    }

    for (const co of draft.cos) {
      const sv = draft.indirectSurveyScores?.[co.code];
      if (sv !== null && sv !== undefined && (Number.isNaN(sv) || sv < 0 || sv > 3)) {
        setError(`Indirect survey score for ${co.code} must be between 0.00 and 3.00 (or blank).`);
        return;
      }
    }

    if (draft.cos.some((c) => !c.description.trim())) {
      setError('Every Course Outcome must have a non-empty description.');
      return;
    }

    setSaving(true);
    try {
      await onSaveConfig(
        {
          ...draft,
          thresholds: {
            ...draft.thresholds,
            absentCountsInDenominator: false,
          },
          weights: {
            ...draft.weights,
            mode: indirectEnabled ? 'DIRECT_INDIRECT' : 'INTERNAL_EXTERNAL',
            indirectEnabled,
          },
        },
        `Updated configuration, COs (${draft.cos.length}), assessments (${draft.assessments.length}), PO framework (${draft.poFramework || 'GAPC_V4_11'}), and VTU 2025 thresholds for ${draft.code}.`
      );
      setMessage(
        `Saved configuration (Version v${draft.configVersion + 1}) and triggered automatic recalculation.`
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Top Save Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Subject Configuration & CO Management
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Config Version v{subject.configVersion} · Independent per-subject CO count, assessment
            scaling, weights, and attainment thresholds (IA3 &amp; CCA excluded).
          </p>
        </div>
        {!readOnly && (
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-60 cursor-pointer shrink-0"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Configuration & Recalculate'}
          </button>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Course Outcomes Editor */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Course Outcomes ({draft.cos.length} COs)
            </h3>
            <p className="text-xs text-slate-500">
              Preserve actual syllabus CO descriptions and subject-specific CO counts.
            </p>
          </div>
          {!readOnly && (
            <button
              type="button"
              onClick={addCo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add CO
            </button>
          )}
        </div>

        <div className="space-y-3">
          {draft.cos.map((co, idx) => (
            <div
              key={co.code}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start pb-3 border-b border-slate-100 last:border-0 last:pb-0"
            >
              <div className="md:col-span-2 flex items-center gap-2">
                <input
                  type="text"
                  disabled={readOnly}
                  value={co.code}
                  onChange={(e) => {
                    const next = [...draft.cos];
                    next[idx] = { ...co, code: e.target.value.toUpperCase() };
                    setDraft({ ...draft, cos: next });
                  }}
                  className="w-20 px-2.5 py-2 rounded-xl border border-slate-200 font-mono text-xs font-bold text-[#0F2952] disabled:bg-slate-50"
                />
                <input
                  type="text"
                  disabled={readOnly}
                  value={co.bloomLevel ?? ''}
                  placeholder="L2"
                  onChange={(e) => {
                    const next = [...draft.cos];
                    next[idx] = { ...co, bloomLevel: e.target.value };
                    setDraft({ ...draft, cos: next });
                  }}
                  className="w-16 px-2 py-2 rounded-xl border border-slate-200 text-xs disabled:bg-slate-50"
                />
              </div>
              <div className="md:col-span-8">
                <input
                  type="text"
                  disabled={readOnly}
                  value={co.description}
                  onChange={(e) => {
                    const next = [...draft.cos];
                    next[idx] = {
                      ...co,
                      description: e.target.value,
                      isVerifiedFromSource: true,
                    };
                    setDraft({ ...draft, cos: next });
                  }}
                  placeholder="Enter exact syllabus CO description..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs disabled:bg-slate-50"
                />
              </div>
              <div className="md:col-span-2 flex items-center justify-end gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={co.isVerifiedFromSource}
                    onChange={(e) => {
                      const next = [...draft.cos];
                      next[idx] = { ...co, isVerifiedFromSource: e.target.checked };
                      setDraft({ ...draft, cos: next });
                    }}
                  />
                  Verified
                </label>
                {!readOnly && draft.cos.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeCo(co.code)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Assessment Components */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Assessment Components & Scaling
            </h3>
            <p className="text-xs text-slate-500">
              Configure raw maximum marks and scaled contribution independently for this subject.
            </p>
          </div>
          {!readOnly && (
            <button
              type="button"
              onClick={addAssessment}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Component
            </button>
          )}
        </div>

        <div className="overflow-x-auto erp-scroll">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-3">Component Name</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Raw Max</th>
                <th className="py-2.5 px-3">Scaled Max</th>
                <th className="py-2.5 px-3">Scale Mode</th>
                <th className="py-2.5 px-3">Paper Choice</th>
                <th className="py-2.5 px-3">Required</th>
                <th className="py-2.5 px-3 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {draft.assessments.map((asm, idx) => (
                <tr key={asm.id}>
                  <td className="py-2.5 px-3">
                    <input
                      type="text"
                      disabled={readOnly}
                      value={asm.name}
                      onChange={(e) => {
                        const next = [...draft.assessments];
                        next[idx] = { ...asm, name: e.target.value };
                        setDraft({ ...draft, assessments: next });
                      }}
                      className="w-full min-w-[220px] px-2.5 py-1.5 rounded-lg border border-slate-200 disabled:bg-slate-50"
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <select
                      disabled={readOnly}
                      value={asm.category}
                      onChange={(e) => {
                        const next = [...draft.assessments];
                        next[idx] = {
                          ...asm,
                          category: e.target.value as AssessmentCategory,
                        };
                        setDraft({ ...draft, assessments: next });
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-slate-50"
                    >
                      <option value="IA1">IA1</option>
                      <option value="IA2">IA2</option>
                      <option value="LAB">LAB</option>
                      <option value="PROJECT">PROJECT</option>
                      <option value="SEE">SEE</option>
                      <option value="INDIRECT">INDIRECT</option>
                    </select>
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      min={1}
                      step="0.5"
                      disabled={readOnly}
                      value={asm.rawMax}
                      onChange={(e) => {
                        const next = [...draft.assessments];
                        next[idx] = { ...asm, rawMax: Number(e.target.value) };
                        setDraft({ ...draft, assessments: next });
                      }}
                      className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono disabled:bg-slate-50"
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      disabled={readOnly}
                      value={asm.scaledMax}
                      onChange={(e) => {
                        const next = [...draft.assessments];
                        next[idx] = { ...asm, scaledMax: Number(e.target.value) };
                        setDraft({ ...draft, assessments: next });
                      }}
                      className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono disabled:bg-slate-50"
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <select
                      disabled={readOnly}
                      value={asm.rubricScale || 'DIRECT_MARKS'}
                      onChange={(e) => {
                        const next = [...draft.assessments];
                        next[idx] = {
                          ...asm,
                          rubricScale: e.target.value as 'SYLLABUS_1_5' | 'DIRECT_MARKS',
                        };
                        setDraft({ ...draft, assessments: next });
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-slate-50"
                    >
                      <option value="DIRECT_MARKS">Direct Marks</option>
                      <option value="SYLLABUS_1_5">Syllabus 1–5 Rubric</option>
                    </select>
                  </td>
                  <td className="py-2.5 px-3">
                    <select
                      disabled={readOnly}
                      value={asm.choiceScheme || 'ALL_REQUIRED'}
                      onChange={(e) => {
                        const next = [...draft.assessments];
                        next[idx] = {
                          ...asm,
                          choiceScheme: e.target.value as
                            | 'ANY_2_OF_4'
                            | 'VTU_5_MODULES_OR'
                            | 'ALL_REQUIRED',
                        };
                        setDraft({ ...draft, assessments: next });
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-slate-50"
                    >
                      <option value="ALL_REQUIRED">All Required</option>
                      <option value="ANY_2_OF_4">Any 2 of 4 (1a–4c, 50M)</option>
                      <option value="VTU_5_MODULES_OR">VTU 5 Modules OR (1a–10c, 100M)</option>
                    </select>
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="checkbox"
                      disabled={readOnly}
                      checked={asm.isRequired}
                      onChange={(e) => {
                        const next = [...draft.assessments];
                        next[idx] = { ...asm, isRequired: e.target.checked };
                        setDraft({ ...draft, assessments: next });
                      }}
                    />
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            assessments: draft.assessments.filter((a) => a.id !== asm.id),
                          })
                        }
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Weights & Thresholds */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">
              CO Weighting &amp; Course Exit Survey (VTU 2025)
            </h3>
            {!isAdmin && (
              <span className="text-[11px] text-amber-700 font-medium">
                Admin approval required to change weights
              </span>
            )}
          </div>

          <div className="space-y-4 text-xs">
            {/* Course-Type Presets */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-600">
                VTU 2025 Course-Type Direct CO Presets
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      weights: { ...draft.weights, internalWeight: 50, externalWeight: 50 },
                    })
                  }
                  className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer disabled:opacity-60 ${
                    draft.weights.internalWeight === 50 && draft.weights.externalWeight === 50
                      ? 'bg-blue-50 border-blue-400 text-[#0F2952]'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Theory / IPCC / Lab (50% CIE + 50% SEE)
                </button>
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      weights: { ...draft.weights, internalWeight: 100, externalWeight: 0 },
                    })
                  }
                  className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer disabled:opacity-60 ${
                    draft.weights.internalWeight === 100 && draft.weights.externalWeight === 0
                      ? 'bg-blue-50 border-blue-400 text-[#0F2952]'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  CIE-Only Course (100% CIE + 0% SEE)
                </button>
              </div>
            </div>

            {/* Stage 1: CIE + SEE */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  CIE / Internal Weight (%)
                </label>
                <input
                  type="number"
                  disabled={!isAdmin}
                  value={draft.weights.internalWeight}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      weights: { ...draft.weights, internalWeight: Number(e.target.value) },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  SEE / External Weight (%)
                </label>
                <input
                  type="number"
                  disabled={!isAdmin}
                  value={draft.weights.externalWeight}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      weights: { ...draft.weights, externalWeight: Number(e.target.value) },
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono disabled:bg-slate-50"
                />
              </div>
            </div>
            <div
              className={`font-mono font-semibold ${
                Math.abs(cieSeeTotal - 100) <= 0.01 ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              Direct CO Weights: {cieSeeTotal}% (must equal 100%)
            </div>

            {/* Stage 2: Direct + Indirect Survey */}
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={indirectEnabled}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      weights: {
                        ...draft.weights,
                        indirectEnabled: e.target.checked,
                        mode: e.target.checked ? 'DIRECT_INDIRECT' : 'INTERNAL_EXTERNAL',
                      },
                    })
                  }
                />
                <span>Include Course Exit Survey (Indirect CO · default 80% Direct / 20% Indirect)</span>
              </label>

              {indirectEnabled && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Direct CO Weight (%)
                      </label>
                      <input
                        type="number"
                        disabled={!isAdmin}
                        value={draft.weights.directWeight}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            weights: { ...draft.weights, directWeight: Number(e.target.value) },
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Indirect Survey Weight (%)
                      </label>
                      <input
                        type="number"
                        disabled={!isAdmin}
                        value={draft.weights.indirectWeight}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            weights: { ...draft.weights, indirectWeight: Number(e.target.value) },
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono disabled:bg-slate-50"
                      />
                    </div>
                  </div>
                  <div
                    className={`font-mono font-semibold ${
                      Math.abs(directIndirectTotal - 100) <= 0.01
                        ? 'text-emerald-700'
                        : 'text-red-600'
                    }`}
                  >
                    Direct + Indirect Total: {directIndirectTotal}% (must equal 100%)
                  </div>

                  {/* Per-CO Course Exit Survey Score Entry (0.00–3.00) */}
                  <div className="pt-2 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-600">
                      Course Exit Survey Indirect CO Levels (0.00 – 3.00 scale · Blank falls back to 100% Direct)
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {draft.cos.map((co) => {
                        const val = draft.indirectSurveyScores?.[co.code];
                        return (
                          <div key={co.code}>
                            <label className="block text-[10px] font-mono font-bold text-[#0F2952] mb-1">
                              {co.code}
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              max={3}
                              placeholder="NULL"
                              disabled={readOnly}
                              value={val === null || val === undefined ? '' : val}
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                setDraft({
                                  ...draft,
                                  indirectSurveyScores: {
                                    ...(draft.indirectSurveyScores ?? {}),
                                    [co.code]: raw === '' ? null : Number(raw),
                                  },
                                });
                              }}
                              className="w-full px-2 py-1.5 rounded-lg border border-slate-200 font-mono text-xs bg-white disabled:bg-slate-50"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <h3 className="text-base font-bold text-slate-900">
            Attainment Thresholds &amp; NBA PO Framework
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                CIE Question Qualifying (%)
              </label>
              <input
                type="number"
                disabled={readOnly}
                value={draft.thresholds.questionQualifyingPct}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    thresholds: {
                      ...draft.thresholds,
                      questionQualifyingPct: Number(e.target.value),
                    },
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                SEE Total Qualifying (%)
              </label>
              <input
                type="number"
                disabled={readOnly}
                value={draft.thresholds.seeQualifyingPct ?? 35}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    thresholds: {
                      ...draft.thresholds,
                      seeQualifyingPct: Number(e.target.value),
                    },
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Level 3 Min (%)
              </label>
              <input
                type="number"
                disabled={readOnly}
                value={draft.thresholds.level3MinPct}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    thresholds: { ...draft.thresholds, level3MinPct: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Level 2 Min (%)
              </label>
              <input
                type="number"
                disabled={readOnly}
                value={draft.thresholds.level2MinPct}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    thresholds: { ...draft.thresholds, level2MinPct: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Level 1 Min (%)
              </label>
              <input
                type="number"
                disabled={readOnly}
                value={draft.thresholds.level1MinPct}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    thresholds: { ...draft.thresholds, level1MinPct: Number(e.target.value) },
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono disabled:bg-slate-50"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2 text-xs">
            <label className="block font-semibold text-slate-700">
              Program Outcomes Framework
            </label>
            <select
              disabled={readOnly}
              value={draft.poFramework ?? 'GAPC_V4_11'}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  poFramework: e.target.value as PoFramework,
                })
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-medium disabled:bg-slate-50"
            >
              <option value="GAPC_V4_11">
                NBA Revised SAR 2025 (GAPC v4.0) — 11 POs (Recommended)
              </option>
              <option value="GAPC_V3_12">
                Legacy NBA Framework (GAPC v3) — 12 POs
              </option>
            </select>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600">
            <strong>VTU 2025 &amp; NBA GAPC v4.0 Null Policy:</strong> Blank/NULL marks, absent
            students (AB), and unchosen optional questions are strictly excluded from both
            numerator and denominator. Only explicit numeric <span className="font-mono">0</span>{' '}
            counts as attempted zero. IA3 and CCA are excluded completely.
          </div>
        </div>
      </div>

      {/* Department PSOs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">Department-Defined PSOs</h3>
          {isAdmin && (
            <button
              type="button"
              onClick={addPso}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add PSO
            </button>
          )}
        </div>
        <div className="space-y-2.5 text-xs">
          {draft.psos.map((pso, idx) => (
            <div key={pso.code} className="flex items-center gap-3">
              <span className="font-mono font-bold text-[#0F2952] w-14">{pso.code}</span>
              <input
                type="text"
                disabled={!isAdmin}
                value={pso.description}
                onChange={(e) => {
                  const next = [...draft.psos];
                  next[idx] = { ...pso, description: e.target.value };
                  setDraft({ ...draft, psos: next });
                }}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 disabled:bg-slate-50"
              />
            </div>
          ))}
        </div>
      </div>
    </form>
  );
};
