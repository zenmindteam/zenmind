import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  CheckSquare, Plus, Play, Pause, RotateCcw, Sparkles, Clock, Zap,
  Calendar, Check, Trash2, ArrowRight, Brain, AlertCircle,
  FolderPlus, ChevronRight, BarChart2, Coffee, ShieldAlert,
  Inbox, ListFilter, Target, Flame
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { apiFetch } from '../api/client';

export type TaskState = 'inbox' | 'ready' | 'scheduled' | 'in_progress' | 'done' | 'blocked' | 'someday';
export type EnergyLevel = 'low' | 'medium' | 'high';
export type PriorityLevel = 1 | 2 | 3; // 1 = Must Do, 2 = Medium, 3 = If Time Permits

export interface CadenceTaskItem {
  _id: string;
  title: string;
  state: TaskState;
  priority: PriorityLevel;
  energyRequired: EnergyLevel;
  context: string;
  estimatedMinutes: number;
  actualMinutes: number;
  firstStep?: string;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime?: string;
  projectName?: string;
  notes?: string;
  postponeCount?: number;
  postponeReasons?: string[];
  completedAt?: string;
  createdAt: string;
}

const getTodayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export default function CadenceDashboard() {
  const [tasks, setTasks] = useState<CadenceTaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'today' | 'now' | 'inbox' | 'review'>('today');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayStr());

  // Filters
  const [energyFilter, setEnergyFilter] = useState<'all' | 'low' | 'medium' | 'high'>('all');

  // Quick task input state
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState<PriorityLevel>(1);
  const [newEnergy, setNewEnergy] = useState<EnergyLevel>('medium');
  const [newFirstStep, setNewFirstStep] = useState('');
  const [newEstMinutes, setNewEstMinutes] = useState(25);
  const [showAdvancedInput, setShowAdvancedInput] = useState(false);

  // Now Mode / Focus Timer
  const [focusTaskId, setFocusTaskId] = useState<string | null>(null);
  const [timerDuration, setTimerDuration] = useState<number>(25 * 60); // in seconds
  const [timerSecondsLeft, setTimerSecondsLeft] = useState<number>(25 * 60);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);

  // Brain Dump Modal
  const [showBrainDump, setShowBrainDump] = useState(false);
  const [brainDumpText, setBrainDumpText] = useState('');
  const [brainDumpLoading, setBrainDumpLoading] = useState(false);
  const [decomposedResult, setDecomposedResult] = useState<{
    tasks: Array<{ title: string; firstStep?: string; estimatedMinutes?: number; priority?: PriorityLevel; energyRequired?: EnergyLevel }>;
    someday?: Array<{ title: string; notes?: string }>;
  } | null>(null);

  // Weekly Review AI
  const [reviewLoading, setReviewLoading] = useState(false);
  const [aiReviewText, setAiReviewText] = useState<string | null>(null);

  // Fetch all tasks
  const fetchTasks = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiFetch<{ ok: boolean; tasks: CadenceTaskItem[] }>('/cadence/tasks');
      if (res.ok) {
        setTasks(res.tasks || []);
      }
    } catch (err) {
      console.error('Failed to load Cadence tasks:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  // Calendar week generation
  const weekDays = useMemo(() => {
    const today = new Date();
    const days = [];
    for (let i = -3; i <= 3; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      const iso = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
      const dayNum = d.getDate();
      days.push({ iso, dayName, dayNum, isToday: i === 0 });
    }
    return days;
  }, []);

  // Filter tasks for Today / Selected Date
  const todayTasks = useMemo(() => {
    return tasks.filter(t => {
      const matchDate = t.scheduledDate === selectedDate;
      const notInbox = t.state !== 'inbox' && t.state !== 'someday';
      const matchEnergy = energyFilter === 'all' || t.energyRequired === energyFilter;
      return matchDate && notInbox && matchEnergy;
    });
  }, [tasks, selectedDate, energyFilter]);

  const mustDoTasks = useMemo(() => todayTasks.filter(t => t.priority === 1), [todayTasks]);
  const secondaryTasks = useMemo(() => todayTasks.filter(t => t.priority > 1), [todayTasks]);
  const completedToday = useMemo(() => todayTasks.filter(t => t.state === 'done'), [todayTasks]);
  const inboxTasks = useMemo(() => tasks.filter(t => t.state === 'inbox'), [tasks]);

  const progressPct = todayTasks.length > 0 ? Math.round((completedToday.length / todayTasks.length) * 100) : 0;

  // Active focus task object
  const activeFocusTask = useMemo(() => {
    if (focusTaskId) {
      return tasks.find(t => t._id === focusTaskId) || null;
    }
    // Default to first pending must-do task
    return mustDoTasks.find(t => t.state !== 'done') || todayTasks.find(t => t.state !== 'done') || null;
  }, [focusTaskId, tasks, mustDoTasks, todayTasks]);

  // Timer Tick
  useEffect(() => {
    let interval: any = null;
    if (timerRunning && timerSecondsLeft > 0) {
      interval = setInterval(() => {
        setTimerSecondsLeft(prev => prev - 1);
      }, 1000);
    } else if (timerSecondsLeft === 0 && timerRunning) {
      setTimerRunning(false);
      confetti({ particleCount: 60, spread: 70, origin: { y: 0.6 } });
    }
    return () => clearInterval(interval);
  }, [timerRunning, timerSecondsLeft]);

  // Actions
  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    try {
      const res = await apiFetch<{ ok: boolean; task: CadenceTaskItem }>('/cadence/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          priority: newPriority,
          energyRequired: newEnergy,
          firstStep: newFirstStep.trim(),
          estimatedMinutes: newEstMinutes,
          scheduledDate: selectedDate,
          state: 'scheduled',
        }),
      });

      if (res.ok && res.task) {
        setTasks(prev => [res.task, ...prev]);
        setNewTitle('');
        setNewFirstStep('');
        setShowAdvancedInput(false);
      }
    } catch (err) {
      console.error('Failed to create task:', err);
    }
  };

  const toggleTaskComplete = async (task: CadenceTaskItem) => {
    const isNowDone = task.state !== 'done';
    const endpoint = isNowDone ? `/cadence/tasks/${task._id}/complete` : `/cadence/tasks/${task._id}`;
    const method = isNowDone ? 'POST' : 'PATCH';
    const body = isNowDone ? { actualMinutes: task.estimatedMinutes } : { state: 'scheduled' };

    try {
      if (isNowDone) {
        confetti({ particleCount: 40, spread: 60, origin: { y: 0.7 } });
      }
      const res = await apiFetch<{ ok: boolean; task: CadenceTaskItem }>(endpoint, {
        method,
        body: JSON.stringify(body),
      });

      if (res.ok && res.task) {
        setTasks(prev => prev.map(t => t._id === task._id ? res.task : t));
      }
    } catch (err) {
      console.error('Failed to toggle task:', err);
    }
  };

  const deleteTask = async (id: string) => {
    try {
      await apiFetch(`/cadence/tasks/${id}`, { method: 'DELETE' });
      setTasks(prev => prev.filter(t => t._id !== id));
      if (focusTaskId === id) setFocusTaskId(null);
    } catch (err) {
      console.error('Failed to delete task:', err);
    }
  };

  const startFocusOnTask = (task: CadenceTaskItem) => {
    setFocusTaskId(task._id);
    const dur = (task.estimatedMinutes || 25) * 60;
    setTimerDuration(dur);
    setTimerSecondsLeft(dur);
    setTimerRunning(false);
    setActiveTab('now');
  };

  // AI Brain Dump Decomposer
  const handleRunBrainDump = async () => {
    if (!brainDumpText.trim() || brainDumpLoading) return;
    setBrainDumpLoading(true);
    setDecomposedResult(null);

    try {
      const res = await apiFetch<{ ok: boolean; result: any }>('/cadence/ai/brain-dump', {
        method: 'POST',
        body: JSON.stringify({ text: brainDumpText }),
      });

      if (res.ok && res.result) {
        setDecomposedResult(res.result);
      }
    } catch (err) {
      console.error('Brain dump decomposition failed:', err);
    } finally {
      setBrainDumpLoading(false);
    }
  };

  const handleApproveDecomposedTask = async (item: any) => {
    try {
      const res = await apiFetch<{ ok: boolean; task: CadenceTaskItem }>('/cadence/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: item.title,
          priority: item.priority || 2,
          energyRequired: item.energyRequired || 'medium',
          firstStep: item.firstStep || '',
          estimatedMinutes: item.estimatedMinutes || 25,
          scheduledDate: selectedDate,
          state: 'scheduled',
        }),
      });

      if (res.ok && res.task) {
        setTasks(prev => [res.task, ...prev]);
        if (decomposedResult) {
          setDecomposedResult({
            ...decomposedResult,
            tasks: decomposedResult.tasks.filter(t => t.title !== item.title),
          });
        }
      }
    } catch (err) {
      console.error('Failed to add decomposed task:', err);
    }
  };

  const handleApproveAllDecomposed = async () => {
    if (!decomposedResult || !decomposedResult.tasks.length) return;
    for (const item of decomposedResult.tasks) {
      await handleApproveDecomposedTask(item);
    }
    setShowBrainDump(false);
    setBrainDumpText('');
    setDecomposedResult(null);
  };

  // Weekly Review AI
  const handleGenerateWeeklyReview = async () => {
    setReviewLoading(true);
    setAiReviewText(null);
    try {
      const stats = {
        totalPlanned: tasks.length,
        totalCompleted: tasks.filter(t => t.state === 'done').length,
        totalPostponed: tasks.reduce((sum, t) => sum + (t.postponeCount || 0), 0),
        sampleCompleted: tasks.filter(t => t.state === 'done').slice(0, 4).map(t => t.title),
        samplePostponed: tasks.filter(t => (t.postponeCount || 0) > 0).slice(0, 4).map(t => t.title),
      };

      const res = await apiFetch<{ ok: boolean; review: string }>('/cadence/ai/weekly-review', {
        method: 'POST',
        body: JSON.stringify({ stats }),
      });

      if (res.ok) {
        setAiReviewText(res.review);
      }
    } catch (err) {
      console.error('Failed to generate weekly review:', err);
    } finally {
      setReviewLoading(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="w-full max-w-5xl mx-auto p-3 sm:p-6 pb-24 space-y-6 text-[#0a2617]">
      {/* ── Top Header ────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-3xl border border-[#0d5d3a]/15 shadow-sm">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#0d5d3a] text-white flex items-center justify-center shadow-md shadow-[#0d5d3a]/20 flex-shrink-0">
              <CheckSquare className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-black text-[#0a2617] tracking-tight truncate" style={{ fontFamily: 'Syne, sans-serif' }}>
                Cadence · Task Execution Engine
              </h1>
              <p className="text-xs text-[#4a7c5d] truncate">
                Focus on your top 3 must-dos, defeat inertia with 2-minute starter steps, and execute today.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap flex-shrink-0">
          <button
            type="button"
            onClick={() => setShowBrainDump(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#f0fbf4] hover:bg-[#e0f5ea] text-[#0d5d3a] border border-[#0d5d3a]/20 text-xs font-bold transition shadow-sm cursor-pointer"
          >
            <Brain className="w-4 h-4" />
            <span>AI Brain Dump</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (activeFocusTask) {
                startFocusOnTask(activeFocusTask);
              } else {
                setActiveTab('now');
              }
            }}
            className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#0d5d3a] to-[#1a8a5a] hover:from-[#0a4a2e] hover:to-[#0d5d3a] text-white text-xs font-bold transition shadow-md shadow-[#0d5d3a]/20 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Now Mode</span>
          </button>
        </div>
      </div>

      {/* ── Navigation Tabs ───────────────────────────────────────── */}
      <div className="bg-[#f7fbf8] p-1.5 rounded-2xl border border-[#0d5d3a]/15 overflow-x-auto scrollbar-none">
        <div className="flex items-center gap-1.5 min-w-max">
          {[
            { id: 'today', label: 'Today Execution', icon: <Target className="w-4 h-4" /> },
            { id: 'now', label: 'Now Focus Timer', icon: <Clock className="w-4 h-4" /> },
            { id: 'inbox', label: `Inbox (${inboxTasks.length})`, icon: <Inbox className="w-4 h-4" /> },
            { id: 'review', label: 'Weekly AI Review', icon: <BarChart2 className="w-4 h-4" /> },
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

      {/* ── TAB 1: TODAY EXECUTION ─────────────────────────────────── */}
      {activeTab === 'today' && (
        <div className="space-y-6">
          {/* Week Calendar Strip */}
          <div className="bg-white p-4 sm:p-5 rounded-3xl border border-[#0d5d3a]/15 shadow-sm">
            <div className="flex items-center justify-between mb-3 px-1">
              <span className="text-xs font-bold uppercase tracking-wider text-[#4a7c5d]">Scheduled Date</span>
              <button
                type="button"
                onClick={() => setSelectedDate(getTodayStr())}
                className="text-[11px] font-bold text-[#0d5d3a] hover:underline cursor-pointer"
              >
                Jump to Today
              </button>
            </div>
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5">
              {weekDays.map(day => {
                const isSelected = day.iso === selectedDate;
                const countForDay = tasks.filter(t => t.scheduledDate === day.iso && t.state !== 'done').length;
                return (
                  <button
                    key={day.iso}
                    type="button"
                    onClick={() => setSelectedDate(day.iso)}
                    className={`flex flex-col items-center py-2.5 px-1 rounded-2xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#0d5d3a] text-white border-[#0d5d3a] shadow-md shadow-[#0d5d3a]/25 ring-2 ring-[#0d5d3a]/20'
                        : 'bg-[#f7fbf8] hover:bg-[#f0fbf4] text-[#1e3a2b] border-[#0d5d3a]/10'
                    }`}
                  >
                    <span className={`text-[10px] font-semibold ${isSelected ? 'text-emerald-100' : 'text-[#4a7c5d]'}`}>
                      {day.dayName}
                    </span>
                    <span className="text-base font-black mt-0.5">{day.dayNum}</span>
                    {countForDay > 0 && (
                      <span className={`mt-1 text-[9px] px-1.5 py-0.5 rounded-full font-bold ${isSelected ? 'bg-white/25 text-white' : 'bg-[#0d5d3a]/10 text-[#0d5d3a]'}`}>
                        {countForDay}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Execution Meter & Energy Filters */}
          <div className="bg-white p-5 rounded-3xl border border-[#0d5d3a]/15 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#4a7c5d]">Execution Progress</span>
                  <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-[#f0fbf4] text-[#0d5d3a] border border-[#0d5d3a]/20">
                    {completedToday.length} / {todayTasks.length} Completed
                  </span>
                </div>
                <div className="text-2xl font-black text-[#0a2617] mt-1" style={{ fontFamily: 'Syne, sans-serif' }}>
                  {progressPct}% Momentum Today
                </div>
              </div>

              {/* Energy filter pills */}
              <div className="flex items-center gap-1.5 self-start sm:self-auto bg-[#f7fbf8] p-1 rounded-2xl border border-[#0d5d3a]/10">
                <span className="text-[10px] font-bold text-[#4a7c5d] px-2">Energy:</span>
                {[
                  { id: 'all', label: 'All' },
                  { id: 'low', label: '🔋 Low' },
                  { id: 'high', label: '⚡ Deep' },
                ].map(item => (
                  <button
                    key={item.id}
                    onClick={() => setEnergyFilter(item.id as any)}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition cursor-pointer ${
                      energyFilter === item.id
                        ? 'bg-[#0d5d3a] text-white shadow-sm'
                        : 'text-[#4a7c5d] hover:text-[#0d5d3a]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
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

          {/* Quick Task Creation Form */}
          <form onSubmit={handleQuickAdd} className="bg-white p-4 rounded-3xl border border-[#0d5d3a]/15 shadow-sm space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={newTitle}
                onChange={e => setNewTitle(e.target.value)}
                placeholder="Add a new task for today (e.g. Review psychological research paper, Finish CS lab)..."
                className="flex-1 bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-2xl px-4 py-2.5 text-xs text-[#0a2617] placeholder:text-[#4a7c5d]/60 focus:outline-none focus:border-[#0d5d3a]"
              />
              <button
                type="button"
                onClick={() => setShowAdvancedInput(prev => !prev)}
                className="px-3 py-2 rounded-2xl bg-[#f7fbf8] text-[#4a7c5d] hover:text-[#0d5d3a] border border-[#0d5d3a]/15 text-xs font-bold transition cursor-pointer"
                title="Toggle priority & 2-minute starter step"
              >
                <ListFilter className="w-4 h-4" />
              </button>
              <button
                type="submit"
                disabled={!newTitle.trim()}
                className="flex items-center gap-1.5 px-5 py-2.5 rounded-2xl bg-[#0d5d3a] hover:bg-[#0a4a2e] text-white text-xs font-bold transition shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Task</span>
              </button>
            </div>

            {/* Advanced parameters: First Step & Priority */}
            {showAdvancedInput && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="pt-2 border-t border-[#0d5d3a]/10 space-y-3">
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="flex-1">
                    <label className="text-[11px] font-bold text-[#4a7c5d] mb-1 block">
                      🚀 2-Minute Micro Starter Step (Defeat Inertia)
                    </label>
                    <input
                      type="text"
                      value={newFirstStep}
                      onChange={e => setNewFirstStep(e.target.value)}
                      placeholder="e.g. Open PDF to page 12 and write first sentence"
                      className="w-full bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl px-3 py-1.5 text-xs text-[#0a2617] focus:outline-none focus:border-[#0d5d3a]"
                    />
                  </div>

                  <div className="flex items-center gap-4">
                    <div>
                      <label className="text-[11px] font-bold text-[#4a7c5d] mb-1 block">Priority Slot</label>
                      <div className="flex gap-1">
                        {[
                          { val: 1, label: 'Top 3 Must-Do' },
                          { val: 2, label: 'Normal' },
                          { val: 3, label: 'If Time Permits' },
                        ].map(p => (
                          <button
                            type="button"
                            key={p.val}
                            onClick={() => setNewPriority(p.val as any)}
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                              newPriority === p.val
                                ? 'bg-[#0d5d3a] text-white border-[#0d5d3a]'
                                : 'bg-[#f7fbf8] text-[#4a7c5d] border-[#0d5d3a]/15'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-[#4a7c5d] mb-1 block">Estimate</label>
                      <select
                        value={newEstMinutes}
                        onChange={e => setNewEstMinutes(Number(e.target.value))}
                        className="bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl px-2.5 py-1 text-xs text-[#0a2617] focus:outline-none"
                      >
                        <option value={15}>15 min</option>
                        <option value={25}>25 min (Pomodoro)</option>
                        <option value={50}>50 min (Deep Work)</option>
                      </select>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </form>

          {/* Must Do Section (Top 3 Priority Threshold) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-amber-500 fill-amber-500" />
                <h3 className="text-sm font-black text-[#0a2617] tracking-tight uppercase" style={{ fontFamily: 'Syne, sans-serif' }}>
                  Top 3 Must-Do Threshold
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                  {mustDoTasks.length}/3 Slots
                </span>
              </div>
              <span className="text-[11px] text-[#4a7c5d]">Strict focus to prevent task hoarding</span>
            </div>

            {mustDoTasks.length === 0 ? (
              <div className="p-6 text-center rounded-3xl bg-white border border-dashed border-[#0d5d3a]/20 text-[#4a7c5d] text-xs">
                No Priority 1 Must-Dos selected for today yet. Add your most crucial goal above.
              </div>
            ) : (
              <div className="space-y-2.5">
                {mustDoTasks.map(task => (
                  <TaskCardItem
                    key={task._id}
                    task={task}
                    onToggleComplete={() => toggleTaskComplete(task)}
                    onStartFocus={() => startFocusOnTask(task)}
                    onDelete={() => deleteTask(task._id)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Secondary Tasks Section */}
          {secondaryTasks.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center gap-2 px-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#4a7c5d]">
                  Secondary Tasks ({secondaryTasks.length})
                </h3>
              </div>
              <div className="space-y-2.5">
                {secondaryTasks.map(task => (
                  <TaskCardItem
                    key={task._id}
                    task={task}
                    onToggleComplete={() => toggleTaskComplete(task)}
                    onStartFocus={() => startFocusOnTask(task)}
                    onDelete={() => deleteTask(task._id)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── TAB 2: NOW FOCUS MODE ─────────────────────────────────── */}
      {activeTab === 'now' && (
        <div className="bg-white p-8 rounded-3xl border border-[#0d5d3a]/15 shadow-lg max-w-2xl mx-auto text-center space-y-6">
          {activeFocusTask ? (
            <>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#f0fbf4] text-[#0d5d3a] border border-[#0d5d3a]/20 text-xs font-bold">
                <Target className="w-3.5 h-3.5" />
                <span>Single-Task Focus Session</span>
              </div>

              <div className="space-y-2">
                <h2 className="text-2xl font-black text-[#0a2617]" style={{ fontFamily: 'Syne, sans-serif' }}>
                  {activeFocusTask.title}
                </h2>
                {activeFocusTask.firstStep && (
                  <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-900 font-semibold max-w-md mx-auto">
                    👉 First Step: {activeFocusTask.firstStep}
                  </div>
                )}
              </div>

              {/* Timer Display */}
              <div className="relative w-48 h-48 mx-auto flex flex-col items-center justify-center rounded-full bg-[#f7fbf8] border-4 border-[#0d5d3a] shadow-inner">
                <span className="text-4xl font-black text-[#0a2617] tracking-tight font-mono">
                  {formatTimer(timerSecondsLeft)}
                </span>
                <span className="text-[10px] font-bold text-[#4a7c5d] uppercase tracking-wider mt-1">
                  {timerRunning ? 'Session Active' : 'Paused'}
                </span>
              </div>

              {/* Timer Preset Buttons */}
              <div className="flex justify-center gap-2">
                {[
                  { label: '15m Quick', sec: 15 * 60 },
                  { label: '25m Pomodoro', sec: 25 * 60 },
                  { label: '50m Deep Work', sec: 50 * 60 },
                ].map(preset => (
                  <button
                    key={preset.sec}
                    onClick={() => {
                      setTimerDuration(preset.sec);
                      setTimerSecondsLeft(preset.sec);
                      setTimerRunning(false);
                    }}
                    className={`px-3 py-1 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      timerDuration === preset.sec
                        ? 'bg-[#0d5d3a] text-white border-[#0d5d3a]'
                        : 'bg-[#f7fbf8] text-[#4a7c5d] border-[#0d5d3a]/15 hover:bg-[#f0fbf4]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Timer Controls */}
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  onClick={() => setTimerRunning(prev => !prev)}
                  className="flex items-center gap-2 px-8 py-3 rounded-2xl bg-gradient-to-r from-[#0d5d3a] to-[#1a8a5a] text-white text-sm font-bold hover:from-[#0a4a2e] hover:to-[#0d5d3a] transition shadow-md shadow-[#0d5d3a]/20 cursor-pointer"
                >
                  {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
                  <span>{timerRunning ? 'Pause Timer' : 'Start Focus'}</span>
                </button>
                <button
                  onClick={() => {
                    setTimerRunning(false);
                    setTimerSecondsLeft(timerDuration);
                  }}
                  className="p-3 rounded-2xl bg-[#f7fbf8] border border-[#0d5d3a]/15 text-[#4a7c5d] hover:text-[#0d5d3a] transition cursor-pointer"
                  title="Reset Timer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  onClick={() => toggleTaskComplete(activeFocusTask)}
                  className="flex items-center gap-1.5 px-6 py-3 rounded-2xl bg-[#f0fbf4] text-[#0d5d3a] border border-[#0d5d3a]/20 text-xs font-bold hover:bg-[#e0f5ea] transition cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Mark Done</span>
                </button>
              </div>
            </>
          ) : (
            <div className="py-12 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#f0fbf4] text-[#0d5d3a] flex items-center justify-center mx-auto">
                <CheckSquare className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-[#0a2617]">All priorities completed!</h3>
              <p className="text-xs text-[#4a7c5d]">
                Select a task from Today to start a deep focus sprint.
              </p>
              <button
                onClick={() => setActiveTab('today')}
                className="px-5 py-2.5 rounded-2xl bg-[#0d5d3a] text-white text-xs font-bold hover:bg-[#0a4a2e] transition shadow-md cursor-pointer"
              >
                Go to Today's Tasks
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── TAB 3: INBOX ───────────────────────────────────────────── */}
      {activeTab === 'inbox' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-bold text-[#0a2617]">Captured Tasks Waiting for Triage</h3>
            <span className="text-xs text-[#4a7c5d]">{inboxTasks.length} unorganized items</span>
          </div>

          {inboxTasks.length === 0 ? (
            <div className="p-10 text-center rounded-3xl bg-white border border-[#0d5d3a]/15 text-xs text-[#4a7c5d] space-y-3">
              <Inbox className="w-8 h-8 text-[#0d5d3a] mx-auto opacity-70" />
              <p className="font-semibold">Your inbox is squeaky clean!</p>
              <p>Use the AI Brain Dump to rapidly capture tasks from your mind.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {inboxTasks.map(task => (
                <div
                  key={task._id}
                  className="bg-white p-4 rounded-2xl border border-[#0d5d3a]/15 shadow-sm flex items-center justify-between gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-bold text-[#0a2617] truncate">{task.title}</h4>
                    {task.firstStep && <p className="text-xs text-[#4a7c5d] truncate">👉 {task.firstStep}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={async () => {
                        await apiFetch(`/cadence/tasks/${task._id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ state: 'scheduled', scheduledDate: getTodayStr(), priority: 1 }),
                        });
                        fetchTasks();
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#0d5d3a] text-white text-xs font-bold hover:bg-[#0a4a2e] transition cursor-pointer"
                    >
                      Schedule Today
                    </button>
                    <button
                      onClick={() => deleteTask(task._id)}
                      className="p-1.5 rounded-xl text-[#4a7c5d] hover:text-red-600 transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 4: WEEKLY REVIEW & AI COACH ───────────────────────── */}
      {activeTab === 'review' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 rounded-3xl bg-white border border-[#0d5d3a]/15 shadow-sm space-y-1">
              <span className="text-[10px] uppercase font-bold text-[#4a7c5d] tracking-wider">Total Tasks Created</span>
              <div className="text-3xl font-black text-[#0a2617]">{tasks.length}</div>
              <span className="text-xs text-[#4a7c5d]">Cumulative capture</span>
            </div>
            <div className="p-5 rounded-3xl bg-white border border-[#0d5d3a]/15 shadow-sm space-y-1">
              <span className="text-[10px] uppercase font-bold text-[#4a7c5d] tracking-wider">Completed Work</span>
              <div className="text-3xl font-black text-[#0d5d3a]">{tasks.filter(t => t.state === 'done').length}</div>
              <span className="text-xs text-[#4a7c5d]">Successfully finished</span>
            </div>
            <div className="p-5 rounded-3xl bg-white border border-[#0d5d3a]/15 shadow-sm space-y-1">
              <span className="text-[10px] uppercase font-bold text-[#4a7c5d] tracking-wider">Total Postponements</span>
              <div className="text-3xl font-black text-amber-600">
                {tasks.reduce((sum, t) => sum + (t.postponeCount || 0), 0)}
              </div>
              <span className="text-xs text-[#4a7c5d]">Identified friction moments</span>
            </div>
          </div>

          {/* AI Performance Review Card */}
          <div className="bg-white p-6 rounded-3xl border border-[#0d5d3a]/15 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#0d5d3a]/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#f0fbf4] text-[#0d5d3a] flex items-center justify-center shadow-sm">
                  <Brain className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#0a2617]" style={{ fontFamily: 'Syne, sans-serif' }}>
                    AI Executive Functioning Coach
                  </h3>
                  <p className="text-xs text-[#4a7c5d]">
                    Synthesizes task momentum, friction points, and weekly recommendations.
                  </p>
                </div>
              </div>
              <button
                onClick={handleGenerateWeeklyReview}
                disabled={reviewLoading}
                className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#0d5d3a] hover:bg-[#0a4a2e] text-white text-xs font-bold transition shadow-md disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{reviewLoading ? 'Analyzing Momentum...' : 'Generate AI Review'}</span>
              </button>
            </div>

            {aiReviewText ? (
              <div className="p-5 rounded-2xl bg-[#f7fbf8] border border-[#0d5d3a]/15 text-sm leading-relaxed text-[#1e3a2b] whitespace-pre-wrap">
                {aiReviewText}
              </div>
            ) : (
              <p className="text-xs text-[#4a7c5d] text-center py-6">
                Click "Generate AI Review" to analyze your tasks and get evidence-based productivity recommendations.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ── MODAL: AI BRAIN DUMP ───────────────────────────────────── */}
      <AnimatePresence>
        {showBrainDump && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl border border-[#0d5d3a]/20 shadow-2xl p-6 max-w-xl w-full space-y-4 max-h-[85vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-[#0d5d3a]/10 pb-3">
                <div className="flex items-center gap-2">
                  <Brain className="w-5 h-5 text-[#0d5d3a]" />
                  <h3 className="text-base font-bold text-[#0a2617]" style={{ fontFamily: 'Syne, sans-serif' }}>
                    AI Brain Dump Decomposer
                  </h3>
                </div>
                <button
                  onClick={() => setShowBrainDump(false)}
                  className="p-1 rounded-full text-[#4a7c5d] hover:bg-[#f0fbf4] transition cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <p className="text-xs text-[#4a7c5d]">
                Type or paste everything bouncing around in your head. AI will break it down into clean, prioritized tasks with 2-minute starter steps.
              </p>

              <textarea
                rows={4}
                value={brainDumpText}
                onChange={e => setBrainDumpText(e.target.value)}
                placeholder="e.g. Study chapter 3 for midterms, mail professor about assignment extension, fix leaking tap in bathroom, buy groceries..."
                className="w-full bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-2xl p-4 text-xs text-[#0a2617] placeholder:text-[#4a7c5d]/60 focus:outline-none focus:border-[#0d5d3a]"
              />

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowBrainDump(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-[#4a7c5d] hover:bg-[#f0fbf4] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleRunBrainDump}
                  disabled={!brainDumpText.trim() || brainDumpLoading}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0d5d3a] to-[#1a8a5a] text-white text-xs font-bold hover:from-[#0a4a2e] transition shadow-md disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{brainDumpLoading ? 'Decomposing...' : 'Decompose with AI'}</span>
                </button>
              </div>

              {/* Parsed Decomposed Results */}
              {decomposedResult && (
                <div className="mt-4 pt-4 border-t border-[#0d5d3a]/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0d5d3a]">Extracted Actionable Tasks:</span>
                    {decomposedResult.tasks.length > 0 && (
                      <button
                        onClick={handleApproveAllDecomposed}
                        className="text-xs font-bold text-[#0d5d3a] hover:underline cursor-pointer"
                      >
                        Approve & Add All
                      </button>
                    )}
                  </div>

                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {decomposedResult.tasks.map((item, idx) => (
                      <div
                        key={idx}
                        className="bg-[#f7fbf8] p-3 rounded-2xl border border-[#0d5d3a]/10 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <h5 className="text-xs font-bold text-[#0a2617]">{item.title}</h5>
                          {item.firstStep && (
                            <p className="text-[11px] text-[#4a7c5d] truncate">👉 {item.firstStep}</p>
                          )}
                          <span className="text-[10px] font-semibold text-[#0d5d3a]/80">
                            {item.estimatedMinutes || 25}m · Priority {item.priority || 2}
                          </span>
                        </div>
                        <button
                          onClick={() => handleApproveDecomposedTask(item)}
                          className="px-3 py-1 rounded-xl bg-[#0d5d3a] text-white text-xs font-bold hover:bg-[#0a4a2e] transition shadow-sm cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── TASK CARD SUBCOMPONENT ──────────────────────────────────────────
function TaskCardItem({
  task,
  onToggleComplete,
  onStartFocus,
  onDelete,
}: {
  task: CadenceTaskItem;
  onToggleComplete: () => void;
  onStartFocus: () => void;
  onDelete: () => void;
}) {
  const isDone = task.state === 'done';

  return (
    <div
      className={`p-4 rounded-2xl border transition-all duration-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 group ${
        isDone
          ? 'bg-[#f7fbf8]/70 border-[#0d5d3a]/10 opacity-70'
          : task.priority === 1
          ? 'bg-white border-amber-300 shadow-sm'
          : 'bg-white border-[#0d5d3a]/15 shadow-sm hover:border-[#0d5d3a]/30'
      }`}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
        {/* Checkbox */}
        <button
          type="button"
          onClick={onToggleComplete}
          className={`w-6 h-6 rounded-xl flex items-center justify-center border transition cursor-pointer flex-shrink-0 mt-0.5 sm:mt-0 ${
            isDone
              ? 'bg-[#0d5d3a] border-[#0d5d3a] text-white'
              : 'border-[#0d5d3a]/30 hover:border-[#0d5d3a] bg-white'
          }`}
        >
          {isDone && <Check className="w-3.5 h-3.5 stroke-[3]" />}
        </button>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center flex-wrap gap-2">
            <h4 className={`text-sm font-bold break-words ${isDone ? 'line-through text-[#4a7c5d]' : 'text-[#0a2617]'}`}>
              {task.title}
            </h4>
            {task.priority === 1 && !isDone && (
              <span className="flex-shrink-0 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                Must-Do
              </span>
            )}
            <span className="flex-shrink-0 text-[10px] font-medium text-[#4a7c5d] bg-[#f7fbf8] px-2 py-0.5 rounded-md border border-[#0d5d3a]/10">
              {task.estimatedMinutes}m
            </span>
            {task.energyRequired && (
              <span className="flex-shrink-0 text-[10px] font-medium text-[#0d5d3a] bg-[#f0fbf4] px-2 py-0.5 rounded-md border border-[#0d5d3a]/15">
                {task.energyRequired === 'high' ? '⚡ High' : task.energyRequired === 'low' ? '🔋 Low' : '🌿 Med'}
              </span>
            )}
          </div>
          {task.firstStep && !isDone && (
            <p className="text-xs text-[#4a7c5d] break-words">
              👉 <span className="font-semibold text-[#0d5d3a]">2-min step:</span> {task.firstStep}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 flex-shrink-0 self-end sm:self-center pt-2 sm:pt-0 border-t sm:border-t-0 border-[#0d5d3a]/10 w-full sm:w-auto justify-end">
        {!isDone && (
          <button
            type="button"
            onClick={onStartFocus}
            className="flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#f0fbf4] hover:bg-[#0d5d3a] text-[#0d5d3a] hover:text-white text-xs font-bold border border-[#0d5d3a]/20 transition cursor-pointer shadow-xs"
            title="Focus on this task in Now Mode"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Focus Now</span>
          </button>
        )}
        <button
          type="button"
          onClick={onDelete}
          className="p-1.5 rounded-xl text-[#4a7c5d] hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
          title="Delete task"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
