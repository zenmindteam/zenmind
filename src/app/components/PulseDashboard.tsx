import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Flame, Plus, Check, Sparkles, Clock, Sun, Moon, Utensils,
  Play, RotateCcw, AlertCircle, BarChart2, ShieldAlert,
  ChevronRight, Calendar, Trash2, Pause, ArrowRight, Heart,
  Activity, BookOpen, Dumbbell, Coffee, Compass, Link2, Lightbulb, Zap, Wrench
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { apiFetch } from '../api/client';

export type HabitCategory = 'Health' | 'Fitness' | 'Learning' | 'Career' | 'Mind' | 'Personal' | 'Social' | 'Finance' | 'Custom';
export type PreferredTime = 'Morning' | 'Afternoon' | 'Evening' | 'Anytime';
export type EntryStatus = 'completed' | 'partial' | 'skipped' | 'missed';

export interface PulseHabitItem {
  _id: string;
  title: string;
  description?: string;
  category: HabitCategory;
  measurementType: 'binary' | 'duration' | 'quantity' | 'count';
  targetValue: number;
  minimumValue: number;
  unit: string;
  cueText?: string;
  preferredTime: PreferredTime;
  difficulty: 'easy' | 'moderate' | 'hard';
  status: 'active' | 'paused' | 'archived';
  currentStreak: number;
  bestStreak: number;
  todayEntry?: {
    status: EntryStatus;
    value: number;
    mood?: string;
    missReason?: string;
  } | null;
}

export interface HabitHistoryEntry {
  _id: string;
  habitId: string;
  date: string;
  status: EntryStatus;
  value: number;
  completedAt?: string;
}

const getTodayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export default function PulseDashboard() {
  const [habits, setHabits] = useState<PulseHabitItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'today' | 'habits' | 'history' | 'insights'>('today');

  // Add Habit Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<HabitCategory>('Mind');
  const [newTarget, setNewTarget] = useState(25);
  const [newMinimum, setNewMinimum] = useState(5);
  const [newUnit, setNewUnit] = useState('min');
  const [newCue, setNewCue] = useState('');
  const [newTime, setNewTime] = useState<PreferredTime>('Morning');
  const [aiOptimizing, setAiOptimizing] = useState(false);
  const [aiRationale, setAiRationale] = useState<string | null>(null);

  // Miss Reason Modal & AI Coping
  const [missModalHabit, setMissModalHabit] = useState<PulseHabitItem | null>(null);
  const [selectedMissReason, setSelectedMissReason] = useState<string>('too_tired');
  const [aiCopingLoading, setAiCopingLoading] = useState(false);
  const [aiCopingPlan, setAiCopingPlan] = useState<{ ifThenPlan: string; tinyAlternative: string; encouragement: string } | null>(null);

  // History entries
  const [historyEntries, setHistoryEntries] = useState<HabitHistoryEntry[]>([]);

  // AI Pattern Analysis
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<{
    consistencyScore?: number;
    keyObservation?: string;
    recommendedAdjustment?: string;
    strengthHighlight?: string;
  } | null>(null);

  const fetchHabits = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiFetch<{ ok: boolean; habits: PulseHabitItem[] }>('/pulse/habits');
      if (res.ok) {
        setHabits(res.habits || []);
      }
    } catch (err) {
      console.error('Failed to load Pulse habits:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchHistory = useCallback(async () => {
    try {
      const res = await apiFetch<{ ok: boolean; entries: HabitHistoryEntry[] }>('/pulse/history?days=14');
      if (res.ok) {
        setHistoryEntries(res.entries || []);
      }
    } catch (err) {
      console.error('Failed to load Pulse history:', err);
    }
  }, []);

  useEffect(() => {
    fetchHabits();
    fetchHistory();
  }, [fetchHabits, fetchHistory]);

  // Rhythm Slots
  const morningHabits = useMemo(() => habits.filter(h => h.preferredTime === 'Morning' || h.cueText?.toLowerCase().includes('morning')), [habits]);
  const afternoonHabits = useMemo(() => habits.filter(h => h.preferredTime === 'Afternoon' || h.cueText?.toLowerCase().includes('afternoon') || h.cueText?.toLowerCase().includes('lunch')), [habits]);
  const eveningHabits = useMemo(() => habits.filter(h => h.preferredTime === 'Evening' || h.cueText?.toLowerCase().includes('evening') || h.cueText?.toLowerCase().includes('dinner') || h.cueText?.toLowerCase().includes('bed')), [habits]);
  const anytimeHabits = useMemo(() => habits.filter(h =>
    !morningHabits.includes(h) && !afternoonHabits.includes(h) && !eveningHabits.includes(h)
  ), [habits, morningHabits, afternoonHabits, eveningHabits]);

  // Overall Today Momentum
  const activeHabits = useMemo(() => habits.filter(h => h.status === 'active'), [habits]);
  const completedTodayCount = useMemo(() => {
    return activeHabits.filter(h => h.todayEntry?.status === 'completed' || h.todayEntry?.status === 'partial').length;
  }, [activeHabits]);
  const progressPct = activeHabits.length > 0 ? Math.round((completedTodayCount / activeHabits.length) * 100) : 0;

  // Log Execution (Completed or Partial Showed-up)
  const handleLogHabit = async (habit: PulseHabitItem, status: EntryStatus | 'uncomplete') => {
    try {
      if (status === 'completed' || status === 'partial') {
        confetti({ particleCount: 40, spread: 60, origin: { y: 0.7 } });
      }

      const res = await apiFetch<{ ok: boolean; habit: PulseHabitItem; entry: any }>(`/pulse/habits/${habit._id}/log`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });

      if (res.ok) {
        setHabits(prev => prev.map(h => h._id === habit._id ? { ...h, todayEntry: res.entry, currentStreak: res.habit.currentStreak } : h));
        fetchHistory();
      }
    } catch (err) {
      console.error('Failed to log habit:', err);
    }
  };

  // AI Routine Optimizer
  const handleOptimizeRoutine = async () => {
    if (!newTitle.trim() || aiOptimizing) return;
    setAiOptimizing(true);
    setAiRationale(null);

    try {
      const res = await apiFetch<{ ok: boolean; routine: any }>('/pulse/ai/optimize-routine', {
        method: 'POST',
        body: JSON.stringify({ title: newTitle.trim(), category: newCategory }),
      });

      if (res.ok && res.routine) {
        setNewTarget(res.routine.targetValue || 20);
        setNewMinimum(res.routine.minimumValue || 5);
        setNewUnit(res.routine.unit || 'min');
        if (res.routine.cueText) setNewCue(res.routine.cueText);
        if (res.routine.preferredTime) setNewTime(res.routine.preferredTime);
        if (res.routine.rationale) setAiRationale(res.routine.rationale);
      }
    } catch (err) {
      console.error('AI Routine optimization failed:', err);
    } finally {
      setAiOptimizing(false);
    }
  };

  // Save new habit
  const handleCreateHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    try {
      const res = await apiFetch<{ ok: boolean; habit: PulseHabitItem }>('/pulse/habits', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          category: newCategory,
          targetValue: newTarget,
          minimumValue: newMinimum,
          unit: newUnit,
          cueText: newCue.trim(),
          preferredTime: newTime,
        }),
      });

      if (res.ok && res.habit) {
        setHabits(prev => [res.habit, ...prev]);
        setShowAddModal(false);
        setNewTitle('');
        setNewCue('');
        setAiRationale(null);
      }
    } catch (err) {
      console.error('Failed to create habit:', err);
    }
  };

  // AI Barrier Coping Strategy
  const handleGenerateCopingStrategy = async () => {
    if (!missModalHabit || aiCopingLoading) return;
    setAiCopingLoading(true);

    try {
      const res = await apiFetch<{ ok: boolean; coping: any }>('/pulse/ai/coping-strategy', {
        method: 'POST',
        body: JSON.stringify({
          habitTitle: missModalHabit.title,
          missReason: selectedMissReason,
        }),
      });

      if (res.ok && res.coping) {
        setAiCopingPlan(res.coping);
      }
    } catch (err) {
      console.error('AI Coping Strategy failed:', err);
    } finally {
      setAiCopingLoading(false);
    }
  };

  const handleConfirmMiss = async () => {
    if (!missModalHabit) return;
    await handleLogHabit(missModalHabit, 'missed');
    setMissModalHabit(null);
    setAiCopingPlan(null);
  };

  // AI Pattern Analysis
  const handleRunPatternAnalysis = async () => {
    setAnalysisLoading(true);
    setAiAnalysis(null);

    try {
      const res = await apiFetch<{ ok: boolean; analysis: any }>('/pulse/ai/pattern-analysis', {
        method: 'POST',
      });

      if (res.ok && res.analysis) {
        setAiAnalysis(res.analysis);
      }
    } catch (err) {
      console.error('Pattern analysis failed:', err);
    } finally {
      setAnalysisLoading(false);
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto p-3 sm:p-6 pb-24 space-y-6 text-[#0a2617]">
      {/* ── Top Header ────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-3xl border border-[#0d5d3a]/15 shadow-sm">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#0d5d3a] to-[#10b981] text-white flex items-center justify-center shadow-md shadow-[#0d5d3a]/20 flex-shrink-0">
            <Flame className="w-5 h-5 fill-current" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-black text-[#0a2617] tracking-tight truncate" style={{ fontFamily: 'Syne, sans-serif' }}>
              Pulse · Atomic Habit Tracker
            </h1>
            <p className="text-xs text-[#4a7c5d] truncate">
              Protect your daily momentum. Micro-habits, cue anchoring, and the "Never Zero" Showed-Up threshold.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#0d5d3a] hover:bg-[#0a4a2e] text-white text-xs font-bold transition shadow-md shadow-[#0d5d3a]/20 cursor-pointer flex-shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>New Habit</span>
        </button>
      </div>

      {/* ── Navigation Tabs ───────────────────────────────────────── */}
      <div className="bg-[#f7fbf8] p-1.5 rounded-2xl border border-[#0d5d3a]/15 overflow-x-auto scrollbar-none">
        <div className="flex items-center gap-1.5 min-w-max">
          {[
            { id: 'today', label: 'Daily Rhythm', icon: <Sun className="w-4 h-4" /> },
            { id: 'habits', label: `All Habits (${habits.length})`, icon: <Activity className="w-4 h-4" /> },
            { id: 'history', label: '14-Day Matrix', icon: <Calendar className="w-4 h-4" /> },
            { id: 'insights', label: 'AI Habit Insights', icon: <Sparkles className="w-4 h-4" /> },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white text-[#0d5d3a] shadow-sm border border-[#0d5d3a]/15'
                  : 'text-[#4a7c5d] hover:text-[#0d5d3a] hover:bg-white/60'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── TAB 1: DAILY RHYTHM (TODAY) ───────────────────────────── */}
      {activeTab === 'today' && (
        <div className="space-y-6">
          {/* Daily Rhythm Momentum Banner */}
          <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#0d5d3a]/15 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#4a7c5d]">Today's Consistency</span>
                  <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-[#f0fbf4] text-[#0d5d3a] border border-[#0d5d3a]/20">
                    {completedTodayCount} / {activeHabits.length} Maintained
                  </span>
                </div>
                <div className="text-2xl font-black text-[#0a2617] mt-1" style={{ fontFamily: 'Syne, sans-serif' }}>
                  {progressPct}% Rhythm Maintained
                </div>
              </div>

              <div className="text-xs text-[#4a7c5d] sm:text-right">
                {progressPct === 100 && activeHabits.length > 0 ? (
                  <span className="text-[#0d5d3a] font-bold flex items-center gap-1">
                    ✨ Perfect streak achieved today!
                  </span>
                ) : (
                  <span>{activeHabits.length - completedTodayCount} habits remaining to complete your rhythm</span>
                )}
              </div>
            </div>

            {/* Progress Bar */}
            <div className="w-full h-2.5 rounded-full bg-[#f0fbf4] overflow-hidden border border-[#0d5d3a]/10">
              <div
                className="h-full bg-gradient-to-r from-[#0d5d3a] to-[#10b981] rounded-full transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {activeHabits.length === 0 ? (
            <div className="p-12 text-center rounded-3xl bg-white border border-dashed border-[#0d5d3a]/20 space-y-3">
              <Flame className="w-8 h-8 text-[#0d5d3a] mx-auto opacity-70" />
              <h3 className="text-base font-bold text-[#0a2617]">Start your first atomic habit</h3>
              <p className="text-xs text-[#4a7c5d] max-w-sm mx-auto">
                Anchor small daily actions to an existing routine to build unbreakable streaks.
              </p>
              <button
                onClick={() => setShowAddModal(true)}
                className="px-5 py-2.5 rounded-2xl bg-[#0d5d3a] text-white text-xs font-bold hover:bg-[#0a4a2e] transition shadow-md cursor-pointer"
              >
                Create Habit with AI Optimizer
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Morning Section */}
              {morningHabits.length > 0 && (
                <HabitRhythmSection
                  title="Morning Routines"
                  icon={<Sun className="w-4 h-4 text-amber-500" />}
                  habits={morningHabits}
                  onLog={handleLogHabit}
                  onOpenMiss={h => setMissModalHabit(h)}
                />
              )}

              {/* Afternoon Section */}
              {afternoonHabits.length > 0 && (
                <HabitRhythmSection
                  title="Afternoon Routines"
                  icon={<Utensils className="w-4 h-4 text-emerald-600" />}
                  habits={afternoonHabits}
                  onLog={handleLogHabit}
                  onOpenMiss={h => setMissModalHabit(h)}
                />
              )}

              {/* Evening Section */}
              {eveningHabits.length > 0 && (
                <HabitRhythmSection
                  title="Evening Routines"
                  icon={<Moon className="w-4 h-4 text-indigo-500" />}
                  habits={eveningHabits}
                  onLog={handleLogHabit}
                  onOpenMiss={h => setMissModalHabit(h)}
                />
              )}

              {/* Anytime Section */}
              {anytimeHabits.length > 0 && (
                <HabitRhythmSection
                  title="Anytime Habits"
                  icon={<Clock className="w-4 h-4 text-[#0d5d3a]" />}
                  habits={anytimeHabits}
                  onLog={handleLogHabit}
                  onOpenMiss={h => setMissModalHabit(h)}
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 2: ALL HABITS ─────────────────────────────────────── */}
      {activeTab === 'habits' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-bold text-[#0a2617]">Manage All Habits</h3>
            <span className="text-xs text-[#4a7c5d]">{habits.length} habits configured</span>
          </div>

          <div className="space-y-3">
            {habits.map(habit => (
              <div
                key={habit._id}
                className="bg-white p-5 rounded-2xl border border-[#0d5d3a]/15 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center flex-wrap gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#f0fbf4] text-[#0d5d3a] border border-[#0d5d3a]/20 flex-shrink-0">
                      {habit.category}
                    </span>
                    <h4 className="text-sm font-bold text-[#0a2617] break-words">{habit.title}</h4>
                  </div>
                  {habit.cueText && (
                    <p className="text-xs text-[#4a7c5d] break-words flex items-center gap-1">
                      <Link2 className="w-3.5 h-3.5 text-[#0d5d3a] shrink-0" />
                      <span><strong className="text-[#0d5d3a]">Cue Anchor:</strong> {habit.cueText}</span>
                    </p>
                  )}
                  <div className="flex items-center flex-wrap gap-2 sm:gap-3 text-xs text-[#4a7c5d]">
                    <span>Target: <strong>{habit.targetValue} {habit.unit}</strong></span>
                    <span>·</span>
                    <span>Never Zero Minimum: <strong>{habit.minimumValue} {habit.unit}</strong></span>
                    <span>·</span>
                    <span className="flex items-center gap-1 text-amber-600 font-bold">
                      <Flame className="w-3.5 h-3.5 fill-current" /> {habit.currentStreak} day streak
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0 self-end md:self-center pt-2 md:pt-0 border-t md:border-t-0 border-[#0d5d3a]/10">
                  <button
                    type="button"
                    onClick={async () => {
                      const newStatus = habit.status === 'active' ? 'paused' : 'active';
                      await apiFetch(`/pulse/habits/${habit._id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: newStatus }),
                      });
                      fetchHabits();
                    }}
                    className="px-3.5 py-1.5 rounded-xl border border-[#0d5d3a]/20 text-xs font-bold text-[#0d5d3a] hover:bg-[#f0fbf4] transition cursor-pointer shadow-xs"
                  >
                    {habit.status === 'active' ? 'Pause' : 'Resume'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/pulse/habits/${habit._id}`, { method: 'DELETE' });
                      fetchHabits();
                    }}
                    className="p-2 rounded-xl text-[#4a7c5d] hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                    title="Delete habit"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── TAB 3: 14-DAY MATRIX ──────────────────────────────────── */}
      {activeTab === 'history' && (
        <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#0d5d3a]/15 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#0d5d3a]/10 pb-4">
            <div>
              <h3 className="text-base font-bold text-[#0a2617]" style={{ fontFamily: 'Syne, sans-serif' }}>
                14-Day Consistency Matrix
              </h3>
              <p className="text-xs text-[#4a7c5d]">
                Visual day-by-day history of your atomic habit check-ins.
              </p>
            </div>

            {/* Matrix Legend */}
            <div className="flex items-center flex-wrap gap-3 text-[11px] text-[#4a7c5d] bg-[#f7fbf8] p-2 rounded-2xl border border-[#0d5d3a]/10">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-md bg-[#0d5d3a] inline-block" />
                <span>Full Target</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-md bg-emerald-400 inline-block" />
                <span>Showed Up</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-md bg-rose-400 inline-block" />
                <span>Missed</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-md bg-[#f0fbf4] border border-[#0d5d3a]/20 inline-block" />
                <span>Pending</span>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-left border-collapse text-xs min-w-[620px]">
              <thead>
                <tr className="border-b border-[#0d5d3a]/10">
                  <th className="py-2.5 px-3 font-bold text-[#4a7c5d] min-w-[160px]">Habit</th>
                  <th className="py-2.5 px-2 font-bold text-[#4a7c5d] text-center w-20">Streak</th>
                  <th className="py-2.5 px-2 font-bold text-[#4a7c5d] text-center">Past 14 Days</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0d5d3a]/05">
                {habits.map(habit => {
                  const habitHistory = historyEntries.filter(e => e.habitId === habit._id);
                  return (
                    <tr key={habit._id} className="hover:bg-[#f7fbf8]/80 transition">
                      <td className="py-3 px-3">
                        <div className="font-bold text-[#0a2617]">{habit.title}</div>
                        <div className="text-[10px] text-[#4a7c5d]">{habit.cueText || habit.category}</div>
                      </td>
                      <td className="py-3 px-2 text-center font-black text-amber-600">
                        {habit.currentStreak} 🔥
                      </td>
                      <td className="py-3 px-2">
                        <div className="flex items-center justify-center gap-1.5">
                          {[13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map(offset => {
                            const d = new Date();
                            d.setDate(d.getDate() - offset);
                            const iso = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
                            const dayNum = d.getDate();
                            const entry = habitHistory.find(e => e.date === iso);
                            let dotBg = 'bg-[#f0fbf4] border border-[#0d5d3a]/20';
                            let dotTitle = 'No entry';

                            if (entry?.status === 'completed') {
                              dotBg = 'bg-[#0d5d3a]';
                              dotTitle = 'Completed full target';
                            } else if (entry?.status === 'partial') {
                              dotBg = 'bg-emerald-400';
                              dotTitle = 'Showed up (Never Zero)';
                            } else if (entry?.status === 'missed') {
                              dotBg = 'bg-rose-400';
                              dotTitle = 'Missed';
                            }

                            return (
                              <div
                                key={offset}
                                title={`${iso} (Day ${dayNum}): ${dotTitle}`}
                                className={`w-4 h-4 rounded-md ${dotBg} transition-transform hover:scale-125 cursor-help flex-shrink-0`}
                              />
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 4: AI HABIT INSIGHTS ──────────────────────────────── */}
      {activeTab === 'insights' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-3xl border border-[#0d5d3a]/15 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#0d5d3a]/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#f0fbf4] text-[#0d5d3a] flex items-center justify-center shadow-sm">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#0a2617]" style={{ fontFamily: 'Syne, sans-serif' }}>
                    AI Behavioral Pattern Reflection
                  </h3>
                  <p className="text-xs text-[#4a7c5d]">
                    Synthesizes check-ins, cue friction, and strength patterns across your routines.
                  </p>
                </div>
              </div>

              <button
                onClick={handleRunPatternAnalysis}
                disabled={analysisLoading}
                className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#0d5d3a] hover:bg-[#0a4a2e] text-white text-xs font-bold transition shadow-md disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{analysisLoading ? 'Analyzing Habits...' : 'Analyze Habits with AI'}</span>
              </button>
            </div>

            {aiAnalysis ? (
              <div className="space-y-4 pt-2">
                {aiAnalysis.consistencyScore !== undefined && (
                  <div className="flex items-center gap-3 p-4 rounded-2xl bg-[#f7fbf8] border border-[#0d5d3a]/15">
                    <span className="text-2xl font-black text-[#0d5d3a]">{aiAnalysis.consistencyScore}%</span>
                    <div>
                      <h4 className="text-xs font-bold text-[#0a2617]">Consistency Strength Score</h4>
                      <p className="text-[11px] text-[#4a7c5d]">Based on your completed target vs baseline check-ins.</p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-2xl bg-[#f7fbf8] border border-[#0d5d3a]/15 space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#0d5d3a]">Key Data Observation</span>
                    <p className="text-xs text-[#1e3a2b] leading-relaxed">{aiAnalysis.keyObservation || 'Observing initial routines.'}</p>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#f7fbf8] border border-[#0d5d3a]/15 space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600">Recommended Adjustment</span>
                    <p className="text-xs text-[#1e3a2b] leading-relaxed">{aiAnalysis.recommendedAdjustment || 'Continue current frequency.'}</p>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#f7fbf8] border border-[#0d5d3a]/15 space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#0d5d3a]">Strength Highlight</span>
                    <p className="text-xs text-[#1e3a2b] leading-relaxed">{aiAnalysis.strengthHighlight || 'Strong commitment to showing up.'}</p>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#4a7c5d] text-center py-6">
                Click "Analyze Habits with AI" to evaluate completion momentum and receive evidence-based behavioral coaching.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ── MODAL: ADD HABIT WITH AI OPTIMIZER ────────────────────── */}
      <AnimatePresence>
        {showAddModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl border border-[#0d5d3a]/20 shadow-2xl p-6 max-w-lg w-full space-y-4 max-h-[85vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-[#0d5d3a]/10 pb-3">
                <div className="flex items-center gap-2">
                  <Flame className="w-5 h-5 text-[#0d5d3a] fill-current" />
                  <h3 className="text-base font-bold text-[#0a2617]" style={{ fontFamily: 'Syne, sans-serif' }}>
                    Create Atomic Habit
                  </h3>
                </div>
                <button onClick={() => setShowAddModal(false)} className="text-[#4a7c5d] hover:text-[#0a2617] cursor-pointer">✕</button>
              </div>

              <form onSubmit={handleCreateHabit} className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-[#4a7c5d] block mb-1">Habit Intention / Title</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newTitle}
                      onChange={e => setNewTitle(e.target.value)}
                      placeholder="e.g. Read mindfulness books, Do morning pushups, Meditate..."
                      className="flex-1 bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl px-3 py-2 text-xs text-[#0a2617] focus:outline-none focus:border-[#0d5d3a]"
                    />
                    <button
                      type="button"
                      onClick={handleOptimizeRoutine}
                      disabled={!newTitle.trim() || aiOptimizing}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#f0fbf4] hover:bg-[#e0f5ea] text-[#0d5d3a] border border-[#0d5d3a]/20 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                      title="AI will optimize realistic target, minimum baseline, and cue routine anchor"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{aiOptimizing ? 'Optimizing...' : 'AI Optimize'}</span>
                    </button>
                  </div>
                </div>

                {aiRationale && (
                  <div className="p-3 rounded-2xl bg-[#f0fbf4] border border-[#0d5d3a]/20 text-xs text-[#0d5d3a] leading-relaxed flex items-start gap-2">
                    <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <div><strong>AI Behavioral Rationale:</strong> {aiRationale}</div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-[#4a7c5d] block mb-1">Category</label>
                    <select
                      value={newCategory}
                      onChange={e => setNewCategory(e.target.value as any)}
                      className="w-full bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl px-3 py-2 text-xs text-[#0a2617] focus:outline-none"
                    >
                      {['Mind', 'Health', 'Fitness', 'Learning', 'Career', 'Personal', 'Social', 'Finance'].map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#4a7c5d] block mb-1">Time of Day</label>
                    <select
                      value={newTime}
                      onChange={e => setNewTime(e.target.value as any)}
                      className="w-full bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl px-3 py-2 text-xs text-[#0a2617] focus:outline-none"
                    >
                      <option value="Morning">Morning</option>
                      <option value="Afternoon">Afternoon</option>
                      <option value="Evening">Evening</option>
                      <option value="Anytime">Anytime</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-bold text-[#4a7c5d] block mb-1">Full Target</label>
                    <input
                      type="number"
                      value={newTarget}
                      onChange={e => setNewTarget(Number(e.target.value))}
                      className="w-full bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl px-3 py-2 text-xs text-[#0a2617]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#0d5d3a] block mb-1">
                      Showed Up (Never Zero)
                    </label>
                    <input
                      type="number"
                      value={newMinimum}
                      onChange={e => setNewMinimum(Number(e.target.value))}
                      className="w-full bg-[#f0fbf4] border border-[#0d5d3a]/30 rounded-xl px-3 py-2 text-xs text-[#0a2617] font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#4a7c5d] block mb-1">Unit</label>
                    <input
                      type="text"
                      value={newUnit}
                      onChange={e => setNewUnit(e.target.value)}
                      placeholder="min, pages, reps"
                      className="w-full bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl px-3 py-2 text-xs text-[#0a2617]"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-[#4a7c5d] mb-1 flex items-center gap-1">
                    <Link2 className="w-3.5 h-3.5 text-[#0d5d3a]" />
                    <span>Tangible Cue Routine Anchor</span>
                  </label>
                  <input
                    type="text"
                    value={newCue}
                    onChange={e => setNewCue(e.target.value)}
                    placeholder="e.g. After evening dinner, When opening laptop, Before morning tea"
                    className="w-full bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl px-3 py-2 text-xs text-[#0a2617]"
                  />
                  <p className="text-[10px] text-[#4a7c5d] mt-1">
                    Habits stick 300% better when chained directly after an existing routine.
                  </p>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-[#0d5d3a]/10">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-[#4a7c5d] hover:bg-[#f0fbf4] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-[#0d5d3a] text-white text-xs font-bold hover:bg-[#0a4a2e] transition shadow-md cursor-pointer"
                  >
                    Create Habit
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── MODAL: MISS REASON & AI COPING STRATEGY ───────────────── */}
      <AnimatePresence>
        {missModalHabit && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl border border-[#0d5d3a]/20 shadow-2xl p-6 max-w-md w-full space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#0d5d3a]/10 pb-3">
                <div>
                  <h3 className="text-base font-bold text-[#0a2617]">Facing friction with "{missModalHabit.title}"?</h3>
                  <p className="text-xs text-[#4a7c5d]">Setbacks are data, not failures. Let's design a tiny coping plan.</p>
                </div>
                <button onClick={() => setMissModalHabit(null)} className="text-[#4a7c5d] hover:text-[#0a2617] cursor-pointer">✕</button>
              </div>

              <div>
                <label className="text-xs font-bold text-[#4a7c5d] block mb-1">What was the obstacle?</label>
                <select
                  value={selectedMissReason}
                  onChange={e => setSelectedMissReason(e.target.value)}
                  className="w-full bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl px-3 py-2 text-xs text-[#0a2617]"
                >
                  <option value="too_tired">Too exhausted / low energy</option>
                  <option value="no_time">Packed schedule / ran out of time</option>
                  <option value="distracted">Distracted by social media / phone</option>
                  <option value="forgot">Slipped my mind</option>
                  <option value="lost_motivation">Lost momentum or motivation</option>
                  <option value="goal_too_difficult">Target felt too overwhelming</option>
                  <option value="other">Other life friction</option>
                </select>
              </div>

              <div className="flex justify-between items-center">
                <button
                  type="button"
                  onClick={handleGenerateCopingStrategy}
                  disabled={aiCopingLoading}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#f0fbf4] hover:bg-[#e0f5ea] text-[#0d5d3a] border border-[#0d5d3a]/20 text-xs font-bold transition cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{aiCopingLoading ? 'Generating...' : 'AI Coping Strategy'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleConfirmMiss}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                >
                  Confirm Miss
                </button>
              </div>

              {aiCopingPlan && (
                <div className="p-4 rounded-2xl bg-[#f7fbf8] border border-[#0d5d3a]/20 text-xs space-y-2">
                  <p className="font-bold text-[#0d5d3a] flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5" />
                    <span>If-Then Implementation Plan:</span>
                  </p>
                  <p className="text-[#1e3a2b] font-medium">{aiCopingPlan.ifThenPlan}</p>
                  <p className="font-bold text-[#0d5d3a] pt-1 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-amber-500" />
                    <span>2-Minute Fallback Action:</span>
                  </p>
                  <p className="text-[#1e3a2b]">{aiCopingPlan.tinyAlternative}</p>
                  {aiCopingPlan.encouragement && (
                    <p className="text-[#4a7c5d] italic pt-1">{aiCopingPlan.encouragement}</p>
                  )}
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── RHYTHM SECTION SUBCOMPONENT ─────────────────────────────────────
function HabitRhythmSection({
  title,
  icon,
  habits,
  onLog,
  onOpenMiss,
}: {
  title: string;
  icon?: React.ReactNode;
  habits: PulseHabitItem[];
  onLog: (habit: PulseHabitItem, status: EntryStatus | 'uncomplete') => void;
  onOpenMiss: (habit: PulseHabitItem) => void;
}) {
  return (
    <div className="space-y-3">
      <h3 className="text-xs font-bold uppercase tracking-wider text-[#4a7c5d] px-1 flex items-center gap-2">
        {icon}
        <span>{title} ({habits.length})</span>
      </h3>
      <div className="space-y-3">
        {habits.map(habit => {
          const entry = habit.todayEntry;
          const isDone = entry?.status === 'completed';
          const isPartial = entry?.status === 'partial';

          return (
            <div
              key={habit._id}
              className={`p-4 sm:p-5 rounded-2xl border transition-all duration-200 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                isDone
                  ? 'bg-[#f7fbf8] border-[#0d5d3a]/25 shadow-sm'
                  : isPartial
                  ? 'bg-emerald-50/40 border-emerald-300 shadow-sm'
                  : 'bg-white border-[#0d5d3a]/15 shadow-sm hover:border-[#0d5d3a]/30'
              }`}
            >
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex items-center flex-wrap gap-2">
                  <h4 className="text-sm font-bold text-[#0a2617] break-words">{habit.title}</h4>
                  <span className="flex-shrink-0 flex items-center gap-1 text-[11px] font-extrabold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                    <Flame className="w-3 h-3 fill-current" /> {habit.currentStreak}d
                  </span>
                  {isDone && (
                    <span className="flex-shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#0d5d3a] text-white">
                      Done
                    </span>
                  )}
                  {isPartial && (
                    <span className="flex-shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                      Showed Up
                    </span>
                  )}
                </div>

                <div className="flex items-center flex-wrap gap-2 sm:gap-3 text-xs text-[#4a7c5d]">
                  {habit.cueText && (
                    <span className="bg-[#f7fbf8] px-2 py-0.5 rounded-md border border-[#0d5d3a]/10 flex items-center gap-1">
                      <Link2 className="w-3 h-3 text-[#0d5d3a]" />
                      <span><strong className="text-[#0d5d3a]">Cue:</strong> {habit.cueText}</span>
                    </span>
                  )}
                  <span>Target: <strong>{habit.targetValue} {habit.unit}</strong></span>
                  <span>·</span>
                  <span>Never Zero: <strong>{habit.minimumValue} {habit.unit}</strong></span>
                </div>
              </div>

              {/* Action Check-in Buttons */}
              <div className="flex items-center flex-wrap gap-2 flex-shrink-0 self-end md:self-center w-full md:w-auto justify-end pt-2.5 md:pt-0 border-t md:border-t-0 border-[#0d5d3a]/10">
                {isDone || isPartial ? (
                  <button
                    type="button"
                    onClick={() => onLog(habit, 'uncomplete')}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-[#0d5d3a]/20 text-xs font-bold text-[#4a7c5d] hover:text-[#0d5d3a] hover:bg-[#f0fbf4] transition cursor-pointer shadow-xs"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Undo</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onLog(habit, 'partial')}
                      className="px-3.5 py-1.5 rounded-xl bg-[#f0fbf4] hover:bg-[#e0f5ea] text-[#0d5d3a] border border-[#0d5d3a]/20 text-xs font-bold transition cursor-pointer shadow-xs whitespace-nowrap"
                      title={`Completed minimum baseline: ${habit.minimumValue} ${habit.unit}`}
                    >
                      Showed Up ({habit.minimumValue} {habit.unit})
                    </button>
                    <button
                      type="button"
                      onClick={() => onLog(habit, 'completed')}
                      className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#0d5d3a] hover:bg-[#0a4a2e] text-white text-xs font-bold transition shadow-sm cursor-pointer whitespace-nowrap"
                      title={`Completed full target: ${habit.targetValue} ${habit.unit}`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Done ({habit.targetValue} {habit.unit})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenMiss(habit)}
                      className="p-2 rounded-xl text-[#4a7c5d] hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                      title="Struggling with this habit? Open AI Coping Strategy"
                    >
                      <AlertCircle className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

