import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  GraduationCap,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import { resolveUserSemesterId } from '../data/subjectTemplates';
import { fetchLoginAccounts, loginWithAccount } from '../services/apiClient';
import { logError } from '../services/logger';
import { LoginAccountSummary, SemesterId, UserProfile } from '../types/academic';

interface AuthScreenProps {
  onAuthenticated: (user: UserProfile) => void;
  externalError?: string | null;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthenticated,
  externalError,
}) => {
  const [accounts, setAccounts] = useState<LoginAccountSummary[]>([]);
  const [selectedSem, setSelectedSem] = useState<SemesterId>('SEM3');
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [manualIdentifier, setManualIdentifier] = useState('');
  const [signingUid, setSigningUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(externalError ?? null);

  useEffect(() => {
    if (externalError) {
      setError(externalError);
    }
  }, [externalError]);

  const loadAccounts = useCallback(() => {
    let active = true;
    setLoadingAccounts(true);
    fetchLoginAccounts()
      .then((list) => {
        if (!active) return;
        const safeList = Array.isArray(list) ? list : [];
        setAccounts(safeList);
        if (safeList.length === 0) {
          setError('No active faculty accounts found. Retry or contact Admin.');
        }
      })
      .catch((err) => {
        logError('AuthScreen', 'Failed to load login accounts.', err);
        if (active) {
          setAccounts([]);
          setError(err instanceof Error ? err.message : 'Unable to load faculty directory.');
        }
      })
      .finally(() => {
        if (active) setLoadingAccounts(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return loadAccounts();
  }, [loadAccounts]);

  const handleDirectLogin = async (identifier: string, uid?: string) => {
    setError(null);
    const trimmed = identifier.trim();
    if (!trimmed) {
      setError('Select an Admin or Subject Teacher card, or enter a subject code / login ID.');
      return;
    }
    setSigningUid(uid || trimmed);
    try {
      const res = await loginWithAccount(trimmed);
      onAuthenticated(res.user);
    } catch (err) {
      logError('AuthScreen', 'Sign-in attempt failed.', err);
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSigningUid(null);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleDirectLogin(manualIdentifier);
  };

  const { adminAccount, teacherAccounts } = useMemo(() => {
    const safeAccounts = Array.isArray(accounts) ? accounts : [];
    const semAccounts = safeAccounts.filter((acc) => {
      const semId = acc.semesterId ?? resolveUserSemesterId(acc);
      return semId === selectedSem;
    });
    return {
      adminAccount: semAccounts.find((a) => a?.role === 'ADMIN') ?? null,
      teacherAccounts: semAccounts.filter((a) => a?.role === 'TEACHER'),
    };
  }, [accounts, selectedSem]);

  const busy = signingUid !== null;
  const isSem7 = selectedSem === 'SEM7';

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-4 lg:p-8">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-6xl w-full bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch"
      >
        {/* Left Gradient Brand Panel */}
        <div className="lg:col-span-5 bg-gradient-to-br from-[#0B1F44] via-[#12397A] to-[#0D9488] text-white p-8 lg:p-11 flex flex-col justify-between relative overflow-hidden">
          <div className="relative z-10 space-y-5">
            <div className="inline-flex items-center gap-2.5 text-xs font-medium text-cyan-100 tracking-wide">
              <GraduationCap className="w-5 h-5 text-cyan-300" />
              <span>SEA College of Engineering and Technology</span>
            </div>

            <div className="space-y-2.5">
              <div className="text-xs font-mono uppercase tracking-wider text-cyan-300">
                Academic Year 2026–27 (ODD) · {isSem7 ? 'VII Semester' : 'III Semester'}
              </div>
              <h1 className="text-3xl font-bold tracking-tight leading-tight text-balance">
                CO–PO–PSO Attainment Management System
              </h1>
            </div>

            <div className="pt-4 border-t border-white/15 space-y-3 text-xs text-cyan-100/95">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 shrink-0 text-cyan-300 mt-0.5" />
                <span>
                  <strong>Role-Based OBE Workspace:</strong> Persist student marks, question splits,
                  and CO–PO–PSO attainment reports under VTU 2025 &amp; NBA GAPC v4.0 rules.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-cyan-300 mt-0.5" />
                <span>
                  <strong>Subject Teachers:</strong> Edit marks and question allocations only for
                  your assigned subject; view all other subjects &amp; mappings in read-only mode.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <BookOpen className="w-4 h-4 shrink-0 text-cyan-300 mt-0.5" />
                <span>
                  <strong>Auto-Mapping:</strong> CO–PO &amp; CO–PSO matrices automatically apply
                  and calculate from selected questions, CO mark splits, and PO/PSO tags.
                </span>
              </div>
              {isSem7 && (
                <div className="flex items-start gap-2.5">
                  <CalendarDays className="w-4 h-4 shrink-0 text-cyan-300 mt-0.5" />
                  <span>
                    <strong>7th Sem Timetable &amp; Register:</strong> Class Teacher Prof.
                    Rajasekaran K · Hall NB001 · WEF 20/07/2026 · HOD Dr. Dhivya Karunya S.
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="relative z-10 mt-8 pt-4 border-t border-white/15 text-xs text-cyan-100/80">
            {isSem7
              ? '26 AI&DS VII Sem Students · 6 Courses · IA3 & CCA Excluded'
              : '60 AI&DS Section D Students · 8 Courses · IA3 & CCA Excluded'}
          </div>

          <div className="pointer-events-none absolute -bottom-24 -right-24 w-72 h-72 rounded-full bg-cyan-400/20 blur-3xl" />
        </div>

        {/* Right Sign-In & Semester-Scoped Account Selection */}
        <div className="lg:col-span-7 p-7 lg:p-10 flex flex-col justify-center space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-blue-700 mb-1">
                SEA College of Engineering &amp; Technology ·{' '}
                {isSem7 ? 'AI&DS (VII Sem)' : 'CSE (AI&DS) · Section D'}
              </div>
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                Select Semester &amp; Faculty Role
              </h2>
            </div>

            {/* Dual-Semester Switcher */}
            <div
              className="inline-grid grid-cols-2 p-1 rounded-2xl bg-slate-100 border border-slate-200 shrink-0"
              role="tablist"
              aria-label="Select Semester"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedSem === 'SEM3'}
                onClick={() => {
                  setSelectedSem('SEM3');
                  setError(null);
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  selectedSem === 'SEM3'
                    ? 'bg-[#0F2952] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                3rd Sem
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={selectedSem === 'SEM7'}
                onClick={() => {
                  setSelectedSem('SEM7');
                  setError(null);
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  selectedSem === 'SEM7'
                    ? 'bg-[#0F2952] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                7th Sem
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed flex items-center justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  loadAccounts();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-red-200 text-red-700 font-semibold hover:bg-red-100/60 shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
            </div>
          )}

          {loadingAccounts ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-16 rounded-xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              {adminAccount && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDirectLogin(adminAccount.username, adminAccount.uid)}
                  className="w-full text-left p-4 rounded-2xl bg-gradient-to-r from-[#0F2952] to-[#1D4ED8] text-white hover:opacity-95 transition-all cursor-pointer flex items-center justify-between gap-4 shadow-sm disabled:opacity-60"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-5 h-5 text-cyan-200" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{adminAccount.displayName}</div>
                      <div className="text-xs text-cyan-200 font-mono truncate">
                        {isSem7
                          ? 'Full Read/Write Access · 6 Courses · 26 Students · Hall NB001'
                          : 'Full Read/Write Access · All 8 Subjects & 60 Students'}
                      </div>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold shrink-0">
                    {signingUid === adminAccount.uid ? 'Entering...' : 'Enter'}
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </button>
              )}

              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  {isSem7 ? '7th Semester' : '3rd Semester'} Subject Teachers (
                  {teacherAccounts.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {teacherAccounts.map((acc) => {
                    const assignedIds = Array.isArray(acc.assignedSubjectIds)
                      ? acc.assignedSubjectIds
                      : [];
                    const subjectCode = assignedIds[0] || (acc.username || '').toUpperCase();
                    const stripped = (acc.displayName || subjectCode)
                      .replace(`${subjectCode} · `, '')
                      .replace(' Faculty', '');
                    const [subjectTitle, facultyName] = stripped.includes(' — ')
                      ? stripped.split(' — ')
                      : [stripped, ''];
                    const isSigning = signingUid === acc.uid;
                    return (
                      <button
                        key={acc.uid}
                        type="button"
                        disabled={busy}
                        onClick={() => handleDirectLogin(acc.username, acc.uid)}
                        className="group text-left p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-blue-50/70 hover:border-blue-400 transition-all cursor-pointer flex flex-col justify-between gap-2 disabled:opacity-60"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-mono font-bold text-[#0F2952] group-hover:text-blue-700">
                            {subjectCode}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all" />
                        </div>
                        <div className="space-y-0.5">
                          <div className="text-xs font-semibold text-slate-800 line-clamp-2 leading-snug">
                            {isSigning ? 'Signing in...' : subjectTitle}
                          </div>
                          {facultyName && !isSigning && (
                            <div className="text-[11px] text-slate-500 line-clamp-1">
                              {facultyName}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Optional Direct ID Entry */}
          <form
            onSubmit={handleManualSubmit}
            className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
          >
            <div className="relative flex-1">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={manualIdentifier}
                onChange={(e) => setManualIdentifier(e.target.value)}
                placeholder={
                  isSem7
                    ? 'Or enter subject code / login ID (e.g. bai701 or admin_sem7)'
                    : 'Or enter subject code / login ID (e.g. 1bcs302 or admin)'
                }
                className="w-full pl-10 pr-4 py-2 text-xs font-mono rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={busy || !manualIdentifier.trim()}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-45 shrink-0"
            >
              Sign In
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
};
