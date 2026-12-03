import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  LayoutGrid,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  buildStandard100MarkSeeQuestions,
  buildStandard50MarkIaQuestions,
  getProgramOutcomes,
  SEE_MODULE_PAIRS,
} from '../data/subjectTemplates';
import {
  deriveCoPoPsoFromQuestions,
  getQuestionMainGroup,
  isExcludedAssessment,
} from '../services/attainmentEngine';
import {
  AssessmentComponent,
  CoAllocation,
  QuestionItem,
  QuestionPaper,
  StorageFileCategory,
  StorageFileRecord,
  SubjectConfig,
} from '../types/academic';

interface QuestionPaperPanelProps {
  subject: SubjectConfig;
  questionPapers: QuestionPaper[];
  readOnly?: boolean;
  storageFiles?: StorageFileRecord[];
  onSaveQuestionPaper: (qp: QuestionPaper) => Promise<void>;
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

export const QuestionPaperPanel: React.FC<QuestionPaperPanelProps> = ({
  subject,
  questionPapers,
  readOnly = false,
  storageFiles = [],
  onSaveQuestionPaper,
  onUploadCloudFile,
  onDeleteCloudFile,
}) => {
  const safeAssessments = useMemo(
    () =>
      (Array.isArray(subject?.assessments) ? subject.assessments : []).filter(
        (a) => !isExcludedAssessment(a)
      ),
    [subject?.assessments]
  );
  const safeQuestionPapers = Array.isArray(questionPapers) ? questionPapers : [];
  const [selectedAsmId, setSelectedAsmId] = useState<string>(
    safeAssessments[0]?.id ?? ''
  );
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const qpFileInputRef = useRef<HTMLInputElement | null>(null);

  const poDefs = useMemo(
    () => getProgramOutcomes(subject.poFramework),
    [subject.poFramework]
  );

  const selectedAsm: AssessmentComponent | undefined = safeAssessments.find(
    (a) => a.id === selectedAsmId
  );

  const isIaChoice = selectedAsm?.choiceScheme === 'ANY_2_OF_4';
  const isSeeChoice = selectedAsm?.choiceScheme === 'VTU_5_MODULES_OR';
  const isGroupedChoicePaper = isIaChoice || isSeeChoice;
  const maxGroupCount = isSeeChoice ? 10 : 4;

  useEffect(() => {
    const qp = safeQuestionPapers.find((q) => q.assessmentId === selectedAsmId);
    setQuestions(qp && Array.isArray(qp.questions) ? structuredClone(qp.questions) : []);
    setError(null);
    setSavedMsg(null);
  }, [selectedAsmId, safeQuestionPapers]);

  const previewQps = useMemo(() => {
    const list = questionPapers.filter((q) => q.assessmentId !== selectedAsmId);
    if (selectedAsm) {
      list.push({
        assessmentId: selectedAsm.id,
        assessmentName: selectedAsm.name,
        questions,
        updatedAt: new Date().toISOString(),
      });
    }
    return list;
  }, [questionPapers, selectedAsmId, selectedAsm, questions]);

  const derivedPreview = useMemo(
    () => deriveCoPoPsoFromQuestions(subject, previewQps),
    [subject, previewQps]
  );

  const groupTotals = useMemo(() => {
    const totals: Record<number, { sum: number; count: number; subNos: string[]; items: Array<{ q: QuestionItem; idx: number }> }> = {};
    for (let g = 1; g <= maxGroupCount; g++) {
      totals[g] = { sum: 0, count: 0, subNos: [], items: [] };
    }
    questions.forEach((q, idx) => {
      const g = getQuestionMainGroup(q, maxGroupCount);
      if (g && totals[g]) {
        totals[g].sum = Number((totals[g].sum + Number(q.maxMarks || 0)).toFixed(2));
        totals[g].count += 1;
        totals[g].subNos.push(q.questionNo);
        totals[g].items.push({ q, idx });
      }
    });
    return totals;
  }, [questions, maxGroupCount]);

  const targetMarksPerGroup = useMemo(() => {
    if (!selectedAsm) return 0;
    if (isIaChoice) return Number((selectedAsm.rawMax / 2).toFixed(2)); // 25 for 50-mark IA
    if (isSeeChoice) return Number((selectedAsm.rawMax / 5).toFixed(2)); // 20 for 100-mark SEE
    return 0;
  }, [selectedAsm, isIaChoice, isSeeChoice]);

  const loadStandardIaTemplate = () => {
    if (readOnly || !selectedAsm) return;
    const cat = selectedAsm.category === 'IA2' ? 'IA2' : 'IA1';
    setQuestions(
      buildStandard50MarkIaQuestions(selectedAsm.id, cat, subject.id, subject.cos)
    );
    setError(null);
    setSavedMsg(
      'Loaded standard 1a–4c blueprint (Q1–Q4 × 25 marks each; any 2 main questions = 50 marks). Adjust sub-question marks & CO splits, then save.'
    );
  };

  const loadStandardSeeTemplate = () => {
    if (readOnly || !selectedAsm) return;
    setQuestions(
      buildStandard100MarkSeeQuestions(selectedAsm.id, subject.id, subject.cos)
    );
    setError(null);
    setSavedMsg(
      'Loaded VTU 5-Module SEE blueprint (1a–1c OR 2a–2c through 9a–9c OR 10a–10c; 20 marks per main question = 100 marks). Adjust sub-question marks & CO splits, then save.'
    );
  };

  const addQuestionToGroup = (group?: number) => {
    if (readOnly) return;
    const idx = questions.length + 1;
    const defaultCo = subject.cos[0]?.code ?? 'CO1';
    const existingCount = group ? (groupTotals[group]?.count ?? 0) : 0;
    const nextLetter = String.fromCharCode(97 + existingCount); // a, b, c, d...
    const qNo = group ? `${group}${nextLetter}` : `Q${idx}`;
    const newQ: QuestionItem = {
      id: `${selectedAsmId}_q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      questionNo: qNo,
      mainQuestionGroup: group,
      label: group ? `${selectedAsm?.category} Q${group}(${nextLetter})` : `Question ${idx}`,
      maxMarks: 5,
      questionType: selectedAsm?.category === 'LAB' ? 'LAB_TASK' : 'THEORY',
      coAllocations: [{ coCode: defaultCo, allocatedMax: 5 }],
      poMappings: ['PO1', 'PO2'],
      psoMappings: ['PSO1'],
    };
    setQuestions([...questions, newQ]);
  };

  const assignSingleCo = (qIdx: number, coCode: string) => {
    if (readOnly) return;
    const next = [...questions];
    const q = { ...next[qIdx] };
    q.coAllocations = [{ coCode, allocatedMax: q.maxMarks }];
    next[qIdx] = q;
    setQuestions(next);
  };

  const toggleCoAllocation = (qIdx: number, coCode: string) => {
    if (readOnly) return;
    const next = [...questions];
    const q = { ...next[qIdx] };
    const exists = q.coAllocations.some((a) => a.coCode === coCode);
    let updatedAlloc: CoAllocation[];

    if (exists) {
      updatedAlloc = q.coAllocations.filter((a) => a.coCode !== coCode);
    } else {
      updatedAlloc = [...q.coAllocations, { coCode, allocatedMax: 0 }];
    }

    if (updatedAlloc.length > 0) {
      const share = Number((q.maxMarks / updatedAlloc.length).toFixed(2));
      updatedAlloc = updatedAlloc.map((a, i) => ({
        ...a,
        allocatedMax:
          i === updatedAlloc.length - 1
            ? Number((q.maxMarks - share * (updatedAlloc.length - 1)).toFixed(2))
            : share,
      }));
    }

    q.coAllocations = updatedAlloc;
    next[qIdx] = q;
    setQuestions(next);
  };

  const toggleOutcomeTag = (qIdx: number, field: 'poMappings' | 'psoMappings', code: string) => {
    if (readOnly) return;
    const next = [...questions];
    const q = { ...next[qIdx] };
    const current = q[field] ?? [];
    q[field] = current.includes(code)
      ? current.filter((c) => c !== code)
      : [...current, code];
    next[qIdx] = q;
    setQuestions(next);
  };

  const updateAllocatedMax = (qIdx: number, coCode: string, val: number) => {
    if (readOnly) return;
    const next = [...questions];
    const q = { ...next[qIdx] };
    q.coAllocations = q.coAllocations.map((a) =>
      a.coCode === coCode ? { ...a, allocatedMax: val } : a
    );
    next[qIdx] = q;
    setQuestions(next);
  };

  const handleSave = async () => {
    if (!selectedAsm || readOnly) return;
    setError(null);
    setSavedMsg(null);

    for (const q of questions) {
      if (q.coAllocations.length === 0) {
        setError(`Question "${q.questionNo}" must be mapped to at least one CO.`);
        return;
      }
      const allocSum = q.coAllocations.reduce((s, a) => s + Number(a.allocatedMax), 0);
      if (Math.abs(allocSum - q.maxMarks) > 0.05) {
        setError(
          `Question "${q.questionNo}" CO allocations sum to ${allocSum}, which must equal its Max Marks (${q.maxMarks}) to prevent double-counting.`
        );
        return;
      }
    }

    if (isIaChoice) {
      const target = targetMarksPerGroup; // 25
      for (let g = 1; g <= 4; g++) {
        if (groupTotals[g].count === 0) {
          setError(`Main Question Q${g} (${g}a, ${g}b, ${g}c) has no sub-questions configured.`);
          return;
        }
        if (Math.abs(groupTotals[g].sum - target) > 0.05) {
          setError(
            `Main Question Q${g} (${groupTotals[g].subNos.join(', ')}) totals ${groupTotals[g].sum} marks, which must equal ${target} marks so any 2 questions = ${selectedAsm.rawMax} marks.`
          );
          return;
        }
      }
    }

    if (isSeeChoice) {
      const target = targetMarksPerGroup; // 20
      for (let g = 1; g <= 10; g++) {
        if (groupTotals[g].count === 0) {
          setError(`SEE Question Q${g} (${g}a, ${g}b, ${g}c) has no sub-questions configured.`);
          return;
        }
        if (Math.abs(groupTotals[g].sum - target) > 0.05) {
          setError(
            `SEE Question Q${g} (${groupTotals[g].subNos.join(', ')}) totals ${groupTotals[g].sum} marks, which must equal ${target} marks so 5 chosen questions = ${selectedAsm.rawMax} marks.`
          );
          return;
        }
      }
    }

    setSaving(true);
    try {
      await onSaveQuestionPaper({
        assessmentId: selectedAsm.id,
        assessmentName: selectedAsm.name,
        questions,
        updatedAt: new Date().toISOString(),
      });
      setSavedMsg(
        `Saved ${questions.length} question(s) for ${selectedAsm.name} and automatically updated CO, CO–PO, CO–PSO, PO, and PSO attainment.`
      );
    } finally {
      setSaving(false);
    }
  };

  const qpAttachments = useMemo(
    () =>
      (Array.isArray(storageFiles) ? storageFiles : []).filter(
        (f) =>
          f.category === 'QUESTION_PAPER' &&
          f.subjectId === subject.id &&
          (!f.assessmentId || f.assessmentId === selectedAsmId)
      ),
    [storageFiles, subject.id, selectedAsmId]
  );

  const handleUploadQpFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUploadCloudFile || !selectedAsm) return;
    setError(null);
    setSavedMsg(null);
    setUploadingFile(true);
    try {
      const rec = await onUploadCloudFile({
        file,
        fileName: `${subject.code}_${selectedAsm.category}_${file.name}`,
        contentType: file.type || 'application/pdf',
        category: 'QUESTION_PAPER',
        subjectId: subject.id,
        assessmentId: selectedAsm.id,
      });
      setSavedMsg(`Uploaded reference document "${rec.name}" to Firebase Storage.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload question paper file.');
    } finally {
      setUploadingFile(false);
      if (qpFileInputRef.current) qpFileInputRef.current.value = '';
    }
  };

  const handleRemoveQpFile = async (rec: StorageFileRecord) => {
    if (!onDeleteCloudFile || readOnly) return;
    setError(null);
    setUploadingFile(true);
    try {
      await onDeleteCloudFile(rec);
      setSavedMsg(`Removed "${rec.name}" from Firebase Storage.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed deleting document.');
    } finally {
      setUploadingFile(false);
    }
  };

  const totalQMarks = questions.reduce((s, q) => s + Number(q.maxMarks || 0), 0);

  const rescaleCoAllocations = (
    allocs: CoAllocation[],
    newMax: number
  ): CoAllocation[] => {
    if (allocs.length === 0) return allocs;
    if (allocs.length === 1) {
      return [{ ...allocs[0], allocatedMax: newMax }];
    }
    const oldSum = allocs.reduce((s, a) => s + Number(a.allocatedMax || 0), 0);
    if (oldSum <= 0) {
      const share = Number((newMax / allocs.length).toFixed(2));
      return allocs.map((a, i) => ({
        ...a,
        allocatedMax:
          i === allocs.length - 1
            ? Number((newMax - share * (allocs.length - 1)).toFixed(2))
            : share,
      }));
    }
    let running = 0;
    return allocs.map((a, i) => {
      if (i === allocs.length - 1) {
        return { ...a, allocatedMax: Number(Math.max(0, newMax - running).toFixed(2)) };
      }
      const scaled = Number(((Number(a.allocatedMax || 0) / oldSum) * newMax).toFixed(2));
      running += scaled;
      return { ...a, allocatedMax: scaled };
    });
  };

  const applyGroupMarkSplit = (group: number, split: number[]) => {
    if (readOnly) return;
    const items = groupTotals[group]?.items ?? [];
    if (items.length < split.length) return;
    const next = [...questions];
    items.forEach(({ q, idx }, i) => {
      const targetMax = i < split.length ? split[i] : 0;
      next[idx] = {
        ...q,
        maxMarks: targetMax,
        coAllocations: rescaleCoAllocations(q.coAllocations, targetMax),
      };
    });
    setQuestions(next);
    setError(null);
  };

  const renderQuestionRow = (q: QuestionItem, idx: number) => {
    const allocSum = q.coAllocations.reduce((s, a) => s + Number(a.allocatedMax), 0);
    const sumValid = Math.abs(allocSum - q.maxMarks) <= 0.05;
    const singleCo = q.coAllocations.length === 1 ? q.coAllocations[0].coCode : null;

    return (
      <div
        key={q.id}
        className="p-4 rounded-xl border border-slate-200 bg-slate-50/40 space-y-3 text-xs"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Sub-Question
            </label>
            <input
              type="text"
              disabled={readOnly}
              value={q.questionNo}
              onChange={(e) => {
                const val = e.target.value;
                const next = [...questions];
                const detectedG = getQuestionMainGroup(
                  { questionNo: val, mainQuestionGroup: undefined },
                  maxGroupCount
                );
                next[idx] = {
                  ...q,
                  questionNo: val,
                  mainQuestionGroup: detectedG ?? q.mainQuestionGroup,
                };
                setQuestions(next);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono font-semibold disabled:bg-slate-100"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Description / Topic
            </label>
            <input
              type="text"
              disabled={readOnly}
              value={q.label}
              onChange={(e) => {
                const next = [...questions];
                next[idx] = { ...q, label: e.target.value };
                setQuestions(next);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-slate-100"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Marks Split
            </label>
            <input
              type="number"
              step="0.5"
              min={0}
              disabled={readOnly}
              value={Number.isNaN(q.maxMarks) ? '' : q.maxMarks}
              onChange={(e) => {
                const raw = e.target.value;
                const maxMarks = raw === '' ? 0 : Math.max(0, Number(raw));
                const next = [...questions];
                const updatedAlloc = rescaleCoAllocations(q.coAllocations, maxMarks);
                next[idx] = { ...q, maxMarks, coAllocations: updatedAlloc };
                setQuestions(next);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono disabled:bg-slate-100"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              {isGroupedChoicePaper ? 'Quick CO Assignment' : 'Type'}
            </label>
            {isGroupedChoicePaper ? (
              <select
                disabled={readOnly}
                value={singleCo || '__MULTI__'}
                onChange={(e) => {
                  if (e.target.value !== '__MULTI__') {
                    assignSingleCo(idx, e.target.value);
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono font-semibold text-[#0F2952] disabled:bg-slate-100"
              >
                {subject.cos.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({q.maxMarks} Marks)
                  </option>
                ))}
                {!singleCo && <option value="__MULTI__">Multi-CO Split</option>}
              </select>
            ) : (
              <select
                disabled={readOnly}
                value={q.questionType}
                onChange={(e) => {
                  const next = [...questions];
                  next[idx] = {
                    ...q,
                    questionType: e.target.value as QuestionItem['questionType'],
                  };
                  setQuestions(next);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-slate-100"
              >
                <option value="THEORY">Theory</option>
                <option value="PROBLEM">Problem Solving</option>
                <option value="GATE">GATE Question</option>
                <option value="LAB_TASK">Lab Implementation</option>
                <option value="VIVA">Viva Voce</option>
                <option value="RUBRIC">Syllabus Rubric (1–5)</option>
              </select>
            )}
          </div>
          <div className="md:col-span-1 flex justify-end pt-4">
            {!readOnly && (
              <button
                type="button"
                onClick={() => setQuestions(questions.filter((item) => item.id !== q.id))}
                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* CO Allocation Bar */}
        <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-600">
              Mapped CO &amp; Marks Split:
            </span>
            {(Array.isArray(subject?.cos) ? subject.cos : []).map((co) => {
              const alloc = (q.coAllocations ?? []).find((a) => a.coCode === co.code);
              return (
                <div
                  key={co.code}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${
                    alloc
                      ? 'bg-blue-50 border-blue-300 text-blue-900'
                      : 'bg-white border-slate-200 text-slate-500'
                  }`}
                >
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => toggleCoAllocation(idx, co.code)}
                    className="font-mono font-semibold cursor-pointer disabled:cursor-default"
                  >
                    {co.code}
                  </button>
                  {alloc && (
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={q.maxMarks}
                      disabled={readOnly}
                      value={alloc.allocatedMax}
                      onChange={(e) =>
                        updateAllocatedMax(idx, co.code, Number(e.target.value))
                      }
                      className="w-12 px-1 py-0.5 rounded border border-blue-200 bg-white font-mono text-[11px] disabled:bg-slate-100"
                    />
                  )}
                </div>
              );
            })}
          </div>
          <div
            className={`font-mono text-[11px] font-semibold ${
              sumValid ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            CO Split: {allocSum} / {q.maxMarks} M
          </div>
        </div>

        {/* PO & PSO Tags */}
        <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-600 mr-1">
            PO / PSO Tags:
          </span>
          {poDefs.map((po) => {
            const active = (q.poMappings ?? []).includes(po.code);
            return (
              <button
                key={po.code}
                type="button"
                disabled={readOnly}
                onClick={() => toggleOutcomeTag(idx, 'poMappings', po.code)}
                title={po.title}
                className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold border transition-colors ${
                  active
                    ? 'bg-teal-50 border-teal-400 text-teal-900'
                    : 'bg-white border-slate-200 text-slate-400'
                } ${readOnly ? 'cursor-default' : 'cursor-pointer hover:border-teal-300'}`}
              >
                {po.code}
              </button>
            );
          })}
          {subject.psos.map((pso) => {
            const active = (q.psoMappings ?? []).includes(pso.code);
            return (
              <button
                key={pso.code}
                type="button"
                disabled={readOnly}
                onClick={() => toggleOutcomeTag(idx, 'psoMappings', pso.code)}
                title={pso.description}
                className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold border transition-colors ${
                  active
                    ? 'bg-indigo-50 border-indigo-400 text-indigo-900'
                    : 'bg-white border-slate-200 text-slate-400'
                } ${readOnly ? 'cursor-default' : 'cursor-pointer hover:border-indigo-300'}`}
              >
                {pso.code}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Question Selection, Sub-Question CO Marks Split & Auto-Mapping
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isIaChoice
              ? '50-Mark IA Blueprint: Q1–Q4 (1a–1c, 2a–2c, 3a–3c, 4a–4c). Split sub-question marks & COs freely while keeping 25 marks per main question.'
              : isSeeChoice
              ? '100-Mark SEE Blueprint: 5 Modules (1a–1c OR 2a–2c through 9a–9c OR 10a–10c). Split sub-question marks & COs freely while keeping 20 marks per main question.'
              : 'Assign COs, max marks, and PO/PSO tags per question. CO–PO and CO–PSO matrices update automatically from question CO weights.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedAsmId}
            onChange={(e) => setSelectedAsmId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
          >
            {safeAssessments.map((asm) => (
              <option key={asm.id} value={asm.id}>
                {asm.category} · {asm.name} (Max {asm.rawMax})
              </option>
            ))}
          </select>
          {!readOnly && (
            <>
              {(selectedAsm?.category === 'IA1' || selectedAsm?.category === 'IA2') && (
                <button
                  type="button"
                  onClick={loadStandardIaTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-800 hover:bg-blue-100 cursor-pointer"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Load 1a–4c (50M)
                </button>
              )}
              {selectedAsm?.category === 'SEE' && selectedAsm.rawMax === 100 && (
                <button
                  type="button"
                  onClick={loadStandardSeeTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-800 hover:bg-blue-100 cursor-pointer"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Load 1a–10c (SEE 100M)
                </button>
              )}
              {!isGroupedChoicePaper && (
                <button
                  type="button"
                  onClick={() => addQuestionToGroup(undefined)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Question
                </button>
              )}
              {!readOnly && onUploadCloudFile && (
                <>
                  <input
                    ref={qpFileInputRef}
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                    onChange={handleUploadQpFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingFile}
                    onClick={() => qpFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-teal-200 bg-teal-50 text-xs font-semibold text-teal-900 hover:bg-teal-100 cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingFile ? 'Uploading...' : 'Upload QP PDF'}
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save & Auto-Map'}
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {savedMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      {qpAttachments.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
          <div className="text-xs font-bold text-slate-800 flex items-center gap-2">
            <FileText className="w-4 h-4 text-teal-700" />
            <span>
              Stored Question Paper Documents ({qpAttachments.length})
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {qpAttachments.map((f) => (
              <div
                key={f.id}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{f.name}</div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {(f.sizeBytes / 1024).toFixed(1)} KB · {f.uploadedByName}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {f.downloadUrl && !f.downloadUrl.startsWith('local://unavailable') && (
                    <a
                      href={f.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={f.name}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 font-semibold"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Open
                    </a>
                  )}
                  {!readOnly && onDeleteCloudFile && (
                    <button
                      type="button"
                      disabled={uploadingFile}
                      onClick={() => handleRemoveQpFile(f)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                      title="Delete question paper document"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* IA 4-Question Balance Cards */}
      {isIaChoice && selectedAsm && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((g) => {
            const info = groupTotals[g];
            const balanced = Math.abs(info.sum - targetMarksPerGroup) <= 0.05 && info.count > 0;
            return (
              <div
                key={g}
                className={`p-3.5 rounded-2xl border text-xs ${
                  balanced ? 'bg-white border-slate-200' : 'bg-amber-50/70 border-amber-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-[#0F2952]">Main Q{g}</span>
                  <span
                    className={`font-mono font-bold ${
                      balanced ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {info.sum} / {targetMarksPerGroup} M
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1 truncate">
                  {info.subNos.length > 0 ? info.subNos.join(', ') : `No ${g}a/${g}b/${g}c items`}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SEE 5-Module OR Balance Cards */}
      {isSeeChoice && selectedAsm && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {SEE_MODULE_PAIRS.map((mod) => {
            const oddInfo = groupTotals[mod.odd];
            const evenInfo = groupTotals[mod.even];
            const oddOk = Math.abs(oddInfo.sum - targetMarksPerGroup) <= 0.05 && oddInfo.count > 0;
            const evenOk = Math.abs(evenInfo.sum - targetMarksPerGroup) <= 0.05 && evenInfo.count > 0;
            return (
              <div
                key={mod.module}
                className={`p-3.5 rounded-2xl border text-xs space-y-1.5 ${
                  oddOk && evenOk
                    ? 'bg-white border-slate-200'
                    : 'bg-amber-50/70 border-amber-300'
                }`}
              >
                <div className="font-bold text-[#0F2952]">Module {mod.module}</div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-mono text-slate-600">Q{mod.odd} (a–c)</span>
                  <span className={`font-mono font-bold ${oddOk ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {oddInfo.sum}/{targetMarksPerGroup}M
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-mono text-slate-600">Q{mod.even} (a–c)</span>
                  <span className={`font-mono font-bold ${evenOk ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {evenInfo.sum}/{targetMarksPerGroup}M
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Auto-Derived Live Mapping Summary */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Sparkles className="w-4 h-4 text-blue-600" />
            <span>Auto-Derived CO → PO/PSO Mapping Formula Preview</span>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            r = Marks(COᵢ ∩ POⱼ) / Total(COᵢ) · ≥60%→3 · 30–59.99%→2 · 1–29.99%→1 · &lt;1%→0
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {subject.cos.map((co) => {
            const poHits = derivedPreview.poDerivations.filter((d) => d.coCode === co.code);
            const psoHits = derivedPreview.psoDerivations.filter((d) => d.coCode === co.code);
            return (
              <div
                key={co.code}
                className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1"
              >
                <div className="font-mono font-bold text-[#0F2952]">{co.code}</div>
                <div className="text-[11px] text-slate-600">
                  POs:{' '}
                  {poHits.length > 0
                    ? poHits.map((h) => `${h.targetCode}(L${h.level})`).join(', ')
                    : 'Not Mapped'}
                </div>
                <div className="text-[11px] text-slate-600">
                  PSOs:{' '}
                  {psoHits.length > 0
                    ? psoHits.map((h) => `${h.targetCode}(L${h.level})`).join(', ')
                    : 'Pending'}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Question List */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pb-3 border-b border-slate-100">
          <span>
            Configured Sub-Questions: <strong className="font-mono">{questions.length}</strong>
          </span>
          <span>
            {isIaChoice ? (
              <>
                Paper Total (All 4 Qs):{' '}
                <strong className="font-mono text-[#0F2952]">{totalQMarks}</strong> · Student Max
                (Any 2 Qs): <strong className="font-mono text-emerald-700">{selectedAsm?.rawMax}</strong>
              </>
            ) : isSeeChoice ? (
              <>
                Paper Total (All 10 Qs):{' '}
                <strong className="font-mono text-[#0F2952]">{totalQMarks}</strong> · Student Max
                (1 per Module × 5): <strong className="font-mono text-emerald-700">{selectedAsm?.rawMax}</strong>
              </>
            ) : (
              <>
                Total Question Max:{' '}
                <strong className="font-mono text-[#0F2952]">{totalQMarks}</strong>{' '}
                {selectedAsm && `(Assessment Raw Max: ${selectedAsm.rawMax})`}
              </>
            )}
          </span>
        </div>

        {isIaChoice ? (
          <div className="space-y-6">
            {[1, 2, 3, 4].map((g) => {
              const info = groupTotals[g];
              const ok = Math.abs(info.sum - targetMarksPerGroup) <= 0.05 && info.count > 0;
              return (
                <div key={g} className="rounded-2xl border border-slate-200 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-bold text-[#0F2952]">
                        Main Question Q{g}
                      </span>
                      <span
                        className={`text-xs font-mono font-bold px-2.5 py-0.5 rounded-lg ${
                          ok ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {info.sum} / {targetMarksPerGroup} Marks {ok ? '✓ Valid' : '(Must equal 25)'}
                      </span>
                    </div>
                    {!readOnly && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {info.items.length >= 3 && (
                          <>
                            <span className="text-[11px] text-slate-400">Split:</span>
                            {([
                              [10, 10, 5],
                              [8, 8, 9],
                              [7, 6, 12],
                            ] as const).map((preset) => (
                              <button
                                key={preset.join('+')}
                                type="button"
                                onClick={() => applyGroupMarkSplit(g, [...preset])}
                                className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-mono text-slate-600 hover:bg-blue-50 hover:text-blue-800 cursor-pointer"
                              >
                                {preset.join('+')}
                              </button>
                            ))}
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => addQuestionToGroup(g)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          Add Sub-Q to Q{g}
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="space-y-3">
                    {info.items.map(({ q, idx }) => renderQuestionRow(q, idx))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : isSeeChoice ? (
          <div className="space-y-6">
            {SEE_MODULE_PAIRS.map((mod) => (
              <div key={mod.module} className="rounded-2xl border border-slate-200 p-4 space-y-4">
                <div className="text-sm font-bold text-[#0F2952] pb-2 border-b border-slate-100">
                  Module {mod.module}: Question {mod.odd} ({mod.odd}a, {mod.odd}b, {mod.odd}c) OR Question {mod.even} ({mod.even}a, {mod.even}b, {mod.even}c)
                </div>
                {[mod.odd, mod.even].map((g, gPos) => {
                  const info = groupTotals[g];
                  const ok = Math.abs(info.sum - targetMarksPerGroup) <= 0.05 && info.count > 0;
                  return (
                    <React.Fragment key={g}>
                      {gPos === 1 && (
                        <div className="flex items-center gap-3 py-1">
                          <div className="flex-1 h-px bg-slate-200" />
                          <span className="text-[11px] font-mono font-bold text-blue-700 px-3 py-0.5 rounded-md bg-blue-50 border border-blue-200">
                            OR
                          </span>
                          <div className="flex-1 h-px bg-slate-200" />
                        </div>
                      )}
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono font-bold text-slate-800">
                              Question {g}
                            </span>
                            <span
                              className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-md ${
                                ok ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {info.sum} / {targetMarksPerGroup} M {ok ? '✓ Valid' : '(Must equal 20)'}
                            </span>
                          </div>
                          {!readOnly && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {info.items.length >= 3 && (
                                <>
                                  <span className="text-[11px] text-slate-400">Split:</span>
                                  {([
                                    [8, 7, 5],
                                    [10, 5, 5],
                                    [7, 6, 7],
                                  ] as const).map((preset) => (
                                    <button
                                      key={preset.join('+')}
                                      type="button"
                                      onClick={() => applyGroupMarkSplit(g, [...preset])}
                                      className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-mono text-slate-600 hover:bg-blue-50 hover:text-blue-800 cursor-pointer"
                                    >
                                      {preset.join('+')}
                                    </button>
                                  ))}
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => addQuestionToGroup(g)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                Add Sub-Q to Q{g}
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="space-y-2.5">
                          {info.items.map(({ q, idx }) => renderQuestionRow(q, idx))}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {questions.map((q, idx) => renderQuestionRow(q, idx))}
            {questions.length === 0 && (
              <div className="py-8 text-center text-sm text-slate-500">
                No questions configured for this assessment yet.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
