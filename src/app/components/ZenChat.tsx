import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Send, RotateCcw, Sparkles, ExternalLink, Trash2, CheckCircle2,
  Flame, CheckSquare, Target, BarChart2, Plus, ArrowRight, Zap,
  Compass, RefreshCw, BookHeart, Library, Stethoscope, PanelLeftOpen,
  FileText, Activity, BookOpen, Users2, Database, Brain, Eraser,
  ClipboardList, AlertTriangle
} from 'lucide-react';
import { apiFetch } from '../api/client';
import ZenChatSidebar from './ZenChatSidebar';
import MoodCheckIn from './MoodCheckIn';

type MessageAction =
  | 'STORY_BUTTONS'
  | 'POST_STORY'
  | 'THERAPY_BUTTON'
  | 'CRISIS'
  | 'STORY_MOOD_SELECT'
  | 'MOTIVATE_PROMPT'
  | 'PLAN_PROMPT'
  | 'PULSE_FORM'
  | 'GOAL_FORM'
  | 'CADENCE_SUCCESS'
  | 'SHORTCUTS_LIST'
  | null;

type Message = {
  role: 'user' | 'assistant';
  content: string;
  id: string;
  action?: MessageAction;
  timestamp?: string;
  createdAt?: string | Date;
  meta?: any;
};

let _id = 0;
const uid = () => `m_${Date.now()}_${_id++}`;
const timeNow = () => new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

export type SlashCmdItem = {
  cmd: string;
  label: string;
  icon: React.ReactNode;
  hasArg?: boolean;
  hint?: string;
};

/* ── Comprehensive Slash Command Definitions ────────────────────────────── */
const SLASH_COMMANDS: SlashCmdItem[] = [
  { cmd: '/motivate', label: 'Evidence-based motivation from your past wins', icon: <Flame className="w-4 h-4 text-amber-500" />, hasArg: true, hint: '/motivate playing basketball' },
  { cmd: '/plan', label: 'Action plan with 2-min starters & milestones', icon: <FileText className="w-4 h-4 text-emerald-600" />, hasArg: true, hint: '/plan organize weekly tasks' },
  { cmd: '/cadence', label: 'Dump tasks directly into Cadence inbox', icon: <Zap className="w-4 h-4 text-emerald-600" />, hasArg: true, hint: '/cadence workout, read book' },
  { cmd: '/pulse', label: 'Add habit to Pulse tracker', icon: <Activity className="w-4 h-4 text-rose-500" />, hasArg: true, hint: '/pulse 15 min reading' },
  { cmd: '/goal', label: 'Create a new wellness goal', icon: <Target className="w-4 h-4 text-emerald-600" />, hasArg: true, hint: '/goal 10 min daily meditation' },
  { cmd: '/story', label: 'Relatable overcoming story for your state', icon: <BookOpen className="w-4 h-4 text-teal-600" />, hasArg: true, hint: '/story depressed (or stressed...)' },
  { cmd: '/shortcuts', label: 'View all slash commands & shortcuts', icon: <Zap className="w-4 h-4 text-amber-500" /> },
  { cmd: '/explore', label: 'Browse curated wellness themes & topics', icon: <Compass className="w-4 h-4 text-emerald-600" /> },
  { cmd: '/progress', label: 'View wellness & momentum analytics', icon: <BarChart2 className="w-4 h-4 text-emerald-600" /> },
  { cmd: '/therapy', label: 'Go to Therapy Hub & therapists', icon: <Stethoscope className="w-4 h-4 text-teal-600" /> },
  { cmd: '/resources', label: 'Explore self-care & crisis resources', icon: <Library className="w-4 h-4 text-emerald-600" /> },
  { cmd: '/journal', label: 'Open Mood Journal', icon: <BookHeart className="w-4 h-4 text-rose-500" /> },
  { cmd: '/circles', label: 'Join Peer Support Circles', icon: <Users2 className="w-4 h-4 text-emerald-600" /> },
  { cmd: '/remember', label: 'Save a detail to memory', icon: <Database className="w-4 h-4 text-blue-500" />, hasArg: true, hint: '/remember my hobby is painting' },
  { cmd: '/memory', label: 'View all saved memories with dates', icon: <Brain className="w-4 h-4 text-indigo-500" /> },
  { cmd: '/forget', label: 'Remove a single saved memory', icon: <Trash2 className="w-4 h-4 text-red-500" />, hasArg: true, hint: '/forget painting' },
  { cmd: '/clear-memory', label: 'Wipe all saved memories from DB', icon: <Eraser className="w-4 h-4 text-orange-500" /> },
  { cmd: '/list', label: "Today's chat transcript", icon: <ClipboardList className="w-4 h-4 text-emerald-600" /> },
  { cmd: '/help', label: 'Emergency helpline contacts', icon: <AlertTriangle className="w-4 h-4 text-red-500" /> },
];

const ACTION_RE = /\[ACTION:(STORY_BUTTONS|POST_STORY|THERAPY_BUTTON|CRISIS)\]/g;

function stripActionTags(text: string): string {
  return text.replace(ACTION_RE, '').replace(/^\s+|\s+$/g, '').replace(/\n{3,}/g, '\n\n');
}

function detectAction(raw: string): MessageAction {
  const reset = new RegExp(ACTION_RE.source, 'g');
  const m = reset.exec(raw);
  return m ? (m[1] as MessageAction) : null;
}

function parseReply(raw: string): { text: string; action: MessageAction } {
  const action = detectAction(raw);
  const text = stripActionTags(raw);
  return { text, action };
}

const CRISIS_NUMBERS = [
  { name: 'iCall', number: '9152987821', tag: 'Mon–Sat, 8am–9pm' },
  { name: 'Vandrevala Foundation', number: '1860 2662 345', tag: '24/7 · Free' },
  { name: 'AASRA', number: '9820466627', tag: '24/7 · Confidential' },
  { name: 'Snehi', number: '044-24640050', tag: 'Mon–Sat, 8am–9pm' },
  { name: 'NIMHANS Helpline', number: '080-46110007', tag: 'Mon–Sat, 8am–8pm' },
];

/* ── Crisis card (Pure Light Mode) ─────────────────────────── */
function CrisisCard({ onGoToTherapy }: { onGoToTherapy?: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
      className="mt-3 rounded-2xl overflow-hidden shadow-lg border border-rose-200"
    >
      <div className="bg-gradient-to-r from-rose-500 to-rose-600 px-4 py-3 flex items-center gap-2.5">
        <span className="text-xl">🆘</span>
        <div>
          <p className="text-white font-bold text-sm leading-tight">You are not alone.</p>
          <p className="text-rose-100 text-xs">Real support is just one call away.</p>
        </div>
      </div>

      <div className="bg-rose-50/80 px-4 py-3 flex flex-col gap-2">
        <p className="text-[10px] text-rose-700 font-bold uppercase tracking-wider mb-0.5">
          India Crisis Helplines — Available Now
        </p>

        {CRISIS_NUMBERS.map(({ name, number, tag }) => (
          <a
            key={name}
            href={`tel:${number.replace(/[^0-9]/g, '')}`}
            className="flex items-center justify-between bg-white border border-rose-200 rounded-xl px-3 py-2.5 hover:bg-rose-100/70 transition-colors group"
          >
            <div className="flex flex-col min-w-0">
              <span className="text-sm font-bold text-rose-800 leading-tight truncate">{name}</span>
              {tag && <span className="text-[10px] text-rose-500 font-medium">{tag}</span>}
            </div>
            <span className="flex items-center gap-1 text-xs font-bold text-rose-600 group-hover:underline whitespace-nowrap ml-2">
              {number} <ExternalLink size={10} />
            </span>
          </a>
        ))}

        {onGoToTherapy && (
          <button
            onClick={onGoToTherapy}
            className="mt-1 w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-[#0d5d3a] to-[#1a8a5a] text-white text-sm font-bold hover:from-[#0a4a2e] hover:to-[#0d5d3a] transition-all shadow-md shadow-[#0d5d3a]/20"
          >
            Talk to a Therapist Now
          </button>
        )}

        <p className="text-[10px] text-rose-500/80 text-center mt-0.5">
          Tap any number to call directly from your device
        </p>
      </div>
    </motion.div>
  );
}

