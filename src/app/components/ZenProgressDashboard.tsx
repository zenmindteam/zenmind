import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Chart as ChartJS,
  CategoryScale, LinearScale, BarElement, PointElement, LineElement,
  ArcElement, Title, Tooltip, Legend, Filler
} from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';
import { apiFetch } from '../api/client';
import MoodCheckIn from './MoodCheckIn';
import WeeklyInsightsBanner from './WeeklyInsightsBanner';
import {
  TrendingUp, MessageCircle, Flame, Heart, BarChart3,
  Calendar, RefreshCw, Smile, PlusCircle, Sparkles, CheckCircle2,
  Zap, Compass, ChevronDown, ChevronUp, Activity, Scale, ShieldCheck
} from 'lucide-react';

ChartJS.register(
  CategoryScale, LinearScale, BarElement, PointElement, LineElement,
  ArcElement, Title, Tooltip, Legend, Filler
);

type ProgressData = {
  range: string;
  labels: string[];
  dateKeys: string[];
  sessionsPerDay: number[];
  messagesPerDay: number[];
  moodPerDay: (number | null)[];
  cadenceCompletedPerDay: number[];
  pulseCompletedPerDay: number[];
  activityPerDay: number[];
  consistencyPerDay?: number[];
  moodDistribution?: {
    thriving: number;
    balanced: number;
    rough: number;
    totalLogged: number;
  };
  careVsWork?: {
    selfCareActions: number;
    workActions: number;
    selfCareRatio: number;
    workRatio: number;
  };
  categoryBreakdown: Record<string, number>;
  summary: {
    totalSessions: number;
    totalMessages: number;
    totalCadenceCompleted: number;
    totalPulseCheckIns: number;
    totalJournalEntries: number;
    totalActions: number;
    avgMood: number | null;
    streak: number;
    daysTracked: number;
    hasActivity: boolean;
  };
};

const CATEGORY_LABELS: Record<string, string> = {
  anxiety:       'Anxiety',
  depression:    'Depression',
  stress:        'Stress',
  exam_pressure: 'Exam Pressure',
  bullying:      'Bullying',
  loneliness:    'Loneliness',
  family_issues: 'Family',
  self_esteem:   'Self-Esteem',
  trauma:        'Trauma',
  Health:        'Health Habits',
  Fitness:       'Fitness',
  Learning:      'Learning',
  Career:        'Career & Focus',
  Mind:          'Mindfulness',
  Personal:      'Personal Growth',
  other:         'Other',
};

const CATEGORY_COLORS_PIE = [
  '#0d5d3a', '#10b981', '#059669', '#34d399', '#6ee7b7',
  '#a7f3d0', '#064e3b', '#047857', '#065f46', '#0284c7',
  '#8b5cf6', '#f59e0b', '#ec4899', '#14b8a6'
];

function StatCard({ label, value, sub, icon, color }: {
  label: string; value: string | number; sub?: string;
  icon: React.ReactNode; color: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
      className="bg-white rounded-3xl border border-[#0d5d3a]/10 p-4 shadow-sm flex items-start gap-3 hover:border-[#0d5d3a]/25 transition-all"
    >
      <div className={`w-10 h-10 rounded-2xl flex items-center justify-center text-white shadow-md flex-shrink-0 ${color}`}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xl font-black text-[#0a2617] truncate" style={{ fontFamily: 'Syne,sans-serif' }}>
          {value}
        </div>
        <div className="text-xs font-semibold text-[#4a7c5d] mt-0.5 leading-tight">{label}</div>
        {sub && <div className="text-[10px] text-[#4a7c5d]/70 mt-0.5 leading-tight truncate">{sub}</div>}
      </div>
    </motion.div>
  );
}

const chartBaseOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      backgroundColor: '#ffffff',
      titleColor: '#0a2617',
      bodyColor: '#4a7c5d',
      borderColor: 'rgba(13,93,58,0.12)',
      borderWidth: 1,
      padding: 10,
      cornerRadius: 12,
    },
  },
  scales: {
    x: {
      grid: { display: false },
      ticks: { color: '#4a7c5d', font: { size: 11 } },
      border: { display: false },
    },
    y: {
      grid: { color: 'rgba(13,93,58,0.06)' },
      ticks: { color: '#4a7c5d', font: { size: 11 } },
      border: { display: false },
      beginAtZero: true,
    },
  },
};

