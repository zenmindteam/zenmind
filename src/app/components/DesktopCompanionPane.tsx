import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2, Circle, Flame, Smile, Sparkles,
  Plus, ArrowUpRight, MessageCircle, BookHeart,
  CheckSquare, RefreshCw, PanelRightClose
} from 'lucide-react';
import { apiFetch } from '../api/client';

type CadenceTask = {
  _id: string;
  title: string;
  priority: number;
  state: string;
  estimatedMinutes?: number;
  projectName?: string;
};

type PulseHabit = {
  _id: string;
  title: string;
  category: string;
  currentStreak?: number;
  todayEntry?: {
    status: 'completed' | 'partial' | 'skipped' | 'missed';
  } | null;
};

type DesktopCompanionPaneProps = {
  onNavigate: (tab: any) => void;
  onOpenMoodCheckIn: () => void;
  activeTab: string;
  onCollapse: () => void;
};

export default function DesktopCompanionPane({
  onNavigate,
  onOpenMoodCheckIn,
  activeTab,
  onCollapse,
}: DesktopCompanionPaneProps) {
  const [tasks, setTasks] = useState<CadenceTask[]>([]);
  const [habits, setHabits] = useState<PulseHabit[]>([]);
  const [todayMood, setTodayMood] = useState<{ checkedIn: boolean; moodScore?: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [togglingTaskId, setTogglingTaskId] = useState<string | null>(null);
  const [togglingHabitId, setTogglingHabitId] = useState<string | null>(null);

  const fetchCompanionData = async () => {
    try {
      const [tasksRes, habitsRes, moodRes] = await Promise.allSettled([
        apiFetch<{ ok: boolean; tasks: CadenceTask[] }>('/cadence/tasks?state=scheduled,in_progress'),
        apiFetch<{ ok: boolean; habits: PulseHabit[] }>('/pulse/habits'),
        apiFetch<{ checkedIn: boolean; moodScore?: number }>('/zen-progress/mood/today'),
      ]);

      if (tasksRes.status === 'fulfilled' && tasksRes.value?.tasks) {
        setTasks(tasksRes.value.tasks.slice(0, 3));
      }
      if (habitsRes.status === 'fulfilled' && habitsRes.value?.habits) {
        setHabits(habitsRes.value.habits.slice(0, 3));
      }
      if (moodRes.status === 'fulfilled' && moodRes.value) {
        setTodayMood(moodRes.value);
      }
    } catch (e) {
      console.warn('[CompanionPane] data load warning:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCompanionData();
  }, [activeTab]);

  const handleToggleTask = async (taskId: string, currentState: string) => {
    const nextState = currentState === 'completed' ? 'scheduled' : 'completed';
    setTogglingTaskId(taskId);
    try {
      await apiFetch(`/cadence/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ state: nextState }),
      });
      setTasks(prev =>
        prev.map(t => (t._id === taskId ? { ...t, state: nextState } : t))
      );
      fetchCompanionData();
    } catch (e) {
      console.error('Failed to toggle task:', e);
    } finally {
      setTogglingTaskId(null);
    }
  };

  const handleToggleHabit = async (habitId: string, isCompleted: boolean) => {
    setTogglingHabitId(habitId);
    try {
      await apiFetch(`/pulse/habits/${habitId}/log`, {
        method: 'POST',
        body: JSON.stringify({ status: isCompleted ? 'uncomplete' : 'completed' }),
      });
      setHabits(prev =>
        prev.map(h =>
          h._id === habitId
            ? {
                ...h,
                todayEntry: isCompleted ? null : { status: 'completed' },
                currentStreak: isCompleted
                  ? Math.max(0, (h.currentStreak || 1) - 1)
                  : (h.currentStreak || 0) + 1,
              }
            : h
        )
      );
      fetchCompanionData();
    } catch (e) {
      console.error('Failed to toggle habit:', e);
    } finally {
      setTogglingHabitId(null);
    }
  };

  const todayDateStr = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date());

  return (
    <aside className="hidden xl:flex flex-col w-[340px] 2xl:w-[370px] shrink-0 bg-[#f4faf7] border-l border-[#0d5d3a]/15 h-full overflow-hidden select-none">
      {/* ── Slide Header ── */}
      <div className="px-4 py-3.5 border-b border-[#0d5d3a]/10 bg-white flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shadow-xs" />
          <div>
            <h3
              className="text-sm font-extrabold text-[#0d5d3a] tracking-tight leading-none"
              style={{ fontFamily: 'Syne, sans-serif' }}
            >
              Sanctuary Live Desk
            </h3>
            <span className="text-[11px] font-semibold text-[#d97706] mt-0.5 block leading-none">
              {todayDateStr}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={fetchCompanionData}
            className="p-1.5 rounded-xl hover:bg-[#e6f4ea] text-[#0d5d3a] transition"
            title="Refresh Slide Data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onCollapse}
            className="p-1.5 rounded-xl hover:bg-[#e6f4ea] text-[#0d5d3a] transition"
            title="Collapse Companion Slide"
          >
            <PanelRightClose className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ── Scrollable Body ── */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
        {/* 1. Today's Mood Status Card */}
        <div className="bg-white rounded-2xl border border-[#0d5d3a]/15 p-3.5 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-[#4a7c5d] uppercase tracking-wider flex items-center gap-1">
              <Smile className="w-3.5 h-3.5 text-[#0d5d3a]" />
              Today's Mood
            </span>
            {todayMood?.checkedIn ? (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                Logged
              </span>
            ) : (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                Pending
              </span>
            )}
          </div>

          {todayMood?.checkedIn ? (
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#0a2617] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                <span>Mood captured for today!</span>
              </p>
              <button
                type="button"
                onClick={() => onNavigate('journal')}
                className="text-[11px] font-bold text-[#0d5d3a] hover:underline flex items-center gap-0.5"
              >
                Journal <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-[#4a7c5d]">
                How are you feeling right now?
              </p>
              <button
                type="button"
                onClick={onOpenMoodCheckIn}
                className="px-2.5 py-1 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-[11px] font-bold shadow-xs hover:from-amber-600 transition flex items-center gap-1 flex-shrink-0"
              >
                <Plus className="w-3 h-3" /> Check In
              </button>
            </div>
          )}
        </div>

        {/* 2. Today's Cadence Focus (Top 3 Tasks) */}
        <div className="bg-white rounded-2xl border border-[#0d5d3a]/15 p-3.5 shadow-xs">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-1.5">
              <div className="w-5 h-5 rounded-lg bg-[#0d5d3a]/10 text-[#0d5d3a] flex items-center justify-center">
                <CheckSquare className="w-3 h-3" />
              </div>
              <span className="text-xs font-bold text-[#0a2617]">
                Cadence Focus
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('cadence')}
              className="text-[10px] font-bold text-[#0d5d3a] hover:underline flex items-center gap-0.5"
            >
              Open Tasks <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          {tasks.length === 0 ? (
            <div className="text-center py-4 px-2 border border-dashed border-[#0d5d3a]/20 rounded-xl">
              <p className="text-xs text-[#4a7c5d] mb-2 font-medium">
                No scheduled tasks for today.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('cadence')}
                className="px-3 py-1 text-[11px] font-bold text-[#0d5d3a] bg-[#e6f4ea] hover:bg-[#d1ebd7] rounded-lg transition"
              >
                + Plan in Cadence
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {tasks.map((task) => {
                const isCompleted = task.state === 'completed';
                return (
                  <div
                    key={task._id}
                    className={`flex items-start gap-2 p-2 rounded-xl border transition-all ${
                      isCompleted
                        ? 'bg-[#f0fbf4] border-[#10b981]/30 opacity-70'
                        : 'bg-[#fafdfb] border-[#0d5d3a]/10 hover:border-[#0d5d3a]/25'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={togglingTaskId === task._id}
                      onClick={() => handleToggleTask(task._id, task.state)}
                      className="mt-0.5 flex-shrink-0 text-[#0d5d3a] hover:scale-110 transition disabled:opacity-50"
                    >
                      {isCompleted ? (
                        <CheckCircle2 className="w-4 h-4 text-[#10b981] fill-emerald-100" />
                      ) : (
                        <Circle className="w-4 h-4 text-[#0d5d3a]/40 hover:text-[#0d5d3a]" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-xs font-semibold leading-tight truncate ${
                          isCompleted
                            ? 'line-through text-[#4a7c5d]'
                            : 'text-[#0a2617]'
                        }`}
                      >
                        {task.title}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span
                          className={`text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded ${
                            task.priority === 1
                              ? 'bg-rose-100 text-rose-700'
                              : task.priority === 2
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {task.priority === 1 ? 'High' : task.priority === 2 ? 'Med' : 'Low'}
                        </span>
                        {task.projectName && (
                          <span className="text-[9px] text-[#4a7c5d]/80 truncate">
                            • {task.projectName}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. Today's Pulse Rhythm (Atomic Habits) */}
        <div className="bg-white rounded-2xl border border-[#0d5d3a]/15 p-3.5 shadow-xs">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-1.5">
              <div className="w-5 h-5 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center">
                <Flame className="w-3 h-3" />
              </div>
              <span className="text-xs font-bold text-[#0a2617]">
                Pulse Habits
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('pulse')}
              className="text-[10px] font-bold text-[#0d5d3a] hover:underline flex items-center gap-0.5"
            >
              Open Habits <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          {habits.length === 0 ? (
            <div className="text-center py-4 px-2 border border-dashed border-[#0d5d3a]/20 rounded-xl">
              <p className="text-xs text-[#4a7c5d] mb-2 font-medium">
                No active habits setup yet.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('pulse')}
                className="px-3 py-1 text-[11px] font-bold text-[#0d5d3a] bg-[#e6f4ea] hover:bg-[#d1ebd7] rounded-lg transition"
              >
                + Add in Pulse
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {habits.map((habit) => {
                const isCompleted = habit.todayEntry?.status === 'completed';
                return (
                  <div
                    key={habit._id}
                    className={`flex items-center justify-between gap-2 p-2 rounded-xl border transition-all ${
                      isCompleted
                        ? 'bg-[#f0fbf4] border-[#10b981]/30'
                        : 'bg-[#fafdfb] border-[#0d5d3a]/10 hover:border-[#0d5d3a]/25'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <button
                        type="button"
                        disabled={togglingHabitId === habit._id}
                        onClick={() => handleToggleHabit(habit._id, isCompleted)}
                        className="flex-shrink-0 text-[#0d5d3a] hover:scale-110 transition disabled:opacity-50"
                      >
                        {isCompleted ? (
                          <CheckCircle2 className="w-4 h-4 text-[#10b981] fill-emerald-100" />
                        ) : (
                          <Circle className="w-4 h-4 text-[#0d5d3a]/40 hover:text-[#0d5d3a]" />
                        )}
                      </button>
                      <span
                        className={`text-xs font-semibold truncate ${
                          isCompleted ? 'text-[#0d5d3a]' : 'text-[#0a2617]'
                        }`}
                      >
                        {habit.title}
                      </span>
                    </div>

                    <span className="text-[10px] font-black text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-full flex items-center gap-0.5 flex-shrink-0">
                      <Flame className="w-3 h-3 text-orange-500 fill-orange-500" />
                      {habit.currentStreak || 0}d
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 4. Zeni Micro-Coach Live Thought */}
        <div className="bg-gradient-to-br from-[#0d5d3a] to-[#10b981] rounded-2xl p-3.5 text-white shadow-sm relative overflow-hidden">
          <div className="flex items-center gap-2 mb-1.5">
            <Sparkles className="w-4 h-4 text-emerald-200" />
            <span
              className="text-xs font-extrabold uppercase tracking-wider text-emerald-100"
              style={{ fontFamily: 'Syne, sans-serif' }}
            >
              Zeni Live Nudge
            </span>
          </div>
          <p className="text-xs text-white/95 leading-relaxed font-medium">
            "Progress isn't defined by speed, but by consistency. One task completed with focus is enough for today."
          </p>
          <button
            type="button"
            onClick={() => onNavigate('aichat')}
            className="mt-2.5 w-full py-1.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-[11px] font-bold backdrop-blur transition flex items-center justify-center gap-1"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Chat with Zeni in AI Chat
          </button>
        </div>

        {/* 5. Fast Launcher Shortcuts Grid */}
        <div className="bg-white rounded-2xl border border-[#0d5d3a]/15 p-3 shadow-xs">
          <span className="text-[10px] font-bold text-[#4a7c5d] uppercase tracking-wider block mb-2">
            Sanctuary Quick Jump
          </span>
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => onNavigate('aichat')}
              title="AI Chat"
              className="p-2 rounded-xl bg-[#f4faf7] hover:bg-[#e6f4ea] text-[#0d5d3a] flex flex-col items-center gap-1 transition"
            >
              <MessageCircle className="w-4 h-4" />
              <span className="text-[9px] font-bold">Chat</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('journal')}
              title="Journal"
              className="p-2 rounded-xl bg-[#fef8ec] hover:bg-[#fef3c7] text-[#d97706] flex flex-col items-center gap-1 transition"
            >
              <BookHeart className="w-4 h-4" />
              <span className="text-[9px] font-bold">Journal</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('cadence')}
              title="Cadence Tasks"
              className="p-2 rounded-xl bg-[#f4faf7] hover:bg-[#e6f4ea] text-[#0d5d3a] flex flex-col items-center gap-1 transition"
            >
              <CheckSquare className="w-4 h-4" />
              <span className="text-[9px] font-bold">Cadence</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('pulse')}
              title="Pulse Habits"
              className="p-2 rounded-xl bg-[#fef8ec] hover:bg-[#fef3c7] text-[#d97706] flex flex-col items-center gap-1 transition"
            >
              <Flame className="w-4 h-4" />
              <span className="text-[9px] font-bold">Pulse</span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