/* ── In-Chat Pulse Habit Form ──────────────────────────────── */
function InChatPulseForm({ onCreated, onCancel, onNavigateToTab }: {
  onCreated: (title: string) => void;
  onCancel: () => void;
  onNavigateToTab?: (tab: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Mind');
  const [preferredTime, setPreferredTime] = useState('Morning');
  const [targetValue, setTargetValue] = useState('1');
  const [minimumValue, setMinimumValue] = useState('1');
  const [unit, setUnit] = useState('times');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/pulse/habits', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          category,
          preferredTime,
          targetValue: Number(targetValue) || 1,
          minimumValue: Number(minimumValue) || 1,
          unit: unit.trim() || 'times',
        }),
      });
      onCreated(title.trim());
    } catch (err: any) {
      setError(err.message || 'Failed to save habit');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full max-w-sm sm:max-w-md bg-white border border-[#0d5d3a]/15 rounded-2xl p-4 shadow-md text-[#0a2617] mt-2">
      <div className="flex items-center justify-between pb-2 mb-3 border-b border-[#0d5d3a]/10">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#0d5d3a]" />
          <span className="font-bold text-xs sm:text-sm text-[#0d5d3a]">Add Habit to Pulse</span>
        </div>
        <button type="button" onClick={onCancel} className="text-[#4a7c5d] hover:text-red-500 text-xs font-bold">
          Cancel
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <div>
          <label className="block font-semibold text-[#4a7c5d] mb-1">Habit Title</label>
          <input
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="e.g. 10 Min Meditation, Morning Walk..."
            className="w-full px-3 py-2 bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl outline-none focus:border-[#0d5d3a] text-xs"
            autoFocus
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block font-semibold text-[#4a7c5d] mb-1">Category</label>
            <select
              value={category}
              onChange={e => setCategory(e.target.value)}
              className="w-full px-2.5 py-2 bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl outline-none text-xs"
            >
              {['Mind', 'Health', 'Fitness', 'Learning', 'Career', 'Personal'].map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[#4a7c5d] mb-1">Time of Day</label>
            <select
              value={preferredTime}
              onChange={e => setPreferredTime(e.target.value)}
              className="w-full px-2.5 py-2 bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl outline-none text-xs"
            >
              {['Morning', 'Afternoon', 'Evening', 'Anytime'].map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block font-semibold text-[#4a7c5d] mb-1">Full Target</label>
            <input
              type="number"
              min="1"
              value={targetValue}
              onChange={e => setTargetValue(e.target.value)}
              className="w-full px-2.5 py-2 bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl outline-none text-xs"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#4a7c5d] mb-1">Showed-up Min</label>
            <input
              type="number"
              min="1"
              value={minimumValue}
              onChange={e => setMinimumValue(e.target.value)}
              className="w-full px-2.5 py-2 bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl outline-none text-xs"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#4a7c5d] mb-1">Unit</label>
            <input
              type="text"
              value={unit}
              onChange={e => setUnit(e.target.value)}
              placeholder="times, min, pages"
              className="w-full px-2.5 py-2 bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl outline-none text-xs"
            />
          </div>
        </div>

        {error && <p className="text-red-600 text-[11px] font-semibold">{error}</p>}

        <button
          type="submit"
          disabled={saving || !title.trim()}
          className="w-full py-2.5 px-4 bg-gradient-to-r from-[#0d5d3a] to-[#1a8a5a] text-white font-bold rounded-xl shadow-md hover:from-[#0a4a2e] transition disabled:opacity-50 text-xs"
        >
          {saving ? 'Saving...' : '✓ Save to Pulse Habits'}
        </button>
      </form>
    </div>
  );
}

/* ── In-Chat Wellness Goal Form ────────────────────────────── */
const GOAL_CATEGORIES_MAP: { label: string; value: string }[] = [
  { label: 'Mindfulness',      value: 'mindfulness' },
  { label: 'Exercise & Fitness', value: 'exercise' },
  { label: 'Sleep & Rest',     value: 'sleep' },
  { label: 'Journaling',       value: 'journaling' },
  { label: 'Nutrition',        value: 'nutrition' },
  { label: 'Social Connection', value: 'social' },
  { label: 'Deep Breathing',   value: 'breathing' },
  { label: 'Gratitude',        value: 'gratitude' },
  { label: 'Learning & Focus', value: 'learning' },
  { label: 'Other',            value: 'other' },
];

function InChatGoalForm({ onCreated, onCancel, onNavigateToTab }: {
  onCreated: (title: string) => void;
  onCancel: () => void;
  onNavigateToTab?: (tab: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('mindfulness');
  const [frequency, setFrequency] = useState<'daily' | 'weekly'>('daily');
  const [targetDays, setTargetDays] = useState('14');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/goals', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          category: category.toLowerCase(),
          frequency: frequency === 'weekly' ? 'weekly' : 'daily',
          targetDays: Number(targetDays) || 14,
          color: '#0d5d3a',
        }),
      });
      onCreated(title.trim());
    } catch (err: any) {
      setError(err?.message || 'Failed to save goal');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full max-w-sm sm:max-w-md bg-white border border-[#0d5d3a]/15 rounded-2xl p-4 shadow-md text-[#0a2617] mt-2">
      <div className="flex items-center justify-between pb-2 mb-3 border-b border-[#0d5d3a]/10">
        <div className="flex items-center gap-2">
          <Target className="w-4 h-4 text-[#0d5d3a]" />
          <span className="font-bold text-xs sm:text-sm text-[#0d5d3a]">Create Wellness Goal</span>
        </div>
        <button type="button" onClick={onCancel} className="text-[#4a7c5d] hover:text-red-500 text-xs font-bold">
          Cancel
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <div>
          <label className="block font-semibold text-[#4a7c5d] mb-1">Goal Title</label>
          <input
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="e.g. Meditate for 10 mins daily, Drink 2L water..."
            className="w-full px-3 py-2 bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl outline-none focus:border-[#0d5d3a] text-xs"
            autoFocus
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block font-semibold text-[#4a7c5d] mb-1">Category</label>
            <select
              value={category}
              onChange={e => setCategory(e.target.value)}
              className="w-full px-2.5 py-2 bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl outline-none text-xs text-[#0a2617]"
            >
              {GOAL_CATEGORIES_MAP.map(c => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[#4a7c5d] mb-1">Target Duration</label>
            <select
              value={targetDays}
              onChange={e => setTargetDays(e.target.value)}
              className="w-full px-2.5 py-2 bg-[#f7fbf8] border border-[#0d5d3a]/15 rounded-xl outline-none text-xs text-[#0a2617]"
            >
              <option value="7">7 Days Sprint</option>
              <option value="14">14 Days Habit</option>
              <option value="21">21 Days Lock-in</option>
              <option value="30">30 Days Transformation</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block font-semibold text-[#4a7c5d] mb-1">Frequency</label>
          <div className="flex gap-2">
            {[
              { id: 'daily' as const, label: 'Daily' },
              { id: 'weekly' as const, label: 'Weekly' },
            ].map(f => (
              <button
                type="button"
                key={f.id}
                onClick={() => setFrequency(f.id)}
                className={`flex-1 py-1.5 rounded-lg font-bold border transition ${
                  frequency === f.id
                    ? 'bg-[#0d5d3a] text-white border-[#0d5d3a]'
                    : 'bg-[#f7fbf8] text-[#4a7c5d] border-[#0d5d3a]/15 hover:bg-[#f0fbf4]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="text-red-600 text-[11px] font-semibold">{error}</p>}

        <button
          type="submit"
          disabled={saving || !title.trim()}
          className="w-full py-2.5 px-4 bg-gradient-to-r from-[#0d5d3a] to-[#1a8a5a] text-white font-bold rounded-xl shadow-md hover:from-[#0a4a2e] transition disabled:opacity-50 text-xs"
        >
          {saving ? 'Saving...' : '✓ Create Goal'}
        </button>
      </form>
    </div>
  );
}

/* ── Message bubble (Pure Light Mode) ──────────────────────── */
function MessageBubble({
  msg,
  onStoryYes,
  onStoryNo,
  onFeelingGood,
  onConnectReal,
  onGoToTherapy,
  onStoryMoodSelect,
  onMotivateSelect,
  onPlanSelect,
  onNavigateToTab,
  onCustomSend,
}: {
  msg: Message;
  onStoryYes: () => void;
  onStoryNo: () => void;
  onFeelingGood: () => void;
  onConnectReal: () => void;
  onGoToTherapy: () => void;
  onStoryMoodSelect?: (state: string) => void;
  onMotivateSelect?: (topic: string) => void;
  onPlanSelect?: (task: string) => void;
  onNavigateToTab?: (tab: string) => void;
  onCustomSend?: (text: string) => void;
}) {
  const isBot = msg.role === 'assistant';
  const [formDismissed, setFormDismissed] = useState(false);
  const [createdNotice, setCreatedNotice] = useState<string | null>(null);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={`flex gap-3 sm:gap-4 ${isBot ? 'flex-row' : 'flex-row-reverse'}`}
    >
      <div className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold mt-0.5 ${isBot ? 'bg-gradient-to-br from-[#0d5d3a] to-[#10b981] text-white' : 'bg-[#0d5d3a] text-white'}`}>
        {isBot ? 'Zi' : 'U'}
      </div>
      <div className={`max-w-[85%] sm:max-w-[78%] flex flex-col gap-1 ${isBot ? 'items-start' : 'items-end'}`}>
        <div className={`text-[11px] font-semibold flex items-center gap-1.5 ${isBot ? 'text-[#0d5d3a]' : 'text-[#4a7c5d]'}`}>
          <span>{isBot ? 'Zeni' : 'You'}</span>
          {msg.timestamp && (
            <span className="text-[9px] font-normal text-[#4a7c5d]/60">· {msg.timestamp}</span>
          )}
        </div>
        <div className="text-sm leading-relaxed whitespace-pre-wrap text-[#0a2617]">{stripActionTags(msg.content)}</div>

        {/* ── Story Yes/No buttons ── */}
        {isBot && msg.action === 'STORY_BUTTONS' && (
          <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="flex gap-2 mt-1">
            <button
              onClick={onStoryYes}
              className="px-4 sm:px-5 py-2 bg-[#0d5d3a] text-white text-xs sm:text-sm font-bold rounded-xl hover:bg-[#0a4a2e] transition shadow-md"
            >
              Yes, please
            </button>
            <button
              onClick={onStoryNo}
              className="px-4 sm:px-5 py-2 bg-white text-[#0d5d3a] text-xs sm:text-sm font-bold rounded-xl border border-[#0d5d3a]/20 hover:bg-[#f0fbf4] transition"
            >
              Not right now
            </button>
          </motion.div>
        )}

        {/* ── Story Mood select ── */}
        {isBot && msg.action === 'STORY_MOOD_SELECT' && (
          <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap gap-2 mt-2">
            {[
              { label: 'Depressed', val: 'depressed', emoji: '😔' },
              { label: 'Stressed & Overwhelmed', val: 'stressed and overwhelmed', emoji: '😫' },
              { label: 'Exam / Academic Pressure', val: 'exam and academic pressure', emoji: '📚' },
              { label: 'Lonely / Isolated', val: 'lonely and isolated', emoji: '🌱' },
              { label: 'Burnout & Exhaustion', val: 'burnout and exhaustion', emoji: '🔋' },
              { label: 'Heartbroken / Breakup', val: 'heartbroken from breakup', emoji: '💔' },
            ].map(item => (
              <button
                key={item.val}
                onClick={() => onStoryMoodSelect?.(item.val)}
                className="px-3 py-1.5 bg-[#f0fbf4] hover:bg-[#0d5d3a] text-[#0d5d3a] hover:text-white text-xs font-semibold rounded-xl border border-[#0d5d3a]/20 transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <span>{item.emoji}</span>
                <span>{item.label}</span>
              </button>
            ))}
          </motion.div>
        )}

        {/* ── Motivate Prompt Chips ── */}
        {isBot && msg.action === 'MOTIVATE_PROMPT' && (
          <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap gap-2 mt-2">
            {[
              { label: 'Playing basketball / Sports', val: 'playing basketball' },
              { label: 'Morning Workout & Fitness', val: 'morning workout and fitness' },
              { label: 'Studying for Exams', val: 'studying for exams' },
              { label: 'Finishing My Work Project', val: 'finishing my work project' },
              { label: 'Cleaning & Resetting Room', val: 'cleaning and resetting room' },
            ].map(item => (
              <button
                key={item.val}
                onClick={() => onMotivateSelect?.(item.val)}
                className="px-3 py-1.5 bg-gradient-to-r from-amber-50 to-orange-50 hover:from-amber-600 hover:to-orange-600 text-amber-900 hover:text-white text-xs font-bold rounded-xl border border-amber-200 transition-all shadow-sm cursor-pointer flex items-center gap-1.5"
              >
                <Flame className="w-3.5 h-3.5 text-amber-600" />
                <span>{item.label}</span>
              </button>
            ))}
          </motion.div>
        )}

        {/* ── Plan Prompt Chips ── */}
        {isBot && msg.action === 'PLAN_PROMPT' && (
          <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap gap-2 mt-2">
            {[
              { label: 'Prepare for Upcoming Exams', val: 'prepare for upcoming exams' },
              { label: 'High-Energy Morning Routine', val: 'high-energy morning routine' },
              { label: 'Deep Work Focus Block', val: 'deep work 90 minute sprint' },
              { label: 'Organize My Weekly Priorities', val: 'organize my weekly priorities' },
            ].map(item => (
              <button
                key={item.val}
                onClick={() => onPlanSelect?.(item.val)}
                className="px-3 py-1.5 bg-gradient-to-r from-emerald-50 to-teal-50 hover:from-emerald-600 hover:to-teal-600 text-emerald-900 hover:text-white text-xs font-bold rounded-xl border border-emerald-200 transition-all shadow-sm cursor-pointer flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-emerald-600" />
                <span>{item.label}</span>
              </button>
            ))}
          </motion.div>
        )}

        {/* ── In-Chat Pulse Form ── */}
        {isBot && msg.action === 'PULSE_FORM' && !formDismissed && (
          createdNotice ? (
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="mt-2 p-3.5 rounded-2xl bg-[#f0fbf4] border border-[#0d5d3a]/20 text-[#0d5d3a] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4 text-[#10b981]" />
                <span>Habit "{createdNotice}" saved to Pulse tracker!</span>
              </div>
              {onNavigateToTab && (
                <button
                  onClick={() => onNavigateToTab('pulse')}
                  className="px-3 py-1 bg-[#0d5d3a] text-white text-xs font-bold rounded-lg hover:bg-[#0a4a2e] transition"
                >
                  View in Pulse →
                </button>
              )}
            </motion.div>
          ) : (
            <InChatPulseForm
              onCreated={name => setCreatedNotice(name)}
              onCancel={() => setFormDismissed(true)}
              onNavigateToTab={onNavigateToTab}
            />
          )
        )}

        {/* ── In-Chat Goal Form ── */}
        {isBot && msg.action === 'GOAL_FORM' && !formDismissed && (
          createdNotice ? (
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="mt-2 p-3.5 rounded-2xl bg-[#f0fbf4] border border-[#0d5d3a]/20 text-[#0d5d3a] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4 text-[#10b981]" />
                <span>Wellness Goal "{createdNotice}" created!</span>
              </div>
              {onNavigateToTab && (
                <button
                  onClick={() => onNavigateToTab('goals')}
                  className="px-3 py-1 bg-[#0d5d3a] text-white text-xs font-bold rounded-lg hover:bg-[#0a4a2e] transition"
                >
                  View in Goals →
                </button>
              )}
            </motion.div>
          ) : (
            <InChatGoalForm
              onCreated={name => setCreatedNotice(name)}
              onCancel={() => setFormDismissed(true)}
              onNavigateToTab={onNavigateToTab}
            />
          )
        )}

        {/* ── Cadence Success / Action Buttons ── */}
        {isBot && msg.action === 'CADENCE_SUCCESS' && (
          <div className="mt-2 flex items-center gap-2">
            {onNavigateToTab && (
              <button
                onClick={() => onNavigateToTab('cadence')}
                className="px-4 py-2 bg-[#0d5d3a] text-white text-xs font-bold rounded-xl shadow-md hover:bg-[#0a4a2e] transition flex items-center gap-1.5"
              >
                <CheckSquare className="w-3.5 h-3.5" /> Open Cadence Tasks →
              </button>
            )}
          </div>
        )}

        {/* ── Post Story choices ── */}
        {isBot && msg.action === 'POST_STORY' && (
          <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="flex gap-2 mt-1 flex-wrap">
            <button
              onClick={onFeelingGood}
              className="px-5 py-2 bg-[#0d5d3a] text-white text-sm font-bold rounded-xl hover:bg-[#0a4a2e] transition shadow-md"
            >
              Feeling good
            </button>
            <button
              onClick={onConnectReal}
              className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold rounded-xl transition shadow-md"
            >
              Connect to a real person
            </button>
          </motion.div>
        )}

        {/* ── Shortcuts Cheat Sheet ── */}
        {isBot && msg.action === 'SHORTCUTS_LIST' && (
          <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
            {SLASH_COMMANDS.map(sc => (
              <button
                key={sc.cmd}
                onClick={() => onCustomSend?.(sc.cmd)}
                className="flex items-center gap-2.5 p-2.5 bg-[#f0fbf4] hover:bg-[#0d5d3a] hover:text-white rounded-xl border border-[#0d5d3a]/15 transition group text-left cursor-pointer"
              >
                <span className="text-base">{sc.icon}</span>
                <div className="flex flex-col min-w-0">
                  <span className="text-xs font-bold text-[#0d5d3a] group-hover:text-white">{sc.cmd}</span>
                  <span className="text-[10px] text-[#4a7c5d] group-hover:text-white/80 truncate">{sc.label}</span>
                </div>
              </button>
            ))}
          </motion.div>
        )}

        {/* ── Therapy Button ── */}
        {isBot && msg.action === 'THERAPY_BUTTON' && (
          <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="mt-1">
            <button
              onClick={onGoToTherapy}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-[#0d5d3a] to-[#1a8a5a] text-white text-sm font-bold rounded-xl shadow-md hover:shadow-lg hover:from-[#0a4a2e] transition"
            >
              <Stethoscope className="w-4 h-4" /> Go to Therapy Hub
            </button>
          </motion.div>
        )}

        {/* ── Crisis card ── */}
        {isBot && msg.action === 'CRISIS' && <CrisisCard onGoToTherapy={onGoToTherapy} />}
      </div>
    </motion.div>
  );
}

/* ── Explore Topics Types & Sanctuary Bento Component ──────── */
export interface ExploreTopic {
  id: string;
  category: string;
  tag: string;
  title: string;
  teaser: string;
  accent: string;
  starterPrompt: string;
}

function ExploreTopicsGrid({
  topics,
  loading,
  onSelectTopic,
  onRefresh,
  onClose,
}: {
  topics: ExploreTopic[];
  loading: boolean;
  onSelectTopic: (topic: ExploreTopic) => void;
  onRefresh: () => void;
  onClose: () => void;
}) {
  return (
    <div className="flex-1 flex flex-col h-full bg-gradient-to-b from-[#f7fbf8] via-[#ffffff] to-[#f2f8f4] overflow-y-auto select-none">
      {/* Luxurious Hero Header */}
      <div className="sticky top-0 z-20 px-6 sm:px-10 py-5 bg-white/90 backdrop-blur-md border-b border-[#0d5d3a]/12 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#0d5d3a] via-[#10b981] to-[#34d399] flex items-center justify-center text-white shadow-lg shadow-[#0d5d3a]/25 flex-shrink-0">
            <Compass className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg sm:text-2xl font-black text-[#0a2617] tracking-tight" style={{ fontFamily: 'Syne, sans-serif' }}>
                Explore Topics
              </h2>
              <span className="px-3 py-0.5 rounded-full text-[11px] font-extrabold bg-[#0d5d3a]/10 text-[#0d5d3a] border border-[#0d5d3a]/15">
                AI Sanctuary
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#4a7c5d] font-medium mt-0.5">
              Select any curated theme to dive into a guided, supportive dialogue with Zeni.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 self-end sm:self-auto">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#0d5d3a]/20 text-[#0d5d3a] hover:bg-[#eaf6ef] hover:border-[#0d5d3a]/40 transition text-xs font-bold shadow-xs active:scale-95 disabled:opacity-50 cursor-pointer"
            title="Generate fresh, non-repeating topics"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-emerald-600' : ''}`} />
            <span>{loading ? 'Refreshing...' : 'Fresh Topics'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0d5d3a] hover:bg-[#0a4a2e] text-white transition text-xs font-bold shadow-md shadow-[#0d5d3a]/20 active:scale-95 cursor-pointer"
          >
            <span>Back to Chat</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Grid Content */}
      <div className="flex-1 p-6 sm:p-10 max-w-7xl mx-auto w-full">
        {loading && topics.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-28 text-center">
            <div className="w-12 h-12 border-3 border-[#0d5d3a]/20 border-t-[#0d5d3a] rounded-full animate-spin mb-4" />
            <p className="text-sm font-bold text-[#0d5d3a]">Unveiling fresh mindfulness themes...</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5 pb-10">
            {topics.map((item, idx) => {
              const accentColor = item.accent || '#0d5d3a';
              // Check title length to dynamically adjust card typography and presence
              const isLongTitle = (item.title || '').length > 45;

              return (
                <motion.div
                  key={item.id || item.title || idx}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, delay: Math.min(idx * 0.025, 0.3) }}
                  whileHover={{ y: -4, transition: { duration: 0.2 } }}
                  onClick={() => onSelectTopic(item)}
                  className="group relative rounded-3xl p-5 sm:p-6 flex flex-col justify-between cursor-pointer border border-[#0d5d3a]/12 bg-white/95 hover:border-[#0d5d3a]/40 hover:shadow-xl hover:shadow-[#0d5d3a]/10 transition-all duration-200 min-h-[170px] sm:min-h-[185px] overflow-hidden"
                >
                  {/* Subtle Top Gradient Accent line */}
                  <div
                    className="absolute top-0 left-0 right-0 h-1.5 opacity-80 group-hover:opacity-100 transition-opacity"
                    style={{ backgroundColor: accentColor }}
                  />

                  {/* Top Badge: Category & Subtle Tag */}
                  <div className="flex items-center justify-between gap-2 pt-1 mb-3">
                    <span
                      className="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider"
                      style={{
                        backgroundColor: `${accentColor}15`,
                        color: accentColor,
                      }}
                    >
                      {item.category}
                    </span>
                    <span className="text-[10px] font-semibold text-[#4a7c5d]/60 flex items-center gap-1 group-hover:text-[#0d5d3a] transition-colors">
                      <Sparkles className="w-2.5 h-2.5 text-amber-500" />
                      {item.tag}
                    </span>
                  </div>

                  {/* Center Title: Clean, Proportional Typography */}
                  <div className="flex-1 flex items-center my-2">
                    <h3
                      className={`font-bold text-[#0a2617] group-hover:text-[#0d5d3a] transition-colors leading-snug tracking-tight ${
                        isLongTitle ? 'text-sm sm:text-base' : 'text-base sm:text-lg'
                      }`}
                    >
                      {item.title}
                    </h3>
                  </div>

                  {/* Bottom Action Hint */}
                  <div className="pt-3 border-t border-[#0d5d3a]/8 flex items-center justify-between mt-2">
                    <span className="text-[11px] font-semibold text-[#4a7c5d]/70 group-hover:text-[#0d5d3a] transition-colors">
                      Tap to begin
                    </span>
                    <div className="w-7 h-7 rounded-xl bg-[#f0fbf4] group-hover:bg-[#0d5d3a] text-[#0d5d3a] group-hover:text-white flex items-center justify-center transition-all shadow-2xs group-hover:shadow-sm">
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Main Component ────────────────────────────────────────── */
const GREETING = "Hey, I'm Zeni. I'm here for you — no judgment, just support. How are you feeling today?";

export default function ZenChat({
  onNavigateToTherapy,
  onNavigateToTab,
  me,
  onUpgradeClick,
}: {
  onNavigateToTherapy?: () => void;
  onNavigateToTab?: (tab: string) => void;
  me?: any;
  onUpgradeClick?: () => void;
}) {
  // Session persistence
  const [sessionId, setSessionId]     = useState<string | null>(() => {
    try { return localStorage.getItem('zm_active_session_id') || null; } catch { return null; }
  });
  const [messages, setMessages]       = useState<Message[]>(() => [
    { role: 'assistant', id: uid(), content: GREETING, createdAt: new Date() }
  ]);
  const [input, setInput]             = useState('');
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState<string | null>(null);

  const [localCredits, setLocalCredits] = useState(me?.aiCreditsRemaining ?? 0);
  useEffect(() => { setLocalCredits(me?.aiCreditsRemaining ?? 0); }, [me?.aiCreditsRemaining]);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarRefresh, setSidebarRefresh] = useState(0);

  // Mood check-in
  const [showMood, setShowMood]       = useState(false);
  const moodShownRef                  = useRef(false);

  // Slash command autocomplete
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const [slashFilter, setSlashFilter]     = useState('');
  const [selectedSlashIndex, setSelectedSlashIndex] = useState(0);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const activeLoadingSessionRef = useRef<string | null>(null);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const checkMoodAndPrompt = useCallback(async () => {
    if (moodShownRef.current) return;
    try {
      const { checkedIn } = await apiFetch<{ checkedIn: boolean }>('/zen-progress/mood/today');
      if (!checkedIn) { setShowMood(true); moodShownRef.current = true; }
    } catch { /* silent */ }
  }, []);

  // Explore Topics state
  const [showExploreTopics, setShowExploreTopics] = useState(false);
  const [exploreTopics, setExploreTopics] = useState<ExploreTopic[]>([]);
  const [topicsLoading, setTopicsLoading] = useState(false);
  const [topicsRound, setTopicsRound] = useState(1);
  const seenTopicTitlesRef = useRef<Set<string>>(new Set());

  // Proactive dynamic greeting fetcher
  const fetchProactiveGreeting = useCallback(async () => {
    try {
      const data = await apiFetch<{ greeting: string; source: string }>('/zen-chat/proactive-greeting');
      if (data?.greeting) {
        return data.greeting;
      }
    } catch (e) {
      console.warn('[ZenChat] Failed to fetch proactive greeting:', e);
    }
    return GREETING;
  }, []);

  // Fetch fresh non-repeating explore topics
  const fetchExploreTopics = useCallback(async (isRefresh = false) => {
    setTopicsLoading(true);
    try {
      const nextRound = isRefresh ? topicsRound + 1 : topicsRound;
      setTopicsRound(nextRound);
      const excludeParam = Array.from(seenTopicTitlesRef.current).slice(-25).join(',');
      const res = await apiFetch<{ topics: ExploreTopic[]; count: number }>(
        `/zen-chat/explore-topics?round=${nextRound}&exclude=${encodeURIComponent(excludeParam)}`
      );
      if (res?.topics && res.topics.length > 0) {
        // Record seen titles to prevent duplicates on subsequent clicks/refreshes
        res.topics.forEach(t => {
          if (t.title) seenTopicTitlesRef.current.add(t.title.toLowerCase());
        });
        setExploreTopics(res.topics);
      }
    } catch (err) {
      console.error('[ZenChat] fetchExploreTopics error:', err);
    } finally {
      setTopicsLoading(false);
    }
  }, [topicsRound]);

  const handleOpenExploreTopics = useCallback(() => {
    setShowExploreTopics(true);
    fetchExploreTopics(false);
  }, [fetchExploreTopics]);

  const loadSession = useCallback(async (id: string) => {
    if (!id) return;
    activeLoadingSessionRef.current = id;
    try {
      const data = await apiFetch<{ messages: any[]; sessionId: string; title: string }>(`/zen-sessions/${id}/messages`);
      if (activeLoadingSessionRef.current !== id) return;
      const rawMessages = data.messages || [];
      if (rawMessages.length > 0) {
        const restored: Message[] = rawMessages.map((m: any) => ({
          id: m._id || uid(),
          role: m.role as 'user' | 'assistant',
          content: m.content,
          action: m.action || null,
          createdAt: m.createdAt,
          timestamp: m.createdAt
            ? new Date(m.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
            : timeNow(),
        }));
        setMessages(restored);
      } else {
        const opening = await fetchProactiveGreeting();
        setMessages([{ role: 'assistant', id: uid(), content: opening, createdAt: new Date() }]);
      }
      setSessionId(id);
      try { localStorage.setItem('zm_active_session_id', id); } catch {}
      setInput('');
      setError(null);
    } catch (err) {
      console.error('[ZenChat] loadSession error:', err);
    }
  }, [fetchProactiveGreeting]);

  // If starting clean without a saved session, fetch the personalized proactive greeting
  useEffect(() => {
    const saved = localStorage.getItem('zm_active_session_id');
    if (!saved) {
      fetchProactiveGreeting().then(opening => {
        setMessages([{ role: 'assistant', id: uid(), content: opening, createdAt: new Date() }]);
      });
    }
  }, [fetchProactiveGreeting]);

  // Restore saved session from localStorage on mount if one exists
  useEffect(() => {
    try {
      const saved = localStorage.getItem('zm_active_session_id');
      if (saved) {
        loadSession(saved);
      }
    } catch {}
  }, [loadSession]);

  const persistSessionMessages = useCallback(async (msgsToSave: Message[]) => {
    try {
      let targetId = sessionId;
      if (!targetId) {
        const firstUser = msgsToSave.find(m => m.role === 'user');
        const title = firstUser?.content?.slice(0, 70).replace(/\n/g, ' ') || 'New Conversation';
        const res = await apiFetch<{ ok: boolean; session: any }>('/zen-sessions', {
          method: 'POST',
          body: JSON.stringify({ title, category: 'other' }),
        });
        if (res.session?._id) {
          targetId = res.session._id;
          setSessionId(targetId);
          try { localStorage.setItem('zm_active_session_id', targetId); } catch {}
          setSidebarRefresh(r => r + 1);
        }
      }
      if (targetId) {
        await apiFetch(`/zen-sessions/${targetId}/messages`, {
          method: 'POST',
          body: JSON.stringify({
            messages: msgsToSave.map(m => ({
              role: m.role,
              content: m.content,
              action: m.action || null,
              createdAt: m.createdAt || new Date(),
            }))
          }),
        });
        setSidebarRefresh(r => r + 1);
      }
    } catch (e) {
      console.error('[ZenChat] Failed to persist messages to DB:', e);
    }
  }, [sessionId]);

  /* ── Slash command handler ─────────────────────────────── */
  const handleSlashCommand = useCallback(async (text: string): Promise<boolean> => {
    const trimmed = text.trim();
    if (!trimmed.startsWith('/')) return false;

    const parts = trimmed.split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const arg = parts.slice(1).join(' ').trim();

    const pushAndPersist = (uMsg: Message, bMsg: Message) => {
      setMessages(prev => [...prev, uMsg, bMsg]);
      persistSessionMessages([uMsg, bMsg]);
    };

    // /motivate — If user provided argument, route to AI orchestrator with MOTIVATE directive!
    if (cmd === '/motivate') {
      if (arg) {
        return false; // let handleSend route to backend /zen-chat
      }
      const uMsg: Message = { role: 'user', content: '/motivate', id: uid(), timestamp: timeNow(), createdAt: new Date() };
      const bMsg: Message = {
        role: 'assistant',
        content: 'What task or goal do you need motivation for? Select one below or type `/motivate [your goal]` (e.g. `/motivate playing basketball`):',
        id: uid(),
        action: 'MOTIVATE_PROMPT',
        timestamp: timeNow(),
        createdAt: new Date(),
      };
      pushAndPersist(uMsg, bMsg);
      setInput('');
      return true;
    }

    // /plan — If user provided argument, route to AI orchestrator with PLAN_TASK directive!
    if (cmd === '/plan') {
      if (arg) {
        return false; // let handleSend route to backend /zen-chat
      }
      const uMsg: Message = { role: 'user', content: '/plan', id: uid(), timestamp: timeNow(), createdAt: new Date() };
      const bMsg: Message = {
        role: 'assistant',
        content: 'What task or project would you like me to break down into 2-minute starter steps? Pick a theme or type `/plan [task]`:',
        id: uid(),
        action: 'PLAN_PROMPT',
        timestamp: timeNow(),
        createdAt: new Date(),
      };
      pushAndPersist(uMsg, bMsg);
      setInput('');
      return true;
    }

    // /cadence — Dump tasks directly to Cadence inbox
    if (cmd === '/cadence') {
      if (!arg) {
        const uMsg: Message = { role: 'user', content: '/cadence', id: uid(), timestamp: timeNow(), createdAt: new Date() };
        const bMsg: Message = {
          role: 'assistant',
          content: 'To quick-capture tasks into Cadence, type `/cadence [task1, task2...]` (e.g. `/cadence 30min workout, read chapter 4`), or open Cadence Tasks:',
          id: uid(),
          action: 'CADENCE_SUCCESS',
          timestamp: timeNow(),
          createdAt: new Date(),
        };
        pushAndPersist(uMsg, bMsg);
        setInput('');
        return true;
      }

      // Parse comma or newline separated tasks
      const rawTasks = arg.split(/[,;\n]+/).map(t => t.trim()).filter(Boolean);
      if (rawTasks.length === 0) return true;

      try {
        await Promise.all(
          rawTasks.map(title =>
            apiFetch('/cadence/tasks', {
              method: 'POST',
              body: JSON.stringify({
                title,
                state: 'inbox',
                priority: 2,
                energyRequired: 'medium',
                context: 'anywhere',
                projectName: 'Quick Capture',
              }),
            })
          )
        );

        const uMsg: Message = { role: 'user', content: `/cadence ${arg}`, id: uid(), timestamp: timeNow(), createdAt: new Date() };
        const bMsg: Message = {
          role: 'assistant',
          content: `⚡ Added ${rawTasks.length} task${rawTasks.length > 1 ? 's' : ''} directly to your Cadence Inbox:\n\n${rawTasks.map(t => `• ${t}`).join('\n')}`,
          id: uid(),
          action: 'CADENCE_SUCCESS',
          timestamp: timeNow(),
          createdAt: new Date(),
        };
        pushAndPersist(uMsg, bMsg);
      } catch (err: any) {
        const uMsg: Message = { role: 'user', content: `/cadence ${arg}`, id: uid(), timestamp: timeNow(), createdAt: new Date() };
        const bMsg: Message = { role: 'assistant', content: 'Could not save tasks to Cadence right now. Please try again.', id: uid(), timestamp: timeNow(), createdAt: new Date() };
        pushAndPersist(uMsg, bMsg);
      }
      setInput('');
      return true;
    }

    // /pulse — Interactive Pulse Habit form or quick-create
    if (cmd === '/pulse') {
      if (arg) {
        try {
          await apiFetch('/pulse/habits', {
            method: 'POST',
            body: JSON.stringify({
              title: arg.trim(),
              category: 'Mind',
              preferredTime: 'Morning',
              targetValue: 1,
              minimumValue: 1,
              unit: 'times',
            }),
          });
          const uMsg: Message = { role: 'user', content: `/pulse ${arg}`, id: uid(), timestamp: timeNow(), createdAt: new Date() };
          const bMsg: Message = {
            role: 'assistant',
            content: `🔥 Added "${arg.trim()}" to your Pulse Habits! Track your atomic streak every day in Pulse.`,
            id: uid(),
            action: 'PULSE_FORM',
            timestamp: timeNow(),
            createdAt: new Date(),
          };
          pushAndPersist(uMsg, bMsg);
        } catch (err: any) {
          const uMsg: Message = { role: 'user', content: `/pulse ${arg}`, id: uid(), timestamp: timeNow(), createdAt: new Date() };
          const bMsg: Message = { role: 'assistant', content: err?.message || 'Could not save habit to Pulse right now.', id: uid(), timestamp: timeNow(), createdAt: new Date() };
          pushAndPersist(uMsg, bMsg);
        }
        setInput('');
        return true;
      }

      const uMsg: Message = { role: 'user', content: '/pulse', id: uid(), timestamp: timeNow(), createdAt: new Date() };
      const bMsg: Message = {
        role: 'assistant',
        content: 'Building consistency starts with one showed-up habit. Configure your new Pulse habit below (or type `/pulse [title]`):',
        id: uid(),
        action: 'PULSE_FORM',
        timestamp: timeNow(),
        createdAt: new Date(),
      };
      pushAndPersist(uMsg, bMsg);
      setInput('');
      return true;
    }

    // /goal — Interactive Wellness Goal form or quick-create
    if (cmd === '/goal') {
      if (arg) {
        try {
          await apiFetch('/goals', {
            method: 'POST',
            body: JSON.stringify({
              title: arg.trim(),
              category: 'mindfulness',
              frequency: 'daily',
              targetDays: 21,
              color: '#0d5d3a',
            }),
          });
          const uMsg: Message = { role: 'user', content: `/goal ${arg}`, id: uid(), timestamp: timeNow(), createdAt: new Date() };
          const bMsg: Message = {
            role: 'assistant',
            content: `🎯 Created new 21-day wellness goal: "${arg.trim()}". You can track your daily streaks anytime in My Goals!`,
            id: uid(),
            action: 'GOAL_FORM',
            timestamp: timeNow(),
            createdAt: new Date(),
          };
          pushAndPersist(uMsg, bMsg);
        } catch (err: any) {
          const uMsg: Message = { role: 'user', content: `/goal ${arg}`, id: uid(), timestamp: timeNow(), createdAt: new Date() };
          const bMsg: Message = { role: 'assistant', content: err?.message || 'Failed to create goal. Please try again or use the interactive form.', id: uid(), timestamp: timeNow(), createdAt: new Date() };
          pushAndPersist(uMsg, bMsg);
        }
        setInput('');
        return true;
      }

      const uMsg: Message = { role: 'user', content: '/goal', id: uid(), timestamp: timeNow(), createdAt: new Date() };
      const bMsg: Message = {
        role: 'assistant',
        content: 'Setting clear intentions keeps you centered. Configure your new Wellness Goal below (or type `/goal [title]`):',
        id: uid(),
        action: 'GOAL_FORM',
        timestamp: timeNow(),
        createdAt: new Date(),
      };
      pushAndPersist(uMsg, bMsg);
      setInput('');
      return true;
    }

    // /shortcuts — Show all available slash commands
    if (cmd === '/shortcuts') {
      const uMsg: Message = { role: 'user', content: '/shortcuts', id: uid(), timestamp: timeNow(), createdAt: new Date() };
      const bMsg: Message = {
        role: 'assistant',
        content: 'Here are all available slash commands in ZenMind. Tap any command to run or customize it:',
        id: uid(),
        action: 'SHORTCUTS_LIST',
        timestamp: timeNow(),
        createdAt: new Date(),
      };
      pushAndPersist(uMsg, bMsg);
      setInput('');
      return true;
    }

    // /explore — Open explore topics sanctuary
    if (cmd === '/explore') {
      handleOpenExploreTopics();
      setInput('');
      return true;
    }

    // Navigation commands
    if (cmd === '/progress') {
      if (onNavigateToTab) onNavigateToTab('progress');
      setInput('');
      return true;
    }
    if (cmd === '/resources') {
      if (onNavigateToTab) onNavigateToTab('resources');
      setInput('');
      return true;
    }
    if (cmd === '/journal') {
      if (onNavigateToTab) onNavigateToTab('journal');
      setInput('');
      return true;
    }
    if (cmd === '/circles') {
      if (onNavigateToTab) onNavigateToTab('circles');
      setInput('');
      return true;
    }
    if (cmd === '/goals') {
      if (onNavigateToTab) onNavigateToTab('goals');
      setInput('');
      return true;
    }

    // /list — Show today's messages with timestamps
    if (cmd === '/list') {
      const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
      let listContent = `Messages from ${today}:\n\n`;
      if (messages.length <= 1) {
        listContent += 'No messages yet today. Start chatting!';
      } else {
        messages.forEach((m, i) => {
          if (i === 0 && m.role === 'assistant' && m.content.includes("I'm Zeni")) return;
          const who = m.role === 'user' ? 'You' : 'Zeni';
          const ts = m.timestamp || '';
          listContent += `${ts ? `[${ts}] ` : ''}${who}: ${m.content.slice(0, 120)}${m.content.length > 120 ? '...' : ''}\n\n`;
        });
      }
      
      const uMsg: Message = { role: 'user', content: '/list', id: uid(), timestamp: timeNow(), createdAt: new Date() };
      const bMsg: Message = { role: 'assistant', content: listContent.trim(), id: uid(), timestamp: timeNow(), createdAt: new Date() };
      pushAndPersist(uMsg, bMsg);
      setInput('');
      return true;
    }

    // /help — Show crisis helpline numbers
    if (cmd === '/help') {
      const uMsg: Message = { role: 'user', content: '/help', id: uid(), timestamp: timeNow(), createdAt: new Date() };
      const bMsg: Message = { role: 'assistant', content: 'Here are the emergency helplines.', id: uid(), action: 'CRISIS', timestamp: timeNow(), createdAt: new Date() };
      pushAndPersist(uMsg, bMsg);
      setInput('');
      return true;
    }

    // /story — Relatable overcoming story for your state
    if (cmd === '/story') {
      if (arg) {
        return false; // Route to Zeni backend
      }
      const uMsg: Message = { role: 'user', content: '/story', id: uid(), timestamp: timeNow(), createdAt: new Date() };
      const bMsg: Message = {
        role: 'assistant',
        content: 'You are never alone in what you are going through. Hearing how someone else faced this struggle and overcame it can bring real comfort and clarity. What state are you experiencing right now? Select an emotion below or type `/story [your feeling]`:',
        id: uid(),
        action: 'STORY_MOOD_SELECT',
        timestamp: timeNow(),
        createdAt: new Date(),
      };
      pushAndPersist(uMsg, bMsg);
      setInput('');
      return true;
    }

    // /therapy — Direct therapist navigation
    if (cmd === '/therapy') {
      const uMsg: Message = { role: 'user', content: '/therapy', id: uid(), timestamp: timeNow(), createdAt: new Date() };
      const bMsg: Message = {
        role: 'assistant',
        content: 'You deserve dedicated, compassionate care. You can browse licensed therapists, choose specializations, and book confidential 1-on-1 sessions directly in our Therapy Hub.',
        id: uid(),
        action: 'THERAPY_BUTTON',
        timestamp: timeNow(),
        createdAt: new Date(),
      };
      pushAndPersist(uMsg, bMsg);
      setInput('');
      return true;
    }

    // /clear-memory — Clear all memory from DB
    if (cmd === '/clear-memory') {
      try {
        const res = await apiFetch<{ ok: boolean; message: string }>('/user-memory/all', { method: 'DELETE' });
        const uMsg: Message = { role: 'user', content: '/clear-memory', id: uid(), timestamp: timeNow(), createdAt: new Date() };
        const bMsg: Message = { role: 'assistant', content: res.message || 'All your AI memories have been permanently cleared from the database.', id: uid(), timestamp: timeNow(), createdAt: new Date() };
        pushAndPersist(uMsg, bMsg);
      } catch {
        const uMsg: Message = { role: 'user', content: '/clear-memory', id: uid(), timestamp: timeNow(), createdAt: new Date() };
        const bMsg: Message = { role: 'assistant', content: 'Could not clear memory right now. You can also clear it under Settings in your Dashboard.', id: uid(), timestamp: timeNow(), createdAt: new Date() };
        pushAndPersist(uMsg, bMsg);
      }
      setInput('');
      return true;
    }

    // /remember — Save a fact to memory
    if (cmd === '/remember') {
      if (!arg) {
        const uMsg: Message = { role: 'user', content: '/remember', id: uid(), timestamp: timeNow(), createdAt: new Date() };
        const bMsg: Message = { role: 'assistant', content: 'What should I remember? Try: /remember my bike is Yamaha R15', id: uid(), timestamp: timeNow(), createdAt: new Date() };
        pushAndPersist(uMsg, bMsg);
        setInput('');
        return true;
      }
      try {
        const res = await apiFetch<{ ok: boolean; key: string; value: string; day?: string; date?: string; time?: string; message: string }>('/user-memory', {
          method: 'POST',
          body: JSON.stringify({ text: arg }),
        });
        const timeStamp = [res.day, res.date, res.time].filter(Boolean).join(' ');
        const uMsg: Message = { role: 'user', content: `/remember ${arg}`, id: uid(), timestamp: timeNow(), createdAt: new Date() };
        const bMsg: Message = { role: 'assistant', content: `Got it! I have saved this to memory on ${timeStamp || 'today'}: ${res.key} = ${res.value}`, id: uid(), timestamp: timeNow(), createdAt: new Date() };
        pushAndPersist(uMsg, bMsg);
      } catch {
        const uMsg: Message = { role: 'user', content: `/remember ${arg}`, id: uid(), timestamp: timeNow(), createdAt: new Date() };
        const bMsg: Message = { role: 'assistant', content: 'Sorry, I couldn\'t save that right now. Please try again.', id: uid(), timestamp: timeNow(), createdAt: new Date() };
        pushAndPersist(uMsg, bMsg);
      }
      setInput('');
      return true;
    }

    // /memory — Show all saved memories
    if (cmd === '/memory') {
      try {
        const res = await apiFetch<{ facts: any[]; events: any[] }>('/user-memory');
        let memContent = '';
        
        if (res.facts.length === 0 && res.events.length === 0) {
          memContent = 'No memories saved yet. Share things about yourself in chat and I\'ll remember them, or use /remember to save manually.';
        } else {
          if (res.facts.length > 0) {
            memContent += 'What I know about you:\n\n';
            res.facts.forEach((f: any) => {
              const timeStr = [f.day, f.date, f.time].filter(Boolean).join(' ');
              memContent += `• ${f.key}: ${f.value}`;
              if (timeStr) memContent += ` (${timeStr})`;
              if (f.previous && f.previous.length > 0) {
                memContent += ` [previously: ${f.previous.join(', ')}]`;
              }
              memContent += '\n';
            });
          }
          if (res.events.length > 0) {
            memContent += '\nMajor events:\n\n';
            res.events.forEach((e: any) => {
              const timeStr = [e.day, e.date, e.time].filter(Boolean).join(' ') ||
                (e.timestamp ? new Date(e.timestamp).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
              memContent += `${timeStr ? `[${timeStr}] ` : ''}${e.key}: ${e.value}\n`;
            });
          }
        }
        
        const uMsg: Message = { role: 'user', content: '/memory', id: uid(), timestamp: timeNow(), createdAt: new Date() };
        const bMsg: Message = { role: 'assistant', content: memContent.trim(), id: uid(), timestamp: timeNow(), createdAt: new Date() };
        pushAndPersist(uMsg, bMsg);
      } catch {
        const uMsg: Message = { role: 'user', content: '/memory', id: uid(), timestamp: timeNow(), createdAt: new Date() };
        const bMsg: Message = { role: 'assistant', content: 'Couldn\'t load memories right now. Try again later.', id: uid(), timestamp: timeNow(), createdAt: new Date() };
        pushAndPersist(uMsg, bMsg);
      }
      setInput('');
      return true;
    }

    // /forget — Remove a memory
    if (cmd === '/forget') {
      if (!arg) {
        const uMsg: Message = { role: 'user', content: '/forget', id: uid(), timestamp: timeNow(), createdAt: new Date() };
        const bMsg: Message = { role: 'assistant', content: 'What should I forget? Try: /forget bike', id: uid(), timestamp: timeNow(), createdAt: new Date() };
        pushAndPersist(uMsg, bMsg);
        setInput('');
        return true;
      }
      try {
        await apiFetch(`/user-memory/by-key/${encodeURIComponent(arg.toLowerCase())}`, { method: 'DELETE' });
        const uMsg: Message = { role: 'user', content: `/forget ${arg}`, id: uid(), timestamp: timeNow(), createdAt: new Date() };
        const bMsg: Message = { role: 'assistant', content: `Done, I've forgotten about "${arg}".`, id: uid(), timestamp: timeNow(), createdAt: new Date() };
        pushAndPersist(uMsg, bMsg);
      } catch {
        const uMsg: Message = { role: 'user', content: `/forget ${arg}`, id: uid(), timestamp: timeNow(), createdAt: new Date() };
        const bMsg: Message = { role: 'assistant', content: `I don't have a memory for "${arg}". Use /memory to see what I remember.`, id: uid(), timestamp: timeNow(), createdAt: new Date() };
        pushAndPersist(uMsg, bMsg);
      }
      setInput('');
      return true;
    }

    return false; // Let handleSend route unrecognized or AI-bound slash commands
  }, [messages, onNavigateToTab, persistSessionMessages, handleOpenExploreTopics]);

  const filteredSlashCommands = useMemo(() => {
    return SLASH_COMMANDS.filter(c =>
      c.cmd.toLowerCase().startsWith(slashFilter.toLowerCase()) ||
      c.label.toLowerCase().includes(slashFilter.replace('/', '').toLowerCase())
    );
  }, [slashFilter]);

  /* ── Input change handler with slash autocomplete ──────── */
  const handleInputChange = useCallback((val: string) => {
    setInput(val);
    setSelectedSlashIndex(0);
    if (val === '/') {
      setShowSlashMenu(true);
      setSlashFilter('');
    } else if (val.startsWith('/') && !val.includes(' ')) {
      setShowSlashMenu(true);
      setSlashFilter(val);
    } else {
      setShowSlashMenu(false);
    }
  }, []);

  const handleSend = useCallback(async (text: string) => {
    const t = text.trim(); if (!t || loading) return;

    // Check for slash commands first
    if (t.startsWith('/')) {
      const handled = await handleSlashCommand(t);
      if (handled) {
        setShowSlashMenu(false);
        return;
      }
    }

    setInput(''); setError(null); setShowSlashMenu(false);
    const now = new Date();
    const userMsg: Message = { role: 'user', content: t, id: uid(), timestamp: timeNow(), createdAt: now };
    setMessages(prev => [...prev, userMsg]);
    setLoading(true);
    try {
      const history = [...messages, userMsg].slice(-14).map(({ role, content }) => ({ role, content }));
      const body: any = { messages: history };
      if (sessionId) body.sessionId = sessionId;

      const res = await apiFetch<{ reply: string; sessionId: string; creditsLeft?: number }>('/zen-chat', {
        method: 'POST',
        body: JSON.stringify(body),
        timeoutMs: 0,
      });
      const { reply, sessionId: newSessionId, creditsLeft } = res;

      if (creditsLeft !== undefined && creditsLeft !== null) {
        setLocalCredits(creditsLeft);
      }

      if (newSessionId && !sessionId) {
        setSessionId(newSessionId);
        try { localStorage.setItem('zm_active_session_id', newSessionId); } catch {}
      } else if (sessionId) {
        try { localStorage.setItem('zm_active_session_id', sessionId); } catch {}
      }
      // Trigger sidebar refresh so the active chat jumps to "Today" immediately
      setSidebarRefresh(r => r + 1);

      const { text: cleanText, action } = parseReply(reply);
      const botMsg: Message = { role: 'assistant', content: cleanText, id: uid(), action, timestamp: timeNow(), createdAt: new Date() };
      setMessages(prev => [...prev, botMsg]);

      checkMoodAndPrompt();
    } catch (e: any) {
      const msg = e?.message || '';
      if (msg.includes('timed out') || msg.includes('took too long')) setError('Zeni is taking a moment. Please try again.');
      else if (msg.includes('fetch') || msg.includes('connect') || msg.includes('Failed')) setError('Could not reach Zeni. Please check your connection.');
      else setError(msg || 'Something went wrong. Please try again.');
    } finally { setLoading(false); }
  }, [messages, loading, sessionId, checkMoodAndPrompt, handleSlashCommand]);

  const handleStoryYes    = useCallback(() => handleSend("Yes, please tell me the story"), [handleSend]);
  const handleStoryNo     = useCallback(() => handleSend("Not right now, thanks"), [handleSend]);
  const handleStoryMoodSelect = useCallback((state: string) => {
    handleSend(`/story ${state}`);
  }, [handleSend]);
  const handleMotivateSelect = useCallback((topic: string) => {
    handleSend(`/motivate ${topic}`);
  }, [handleSend]);
  const handlePlanSelect = useCallback((task: string) => {
    handleSend(`/plan ${task}`);
  }, [handleSend]);
  const handleFeelingGood = useCallback(async () => {
    if (sessionId) {
      apiFetch(`/zen-sessions/${sessionId}/mood`, {
        method: 'PATCH',
        body: JSON.stringify({ score: 8 }),
      }).catch(() => {});
    }
    handleSend("Feeling good now, thank you.");
  }, [handleSend, sessionId]);
  const handleConnectReal = useCallback(() => handleSend("I'd like to connect to a real person"), [handleSend]);
  const handleGoToTherapy = useCallback(() => {
    if (onNavigateToTherapy) onNavigateToTherapy();
    else if (onNavigateToTab) onNavigateToTab('therapy');
  }, [onNavigateToTherapy, onNavigateToTab]);

  const clearChat = async () => {
    setInput(''); setError(null);
    setSessionId(null);
    setShowExploreTopics(false);
    try { localStorage.removeItem('zm_active_session_id'); } catch {}
    const opening = await fetchProactiveGreeting();
    setMessages([{ role: 'assistant', id: uid(), content: opening, createdAt: new Date() }]);
    setSidebarRefresh(r => r + 1);
  };

  const handleSelectTopic = (topic: ExploreTopic) => {
    setShowExploreTopics(false);
    handleSend(topic.starterPrompt || `Let's explore ${topic.title}`);
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex flex-1 h-full w-full relative overflow-hidden bg-[#f7fbf8] rounded-3xl">

      <AnimatePresence>
        {showMood && <MoodCheckIn onClose={() => setShowMood(false)} />}
      </AnimatePresence>

      {showExploreTopics ? (
        <ExploreTopicsGrid
          topics={exploreTopics}
          loading={topicsLoading}
          onSelectTopic={handleSelectTopic}
          onRefresh={() => fetchExploreTopics(true)}
          onClose={() => setShowExploreTopics(false)}
        />
      ) : (
        <>
          <div className="relative flex-shrink-0 h-full">
            <ZenChatSidebar
              open={sidebarOpen}
              onToggle={() => setSidebarOpen(o => !o)}
              currentSessionId={sessionId}
              onSelectSession={(id) => {
                setShowExploreTopics(false);
                loadSession(id);
              }}
              onNewChat={clearChat}
              refreshTrigger={sidebarRefresh}
            />
          </div>

          <div className="flex-1 flex flex-col min-w-0 rounded-3xl border border-[#0d5d3a]/15 bg-white shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#0d5d3a]/10 bg-[#f7fbf8]/80 backdrop-blur">
              <div className="flex items-center gap-2">
                {!sidebarOpen && (
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(true)}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-[#0d5d3a]/15 text-[#0d5d3a] hover:bg-[#e6f4ea] text-xs font-bold transition shadow-2xs mr-1"
                    title="Show past conversations"
                  >
                    <PanelLeftOpen className="w-3.5 h-3.5" />
                    <span>Chats</span>
                  </button>
                )}
                <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <div className="text-xs font-bold text-[#0a2617]" style={{ fontFamily: 'Syne, sans-serif' }}>
                  Zeni Conversational Companion
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleOpenExploreTopics}
                  className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-1 rounded-xl border transition shadow-2xs text-[#0d5d3a] bg-[#e8f7ee] hover:bg-[#0d5d3a] hover:text-white border-[#0d5d3a]/20 cursor-pointer"
                  title="Explore personalized wellness discussion themes"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Explore Topics</span>
                </button>
                <button
                  onClick={() => handleSend('/shortcuts')}
                  className="hidden sm:inline-flex text-[10px] font-bold text-[#0d5d3a] bg-[#f0fbf4] hover:bg-[#0d5d3a] hover:text-white px-2.5 py-1 rounded-lg border border-[#0d5d3a]/15 transition"
                  title="View all shortcuts"
                >
                  / shortcuts
                </button>
                <div className="text-[10px] font-semibold text-[#4a7c5d] bg-white px-2 py-0.5 rounded-md border border-[#0d5d3a]/10 shadow-2xs">
                  {messages.length} msg{messages.length !== 1 ? 's' : ''}
                </div>
                <button
                  onClick={clearChat}
                  title="New chat session"
                  className="w-7 h-7 rounded-md flex items-center justify-center border border-[#0d5d3a]/15 bg-white text-[#4a7c5d] hover:bg-[#f0fbf4] hover:text-[#0d5d3a] transition shadow-2xs cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-6 bg-white">
              {/* Optional Empty Chat Welcome / Explore Banner */}
              {messages.length === 1 && messages[0].role === 'assistant' && (
                <div className="mb-4 p-4 rounded-2xl bg-gradient-to-br from-[#f0fbf4] to-[#e8f7ee] border border-[#0d5d3a]/15 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-[#0d5d3a] flex items-center justify-center text-white flex-shrink-0">
                      <Compass className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-[#0a2617]">Looking for conversation inspiration?</p>
                      <p className="text-[11px] text-[#4a7c5d]">Browse curated topics on focus, career confidence, burnout, and habits.</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenExploreTopics}
                    className="self-start sm:self-auto px-3 py-1.5 rounded-xl bg-[#0d5d3a] hover:bg-[#0a4a2e] text-white text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Browse Sanctuary</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {messages.map((msg, idx) => {
                // Determine date divider
                let showDateDivider = false;
                let dateLabel = '';
                const msgDateStr = msg.createdAt ? new Date(msg.createdAt).toDateString() : null;

                if (msgDateStr) {
                  const prevMsg = idx > 0 ? messages[idx - 1] : null;
                  const prevDateStr = prevMsg?.createdAt ? new Date(prevMsg.createdAt).toDateString() : null;

                  if (idx === 0 || msgDateStr !== prevDateStr) {
                    showDateDivider = true;
                    const todayStr = new Date().toDateString();
                    const yesterdayStr = new Date(Date.now() - 86400000).toDateString();

                    if (msgDateStr === todayStr) {
                      dateLabel = 'Today';
                    } else if (msgDateStr === yesterdayStr) {
                      dateLabel = 'Yesterday';
                    } else {
                      dateLabel = new Date(msg.createdAt!).toLocaleDateString('en-IN', {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric'
                      });
                    }
                  }
                }

                return (
                  <div key={msg.id} className="space-y-4">
                {showDateDivider && (
                  <div className="flex items-center justify-center my-3">
                    <span className="px-3 py-1 rounded-full bg-[#f0fbf4] text-[#0d5d3a] border border-[#0d5d3a]/15 text-[11px] font-bold shadow-2xs">
                      {dateLabel}
                    </span>
                  </div>
                )}
                <MessageBubble
                  msg={msg}
                  onStoryYes={handleStoryYes}
                  onStoryNo={handleStoryNo}
                  onFeelingGood={handleFeelingGood}
                  onConnectReal={handleConnectReal}
                  onGoToTherapy={handleGoToTherapy}
                  onStoryMoodSelect={handleStoryMoodSelect}
                  onMotivateSelect={handleMotivateSelect}
                  onPlanSelect={handlePlanSelect}
                  onNavigateToTab={onNavigateToTab}
                  onCustomSend={handleSend}
                />
              </div>
            );
          })}
          <AnimatePresence>
            {loading && (
              <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex gap-2.5">
                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#0d5d3a] to-[#10b981] flex items-center justify-center text-white text-xs font-bold">Zi</div>
                <div className="px-4 py-3 rounded-2xl rounded-tl-sm bg-[#f7fbf8] border border-[#0d5d3a]/10">
                  <div className="flex gap-1.5 items-center h-4">
                    {[0,1,2].map(i => <motion.div key={i} className="w-1.5 h-1.5 rounded-full bg-[#0d5d3a]" animate={{ scale: [1,1.4,1], opacity: [0.4,1,0.4] }} transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.15 }} />)}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {error && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="rounded-2xl bg-red-50 border border-red-200 px-4 py-4 text-sm text-red-600 flex flex-col items-center justify-center text-center gap-3">
                <div className="font-bold">{error}</div>
              </motion.div>
            )}
          </AnimatePresence>
          <div ref={chatEndRef} />
        </div>

        <div className="flex-shrink-0 px-4 sm:px-5 pb-3 pt-1 mt-auto bg-white border-t border-[#0d5d3a]/08 relative">
          {/* ── Slash command autocomplete menu ── */}
          <AnimatePresence>
            {showSlashMenu && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                transition={{ duration: 0.15 }}
                className="absolute bottom-full left-4 sm:left-5 right-4 sm:right-5 mb-2 bg-white rounded-2xl border border-[#0d5d3a]/20 shadow-2xl z-50 flex flex-col overflow-hidden max-h-64"
              >
                {/* Fixed Non-overlapping Header */}
                <div className="flex-shrink-0 px-3 py-2 bg-[#f7fbf8] border-b border-[#0d5d3a]/10 flex items-center justify-between">
                  <span className="text-[10px] font-bold text-[#0d5d3a] tracking-wider uppercase">
                    Slash Commands & Actions
                  </span>
                  <span className="text-[9px] font-medium text-[#4a7c5d]">
                    Use ↑ ↓ to navigate · Enter to select
                  </span>
                </div>

                {/* Independent Scrollable List */}
                <div className="flex-1 overflow-y-auto p-1.5 flex flex-col gap-0.5">
                  {filteredSlashCommands.map((cmd, idx) => {
                    const isSelected = idx === selectedSlashIndex;
                    return (
                      <button
                        key={cmd.cmd}
                        ref={el => {
                          if (isSelected && el) {
                            el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                          }
                        }}
                        type="button"
                        onClick={() => {
                          if ('hasArg' in cmd && cmd.hasArg) {
                            setInput(`${cmd.cmd} `);
                            setShowSlashMenu(false);
                          } else {
                            handleSend(cmd.cmd);
                          }
                        }}
                        className={`flex items-center gap-3 px-3 py-2 rounded-xl text-left transition-colors group cursor-pointer ${
                          isSelected ? 'bg-[#e8f6ee] border border-[#0d5d3a]/30 text-[#0d5d3a]' : 'hover:bg-[#f0fbf4] text-[#0a2617]'
                        }`}
                      >
                        <span className="text-base flex-shrink-0">{cmd.icon}</span>
                        <div className="flex flex-col flex-1 min-w-0">
                          <span className="text-xs font-bold text-[#0d5d3a]">{cmd.cmd}</span>
                          <span className="text-[11px] text-[#4a7c5d] truncate">{cmd.label}</span>
                        </div>
                        {'hint' in cmd && cmd.hint && (
                          <span className="hidden sm:inline text-[10px] text-[#4a7c5d]/60 italic truncate max-w-[200px]">
                            {cmd.hint}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="relative flex items-center bg-[#f7fbf8] rounded-2xl border border-[#0d5d3a]/15 shadow-sm p-1">
            <input
              type="text"
              value={input}
              onChange={e => handleInputChange(e.target.value)}
              onKeyDown={e => {
                if (showSlashMenu && filteredSlashCommands.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSelectedSlashIndex(prev => (prev + 1) % filteredSlashCommands.length);
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSelectedSlashIndex(prev => (prev - 1 + filteredSlashCommands.length) % filteredSlashCommands.length);
                    return;
                  }
                  if (e.key === 'Enter' || e.key === 'Tab') {
                    e.preventDefault();
                    const chosen = filteredSlashCommands[selectedSlashIndex];
                    if (chosen) {
                      if ('hasArg' in chosen && chosen.hasArg) {
                        setInput(`${chosen.cmd} `);
                        setShowSlashMenu(false);
                      } else {
                        handleSend(chosen.cmd);
                      }
                    }
                    return;
                  }
                }
                if (e.key === 'Escape') {
                  setShowSlashMenu(false);
                } else if (e.key === 'Enter') {
                  handleSend(input);
                }
              }}
              placeholder="Message Zeni, or type / for commands (/motivate, /plan, /cadence, /pulse)..."
              className="flex-1 bg-transparent border-0 focus:ring-0 px-4 py-2 text-sm outline-none text-[#0a2617]"
            />
            <button
              id="zen-send-btn"
              className="zen-chat-submit flex-shrink-0 w-9 h-9 rounded-xl bg-gradient-to-r from-[#0d5d3a] to-[#1a8a5a] text-white flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed hover:from-[#0a4a2e] hover:to-[#0d5d3a] transition shadow-md"
              onClick={() => handleSend(input)}
              disabled={!input.trim() || loading}
              title="Send"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
          <p className="text-center text-[10px] text-[#4a7c5d]/70 mt-2">
            Zeni is an AI companion, not a substitute for professional therapy. In crisis? iCall: 9152987821
          </p>
        </div>
        </div>
        </>
      )}
    </motion.div>
  );
}