export default function ZenProgressDashboard() {
  const [data, setData]       = useState<ProgressData | null>(null);
  const [range, setRange]     = useState<'weekly' | 'monthly'>('weekly');
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);
  const [showMood, setShowMood] = useState(false);
  const [checkedIn, setCheckedIn] = useState(false);
  const [aiInsight, setAiInsight] = useState<string | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);

  const [showWeeklyReport, setShowWeeklyReport] = useState(false);

  const fetchData = async (r: 'weekly' | 'monthly') => {
    setLoading(true);
    setError(null);
    try {
      const [progress, todayMood] = await Promise.all([
        apiFetch<ProgressData>(`/zen-progress?range=${r}`),
        apiFetch<{ checkedIn: boolean }>('/zen-progress/mood/today'),
      ]);
      setData(progress);
      setCheckedIn(todayMood.checkedIn);
      fetchAiInsights(r);
    } catch (e: any) {
      setError(e.message || 'Failed to load progress data');
    } finally {
      setLoading(false);
    }
  };

  const fetchAiInsights = async (r: 'weekly' | 'monthly') => {
    setLoadingAi(true);
    try {
      const res = await apiFetch<{ ok: boolean; insight: string }>(`/zen-progress/ai-insights?range=${r}`);
      if (res?.insight) {
        setAiInsight(res.insight);
      }
    } catch (e) {
      console.warn('[ZenProgress] AI insight load warning:', e);
    } finally {
      setLoadingAi(false);
    }
  };

  useEffect(() => {
    fetchData(range);
  }, [range]);

  // Display data if there is any activity (mood, journal, cadence, pulse, session)
  const isEmpty = !loading && data && !data.summary.hasActivity;

  /* ── 1. Cadence Tasks & Pulse Habits Momentum Chart ───────────────── */
  const momentumChart = data ? {
    labels: data.labels,
    datasets: [
      {
        label: 'Cadence Tasks Done',
        data: data.cadenceCompletedPerDay || [],
        backgroundColor: 'rgba(13, 93, 58, 0.85)',
        borderRadius: 8,
        borderSkipped: false,
      },
      {
        label: 'Pulse Habits Kept',
        data: data.pulseCompletedPerDay || [],
        backgroundColor: 'rgba(16, 185, 129, 0.65)',
        borderRadius: 8,
        borderSkipped: false,
      },
    ],
  } : null;

  /* ── 2. Mood Trajectory Chart ─────────────────────────────────────── */
  const moodChart = data ? {
    labels: data.labels,
    datasets: [{
      label: 'Wellness / Mood (1-10)',
      data: data.moodPerDay,
      borderColor: '#f59e0b',
      backgroundColor: 'rgba(245, 158, 11, 0.08)',
      fill: true,
      tension: 0.4,
      pointBackgroundColor: (data.moodPerDay || []).map(v =>
        v === null ? 'transparent' : v >= 7 ? '#10b981' : v >= 4 ? '#f59e0b' : '#ef4444'
      ),
      pointRadius: (data.moodPerDay || []).map(v => v === null ? 0 : 5),
      pointHoverRadius: 7,
      spanGaps: true,
    }],
  } : null;

  /* ── 3. Daily Consistency Adherence (%) Chart ─────────────────────── */
  const consistencyChart = data && data.consistencyPerDay ? {
    labels: data.labels,
    datasets: [{
      label: 'Daily Consistency Rate (%)',
      data: data.consistencyPerDay,
      backgroundColor: (data.consistencyPerDay || []).map(v =>
        v >= 80 ? 'rgba(13, 93, 58, 0.85)' : v >= 50 ? 'rgba(16, 185, 129, 0.75)' : 'rgba(245, 158, 11, 0.75)'
      ),
      borderRadius: 8,
      borderSkipped: false,
    }],
  } : null;

  /* ── 4. Sessions & Messages Chart ─────────────────────────────────── */
  const sessionsChart = data ? {
    labels: data.labels,
    datasets: [{
      label: 'Sessions',
      data: data.sessionsPerDay,
      backgroundColor: 'rgba(13, 93, 58, 0.75)',
      borderRadius: 8,
      borderSkipped: false,
    }],
  } : null;

  const messagesChart = data ? {
    labels: data.labels,
    datasets: [{
      label: 'Zeni Messages',
      data: data.messagesPerDay,
      borderColor: '#10b981',
      backgroundColor: 'rgba(16, 185, 129, 0.08)',
      fill: true,
      tension: 0.4,
      pointBackgroundColor: '#10b981',
      pointRadius: 4,
      pointHoverRadius: 6,
    }],
  } : null;

  const moodOpts = {
    ...chartBaseOptions,
    scales: {
      ...chartBaseOptions.scales,
      y: {
        ...chartBaseOptions.scales.y,
        min: 0,
        max: 10,
        ticks: { ...chartBaseOptions.scales.y.ticks, stepSize: 2 },
      },
    },
  };

  const consistencyOpts = {
    ...chartBaseOptions,
    scales: {
      ...chartBaseOptions.scales,
      y: {
        ...chartBaseOptions.scales.y,
        min: 0,
        max: 100,
        ticks: {
          ...chartBaseOptions.scales.y.ticks,
          stepSize: 25,
          callback: (val: any) => `${val}%`,
        },
      },
    },
    plugins: {
      ...chartBaseOptions.plugins,
      tooltip: {
        ...chartBaseOptions.plugins.tooltip,
        callbacks: {
          label: (context: any) => `Consistency: ${context.parsed.y}% adherence`,
        },
      },
    },
  };

  const stackedBarOpts = {
    ...chartBaseOptions,
    scales: {
      x: {
        ...chartBaseOptions.scales.x,
        stacked: true,
      },
      y: {
        ...chartBaseOptions.scales.y,
        stacked: true,
      },
    },
    plugins: {
      ...chartBaseOptions.plugins,
      legend: {
        display: true,
        position: 'top' as const,
        labels: {
          color: '#4a7c5d',
          boxWidth: 10,
          boxHeight: 10,
          usePointStyle: true,
          font: { size: 11, weight: 'bold' as any },
        },
      },
    },
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[400px]">
        <motion.div animate={{ rotate: 360 }} transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}>
          <RefreshCw className="w-7 h-7 text-[#0d5d3a]" />
        </motion.div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-[#f7fbf8]">
      {showMood && (
        <MoodCheckIn
          onClose={() => setShowMood(false)}
          onSaved={() => { setCheckedIn(true); fetchData(range); }}
        />
      )}

      {/* Sticky header controls */}
      <div className="flex-shrink-0 sticky top-0 z-10 bg-[#f7fbf8]/95 backdrop-blur border-b border-[#0d5d3a]/10 px-4 sm:px-6 pt-3 pb-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          {/* Mood Check-In trigger */}
          <div className="flex items-center gap-2">
            {!checkedIn ? (
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => setShowMood(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs sm:text-sm font-bold shadow-sm hover:from-amber-600 transition"
              >
                <Smile className="w-4 h-4" /> Log Today's Mood
              </motion.button>
            ) : (
              <div className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-[#f0fbf4] text-[#0d5d3a] text-xs sm:text-sm font-bold border border-[#0d5d3a]/15 shadow-sm">
                <CheckCircle2 className="w-4 h-4 text-[#10b981]" /> Today's Mood Recorded
              </div>
            )}
          </div>

          {/* Range selection */}
          <div className="flex items-center gap-1.5 rounded-2xl bg-white p-1 border border-[#0d5d3a]/15 shadow-sm">
            {(['weekly', 'monthly'] as const).map(r => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                  range === r
                    ? 'bg-[#0d5d3a] text-white shadow-sm'
                    : 'text-[#4a7c5d] hover:text-[#0d5d3a]'
                }`}
              >
                {r === 'weekly' ? '7 Days' : '30 Days'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Scrollable dashboard body */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 text-red-700 px-4 py-3 text-sm">
            {error}
          </div>
        )}

        {/* Zeni AI Momentum & Wellness Synthesis Executive Card */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl border border-[#0d5d3a]/20 bg-gradient-to-br from-white via-[#f7fbf8] to-[#f0fbf4] shadow-sm overflow-hidden"
        >
          {/* Card Top Header */}
          <div className="p-5 pb-4 flex items-start justify-between gap-3 border-b border-[#0d5d3a]/10 flex-wrap sm:flex-nowrap">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#0d5d3a] to-[#10b981] text-white flex items-center justify-center shadow-md flex-shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-base sm:text-lg font-black text-[#0a2617] tracking-tight" style={{ fontFamily: 'Syne, sans-serif' }}>
                    Zeni AI Wellness Momentum
                  </h4>
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-[#0d5d3a] border border-emerald-200">
                    Live Synthesis
                  </span>
                </div>
                <p className="text-xs text-[#4a7c5d] mt-0.5">
                  Continuous psychological trajectory synthesized from habits, tasks, and mood logs
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              <button
                type="button"
                onClick={() => setShowWeeklyReport(!showWeeklyReport)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition border ${
                  showWeeklyReport
                    ? 'bg-[#0d5d3a] text-white border-[#0d5d3a]'
                    : 'bg-white text-[#0d5d3a] border-[#0d5d3a]/20 hover:bg-[#e6f4ea]'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>{showWeeklyReport ? 'Hide Weekly Report' : 'Weekly Deep-Dive'}</span>
                {showWeeklyReport ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              <button
                onClick={() => fetchAiInsights(range)}
                disabled={loadingAi}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-[#0d5d3a] bg-white border border-[#0d5d3a]/20 hover:bg-[#f0fbf4] transition shadow-xs disabled:opacity-50"
                title="Refresh synthesis with latest data"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingAi ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* Quick Trajectory Status Pills */}
          <div className="px-5 py-3 bg-white/70 backdrop-blur border-b border-[#0d5d3a]/10 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#f0fbf4] border border-[#0d5d3a]/10">
              <TrendingUp className="w-4 h-4 text-[#0d5d3a]" />
              <div>
                <span className="text-[#4a7c5d] block text-[10px] font-medium">Trajectory Velocity</span>
                <span className="font-bold text-[#0a2617]">
                  {data?.summary.totalActions && data.summary.totalActions > 5 ? 'Steady Momentum' : 'Building Rhythm'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50/70 border border-amber-200/50">
              <Activity className="w-4 h-4 text-amber-600" />
              <div>
                <span className="text-[#4a7c5d] block text-[10px] font-medium">Self-Care vs Output</span>
                <span className="font-bold text-[#0a2617]">
                  {data?.careVsWork ? `${data.careVsWork.selfCareRatio}% Mindful Ratio` : 'Tracking Equilibrium'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200/50">
              <Heart className="w-4 h-4 text-emerald-600" />
              <div>
                <span className="text-[#4a7c5d] block text-[10px] font-medium">Equilibrium State</span>
                <span className="font-bold text-[#0a2617]">
                  {data?.summary.avgMood != null
                    ? data.summary.avgMood >= 7 ? 'Stable & Uplifted'
                    : data.summary.avgMood >= 4 ? 'Reflective & Centered'
                    : 'Gentle Care Recommended'
                    : 'Awaiting Check-in'}
                </span>
              </div>
            </div>
          </div>

          {/* Synthesized AI Insight Container */}
          <div className="p-5">
            <div className="rounded-2xl p-4 bg-white border-l-4 border-l-[#10b981] border border-[#0d5d3a]/10 shadow-xs relative">
              {loadingAi ? (
                <div className="flex items-center gap-2.5 text-xs text-[#4a7c5d] py-1">
                  <RefreshCw className="w-4 h-4 animate-spin text-[#0d5d3a]" />
                  <span>Synthesizing multi-source signals with Groq AI intelligence...</span>
                </div>
              ) : (
                <>
                  <p className="text-sm text-[#0a2617] leading-relaxed font-medium">
                    "{aiInsight || "Every small step counts. Maintaining consistency with your daily check-ins and tasks is laying the foundation for lasting mental clarity and emotional resilience."}"
                  </p>
                  <div className="mt-2.5 pt-2.5 border-t border-[#0d5d3a]/10 flex items-center justify-between text-xs text-[#4a7c5d]">
                    <span className="flex items-center gap-1.5 font-semibold text-[#0d5d3a]">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#10b981]" />
                      Actionable Nudge: Prioritize completing your 1 top task in Cadence and 1 habit in Pulse today.
                    </span>
                    <span className="text-[10px] text-[#4a7c5d]/70 hidden sm:inline">
                      Updated in real time
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Expandable Weekly Detailed Insights & Guided Resources */}
          {showWeeklyReport && (
            <div className="border-t border-[#0d5d3a]/15 bg-white p-4">
              <WeeklyInsightsBanner />
            </div>
          )}
        </motion.div>

        {/* Empty state if zero activity */}
        {isEmpty ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col items-center justify-center py-16 text-center bg-white rounded-3xl border border-[#0d5d3a]/10 p-8 shadow-sm"
          >
            <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-[#0d5d3a] to-[#10b981] flex items-center justify-center text-white text-2xl mb-4 shadow-md">
              <Compass className="w-8 h-8 text-white" />
            </div>
            <h3 className="text-xl font-bold text-[#0a2617] mb-2" style={{ fontFamily: 'Syne,sans-serif' }}>
              Your Journey Begins With One Action
            </h3>
            <p className="text-[#4a7c5d] max-w-sm text-sm mb-5 leading-relaxed">
              Log today's mood, complete a task in Cadence, check in a habit in Pulse, or chat with Zeni. Your personalized wellness charts will light up right here.
            </p>
            <button
              onClick={() => setShowMood(true)}
              className="px-5 py-2.5 rounded-2xl bg-[#0d5d3a] text-white text-sm font-bold shadow-md hover:bg-[#0a462b] transition flex items-center gap-2"
            >
              <Smile className="w-4 h-4" /> Start by Logging Mood
            </button>
          </motion.div>
        ) : (
          <>
            {/* Stat Cards Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <StatCard
                label="Total Actions"
                value={data?.summary.totalActions ?? 0}
                sub="tasks, habits & check-ins"
                icon={<Zap className="w-5 h-5" />}
                color="bg-gradient-to-br from-[#0d5d3a] to-[#10b981]"
              />
              <StatCard
                label="Cadence Done"
                value={data?.summary.totalCadenceCompleted ?? 0}
                sub="tasks executed"
                icon={<CheckCircle2 className="w-5 h-5" />}
                color="bg-gradient-to-br from-emerald-600 to-teal-500"
              />
              <StatCard
                label="Avg Mood Score"
                value={data?.summary.avgMood != null ? `${data.summary.avgMood}/10` : '—'}
                sub={data?.summary.avgMood != null
                  ? data.summary.avgMood >= 7 ? 'Stable & Uplifted'
                  : data.summary.avgMood >= 4 ? 'Moderate'
                  : 'Needs Self-Care'
                  : 'Check in today'}
                icon={<Heart className="w-5 h-5" />}
                color="bg-gradient-to-br from-rose-500 to-pink-400"
              />
              <StatCard
                label="Active Streak"
                value={`${data?.summary.streak ?? 0} Days`}
                sub="consecutive consistency"
                icon={<Flame className="w-5 h-5" />}
                color="bg-gradient-to-br from-amber-500 to-orange-400"
              />
            </div>

            {/* Main Graphs: Cadence & Pulse Execution + Mood Trajectory */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Cadence + Pulse Momentum Bar Chart */}
              {momentumChart && (
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 }}
                  className="bg-white rounded-3xl border border-[#0d5d3a]/10 p-5 shadow-sm"
                >
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <div className="text-sm font-bold text-[#0a2617]">Action Momentum (Cadence & Pulse)</div>
                      <div className="text-xs text-[#4a7c5d]">Completed tasks & daily habit completions</div>
                    </div>
                    <div className="w-8 h-8 rounded-xl bg-emerald-50 flex items-center justify-center">
                      <TrendingUp className="w-4 h-4 text-[#0d5d3a]" />
                    </div>
                  </div>
                  <div className="h-48">
                    <Bar data={momentumChart} options={stackedBarOpts as any} />
                  </div>
                </motion.div>
              )}

              {/* Mood Trajectory Line Chart */}
              {moodChart && (
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.15 }}
                  className="bg-white rounded-3xl border border-[#0d5d3a]/10 p-5 shadow-sm"
                >
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <div className="text-sm font-bold text-[#0a2617]">Mood & Wellness Trajectory</div>
                      <div className="text-xs text-[#4a7c5d]">
                        Multi-source mood tracking (1-10 scale)
                      </div>
                    </div>
                    {!checkedIn && (
                      <button
                        onClick={() => setShowMood(true)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 text-amber-700 text-xs font-bold border border-amber-200 hover:bg-amber-100 transition"
                      >
                        <PlusCircle className="w-3.5 h-3.5" /> Check-in
                      </button>
                    )}
                  </div>
                  <div className="h-48">
                    <Line data={moodChart} options={moodOpts as any} />
                  </div>
                </motion.div>
              )}
            </div>

            {/* New Analytics: Daily Consistency Rate (%) Bar Chart */}
            {consistencyChart && (
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                className="bg-white rounded-3xl border border-[#0d5d3a]/10 p-5 shadow-sm"
              >
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <div className="text-sm font-bold text-[#0a2617] flex items-center gap-2">
                      <span>Daily Consistency Rate (%)</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#f0fbf4] text-[#0d5d3a] border border-[#0d5d3a]/15">
                        Target: &ge; 75%
                      </span>
                    </div>
                    <div className="text-xs text-[#4a7c5d]">
                      Adherence score calculated from your planned cadence tasks, pulse habits & check-ins
                    </div>
                  </div>
                  <div className="w-8 h-8 rounded-xl bg-emerald-50 flex items-center justify-center">
                    <Activity className="w-4 h-4 text-[#0d5d3a]" />
                  </div>
                </div>
                <div className="h-48">
                  <Bar data={consistencyChart} options={consistencyOpts as any} />
                </div>
              </motion.div>
            )}

            {/* Diagnostic Row: Emotional State Breakdown & Mindful Self-Care vs Work Balance */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Emotional State & Mood Distribution */}
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.25 }}
                className="bg-white rounded-3xl border border-[#0d5d3a]/10 p-5 shadow-sm flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <div className="text-sm font-bold text-[#0a2617]">Emotional Balance Breakdown</div>
                      <div className="text-xs text-[#4a7c5d]">
                        Distribution of logged feelings ({data?.moodDistribution?.totalLogged || 0} entries recorded)
                      </div>
                    </div>
                    <div className="w-8 h-8 rounded-xl bg-amber-50 flex items-center justify-center">
                      <Heart className="w-4 h-4 text-amber-600" />
                    </div>
                  </div>

                  {/* Horizontal visual distributions */}
                  <div className="mt-4 space-y-3">
                    {/* Thriving (8-10) */}
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-bold text-[#0a2617] flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                          Thriving & Uplifted (8-10)
                        </span>
                        <span className="font-bold text-[#0d5d3a]">
                          {data?.moodDistribution?.thriving || 0} days
                          {data?.moodDistribution?.totalLogged
                            ? ` (${Math.round(((data.moodDistribution.thriving || 0) / data.moodDistribution.totalLogged) * 100)}%)`
                            : ''}
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-500"
                          style={{
                            width: `${data?.moodDistribution?.totalLogged
                              ? Math.round(((data.moodDistribution.thriving || 0) / data.moodDistribution.totalLogged) * 100)
                              : 0}%`
                          }}
                        />
                      </div>
                    </div>

                    {/* Balanced (5-7) */}
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-bold text-[#0a2617] flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                          Centered & Balanced (5-7)
                        </span>
                        <span className="font-bold text-amber-700">
                          {data?.moodDistribution?.balanced || 0} days
                          {data?.moodDistribution?.totalLogged
                            ? ` (${Math.round(((data.moodDistribution.balanced || 0) / data.moodDistribution.totalLogged) * 100)}%)`
                            : ''}
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-amber-400 to-yellow-300 rounded-full transition-all duration-500"
                          style={{
                            width: `${data?.moodDistribution?.totalLogged
                              ? Math.round(((data.moodDistribution.balanced || 0) / data.moodDistribution.totalLogged) * 100)
                              : 0}%`
                          }}
                        />
                      </div>
                    </div>

                    {/* Heavy / Needs Care (1-4) */}
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-bold text-[#0a2617] flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                          Heavy / Needs Care (1-4)
                        </span>
                        <span className="font-bold text-rose-600">
                          {data?.moodDistribution?.rough || 0} days
                          {data?.moodDistribution?.totalLogged
                            ? ` (${Math.round(((data.moodDistribution.rough || 0) / data.moodDistribution.totalLogged) * 100)}%)`
                            : ''}
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-rose-500 to-pink-400 rounded-full transition-all duration-500"
                          style={{
                            width: `${data?.moodDistribution?.totalLogged
                              ? Math.round(((data.moodDistribution.rough || 0) / data.moodDistribution.totalLogged) * 100)
                              : 0}%`
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-[#0d5d3a]/10 text-xs text-[#4a7c5d] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#10b981] flex-shrink-0" />
                  <span>
                    {data?.moodDistribution && data.moodDistribution.totalLogged > 0
                      ? data.moodDistribution.thriving >= data.moodDistribution.rough
                        ? 'Your emotional trajectory has remained predominantly stable and uplifting.'
                        : 'Gentle pacing advised. Prioritize light habits and reflection breaks.'
                      : 'Log your daily mood to visualize emotional fluctuations over time.'}
                  </span>
                </div>
              </motion.div>

              {/* Mindful Self-Care vs Work Output Equilibrium */}
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
                className="bg-white rounded-3xl border border-[#0d5d3a]/10 p-5 shadow-sm flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <div className="text-sm font-bold text-[#0a2617]">Self-Care vs Work Output</div>
                      <div className="text-xs text-[#4a7c5d]">
                        Equilibrium between task execution and restorative wellness habits
                      </div>
                    </div>
                    <div className="w-8 h-8 rounded-xl bg-teal-50 flex items-center justify-center">
                      <Scale className="w-4 h-4 text-teal-600" />
                    </div>
                  </div>

                  {/* Visual ratio bar */}
                  <div className="mt-4">
                    <div className="flex justify-between text-xs font-bold mb-1.5">
                      <span className="text-[#0d5d3a] flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#10b981]"></span>
                        Mindful Self-Care ({data?.careVsWork?.selfCareRatio ?? 50}%)
                      </span>
                      <span className="text-amber-800 flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#d97706]"></span>
                        Task Execution ({data?.careVsWork?.workRatio ?? 50}%)
                      </span>
                    </div>

                    <div className="w-full h-4 bg-gray-100 rounded-full overflow-hidden flex p-0.5 border border-[#0d5d3a]/10">
                      <div
                        className="h-full bg-gradient-to-r from-[#0d5d3a] to-[#10b981] rounded-l-full transition-all duration-500"
                        style={{ width: `${data?.careVsWork?.selfCareRatio ?? 50}%` }}
                      />
                      <div
                        className="h-full bg-gradient-to-r from-amber-500 to-orange-400 rounded-r-full transition-all duration-500"
                        style={{ width: `${data?.careVsWork?.workRatio ?? 50}%` }}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 mt-4 text-xs">
                      <div className="p-3 rounded-2xl bg-[#f0fbf4] border border-[#0d5d3a]/10">
                        <span className="block text-[11px] text-[#4a7c5d] font-medium">Self-Care Actions</span>
                        <span className="text-base font-extrabold text-[#0d5d3a]">
                          {data?.careVsWork?.selfCareActions ?? 0}
                        </span>
                        <span className="text-[10px] text-[#4a7c5d] block mt-0.5">habits, moods & journals</span>
                      </div>

                      <div className="p-3 rounded-2xl bg-amber-50/60 border border-amber-200/50">
                        <span className="block text-[11px] text-[#4a7c5d] font-medium">Cadence Tasks</span>
                        <span className="text-base font-extrabold text-amber-900">
                          {data?.careVsWork?.workActions ?? 0}
                        </span>
                        <span className="text-[10px] text-[#4a7c5d] block mt-0.5">completed execution items</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-[#0d5d3a]/10 text-xs text-[#4a7c5d] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#10b981] flex-shrink-0" />
                  <span>
                    Healthy balance prevents burnout. Pair each intense task sprint with restorative habits.
                  </span>
                </div>
              </motion.div>
            </div>

            {/* Conversational Reflection */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35 }}
              className="bg-white rounded-3xl border border-[#0d5d3a]/10 p-5 shadow-sm"
            >
              <div className="flex items-center justify-between mb-3">
                <div>
                  <div className="text-sm font-bold text-[#0a2617]">Zeni Conversational Reflection</div>
                  <div className="text-xs text-[#4a7c5d]">Daily dialogue exchanges and therapeutic coaching</div>
                </div>
                <div className="w-8 h-8 rounded-xl bg-[#0d5d3a]/10 flex items-center justify-center">
                  <MessageCircle className="w-4 h-4 text-[#0d5d3a]" />
                </div>
              </div>
              <div className="h-44">
                {messagesChart && <Line data={messagesChart} options={chartBaseOptions as any} />}
              </div>
            </motion.div>
          </>
        )}
      </div>
    </div>
  );
}
