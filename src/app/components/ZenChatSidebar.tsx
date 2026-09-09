import { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  MessageSquarePlus, Trash2, ChevronLeft, ChevronRight,
  MessageCircle, Clock, Tag, Search, X, ShieldCheck
} from 'lucide-react';
import { apiFetch } from '../api/client';

type ZenSession = {
  _id: string;
  title: string;
  category: string;
  messageCount: number;
  moodScore: number | null;
  createdAt: string;
  updatedAt?: string;
};

const CATEGORY_COLORS: Record<string, string> = {
  anxiety:       'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
  depression:    'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  stress:        'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
  exam_pressure: 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400',
  bullying:      'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  loneliness:    'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400',
  family_issues: 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400',
  self_esteem:   'bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-400',
  trauma:        'bg-gray-200 text-gray-700 dark:bg-gray-800 dark:text-gray-400',
  other:         'bg-[#e8f5ee] text-[#0d5d3a] dark:bg-[#0d5d3a]/20 dark:text-[#10b981]',
};

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

type Props = {
  open: boolean;
  onToggle: () => void;
  currentSessionId: string | null;
  onSelectSession: (id: string) => void;
  onNewChat: () => void;
  refreshTrigger?: number; // increment this from parent to force a refresh
};

export default function ZenChatSidebar({
  open, onToggle, currentSessionId, onSelectSession, onNewChat, refreshTrigger = 0
}: Props) {
  const [sessions, setSessions]   = useState<ZenSession[]>([]);
  const [loading, setLoading]     = useState(false);
  const [search, setSearch]       = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [showClearAllModal, setShowClearAllModal] = useState(false);

  const fetchSessions = useCallback(async () => {
    setLoading(true);
    try {
      const { sessions: s } = await apiFetch<{ sessions: ZenSession[] }>('/zen-sessions');
      setSessions(s || []);
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchSessions(); }, [fetchSessions, refreshTrigger]);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (deleteConfirm !== id) { setDeleteConfirm(id); return; }
    try {
      await apiFetch(`/zen-sessions/${id}`, { method: 'DELETE' });
      setSessions(prev => prev.filter(s => s._id !== id));
      if (currentSessionId === id) onNewChat();
    } catch { /* silent */ }
    setDeleteConfirm(null);
  };

  const handleClearAll = async () => {
    try {
      await apiFetch('/zen-sessions/all', { method: 'DELETE' });
      setSessions([]);
      onNewChat();
    } catch { /* silent */ }
    finally { setShowClearAllModal(false); }
  };

  const filtered = sessions.filter(s =>
    s.title.toLowerCase().includes(search.toLowerCase())
  );

  // Group by latest active date (updatedAt or createdAt)
  const groups: { label: string; items: ZenSession[] }[] = [];
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86400000).toDateString();
  const todayItems     = filtered.filter(s => new Date(s.updatedAt || s.createdAt).toDateString() === today);
  const yestItems      = filtered.filter(s => new Date(s.updatedAt || s.createdAt).toDateString() === yesterday);
  const olderItems     = filtered.filter(s => {
    const d = new Date(s.updatedAt || s.createdAt).toDateString();
    return d !== today && d !== yesterday;
  });
  if (todayItems.length)     groups.push({ label: 'Today',     items: todayItems });
  if (yestItems.length)      groups.push({ label: 'Yesterday', items: yestItems });
  if (olderItems.length)     groups.push({ label: 'Earlier',   items: olderItems });

  return (
    <>
      {/* Mobile overlay */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/40 z-30 lg:hidden"
            onClick={onToggle}
          />
        )}
      </AnimatePresence>

      {/* Clear all modal */}
      <AnimatePresence>
        {showClearAllModal && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-white rounded-2xl p-5 max-w-sm w-full shadow-2xl border border-[#0d5d3a]/20">
              <h3 className="text-sm font-bold text-[#0a2617] mb-1">Delete All Chats?</h3>
              <p className="text-xs text-[#4a7c5d] mb-4">This will permanently delete all your conversation history from the database. This action cannot be undone.</p>
              <div className="flex items-center justify-end gap-2">
                <button
                  onClick={() => setShowClearAllModal(false)}
                  className="px-3 py-1.5 rounded-xl border border-[#0d5d3a]/20 text-xs font-semibold text-[#4a7c5d] hover:bg-[#f0fbf4]"
                >
                  Cancel
                </button>
                <button
                  onClick={handleClearAll}
                  className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-sm"
                >
                  Delete All
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Sidebar panel */}
      <motion.div
        initial={false}
        animate={{ width: open ? 284 : 0, opacity: open ? 1 : 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 32 }}
        className="relative flex-shrink-0 h-full overflow-hidden z-40"
        style={{ minWidth: 0 }}
      >
        <div className="h-full w-[280px] flex flex-col bg-[#f7fbf8] rounded-3xl border border-[#0d5d3a]/15 mr-3 overflow-hidden shadow-xs select-none">

          {/* Header */}
          <div className="flex items-center gap-2 px-3.5 py-3 border-b border-[#0d5d3a]/10 bg-white/80 backdrop-blur flex-shrink-0">
            <button
              onClick={onNewChat}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-gradient-to-r from-[#0d5d3a] to-[#10b981] text-white text-xs font-bold hover:from-[#0a462b] hover:to-[#0d5d3a] transition shadow-xs"
            >
              <MessageSquarePlus className="w-4 h-4" />
              <span>New Chat</span>
            </button>
            {sessions.length > 0 && (
              <button
                onClick={() => setShowClearAllModal(true)}
                className="w-8 h-8 flex items-center justify-center rounded-xl border border-red-200 text-red-500 hover:bg-red-50 transition"
                title="Clear all conversations"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={onToggle}
              className="w-8 h-8 flex items-center justify-center rounded-xl border border-[#0d5d3a]/15 text-[#4a7c5d] hover:bg-[#e6f4ea] hover:text-[#0d5d3a] transition"
              title="Hide History"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          {/* Search */}
          <div className="px-3 pt-2.5 pb-1 flex-shrink-0">
            <div className="flex items-center gap-2 bg-white border border-[#0d5d3a]/15 rounded-xl px-3 py-1.5 shadow-2xs">
              <Search className="w-3.5 h-3.5 text-[#4a7c5d] flex-shrink-0" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search past conversations..."
                className="flex-1 bg-transparent text-xs text-[#0a2617] placeholder:text-[#4a7c5d]/50 outline-none"
              />
              {search && (
                <button onClick={() => setSearch('')}>
                  <X className="w-3 h-3 text-[#4a7c5d]" />
                </button>
              )}
            </div>
          </div>

          {/* Session list with custom sleek scrollbar */}
          <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-3 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-[#0d5d3a]/15 hover:[&::-webkit-scrollbar-thumb]:bg-[#0d5d3a]/30 [&::-webkit-scrollbar-thumb]:rounded-full pr-1">
            {loading && sessions.length === 0 && (
              <div className="text-center text-xs text-[#4a7c5d]/60 mt-8">Loading history...</div>
            )}
            {!loading && sessions.length === 0 && (
              <div className="text-center px-4 mt-10">
                <MessageCircle className="w-8 h-8 text-[#0d5d3a]/20 mx-auto mb-2" />
                <div className="text-xs text-[#4a7c5d]/70 leading-relaxed">
                  No chats yet.<br/>Start a conversation with Zeni!
                </div>
              </div>
            )}
            {groups.map(group => (
              <div key={group.label} className="space-y-1">
                <div className="text-[10px] font-extrabold text-[#4a7c5d] uppercase tracking-wider px-2 pt-1 pb-0.5">
                  {group.label}
                </div>
                {group.items.map(session => {
                  const isActive = currentSessionId === session._id;
                  return (
                    <motion.div
                      key={session._id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectSession(session._id)}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectSession(session._id); } }}
                      layout
                      className={`w-full text-left p-2.5 rounded-2xl group transition-all relative border cursor-pointer select-none ${
                        isActive
                          ? 'bg-white border-[#0d5d3a]/25 shadow-xs border-l-4 border-l-[#10b981]'
                          : 'bg-white/50 border-[#0d5d3a]/08 hover:bg-white hover:border-[#0d5d3a]/15 text-[#0a2617]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 pr-5">
                        <div className={`text-xs leading-snug truncate ${isActive ? 'font-bold text-[#0d5d3a]' : 'font-semibold text-[#0a2617]'}`}>
                          {session.title}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 mt-1 text-[#4a7c5d]">
                        <Clock className="w-2.5 h-2.5" />
                        <span className="text-[10px]">{timeAgo(session.createdAt)}</span>
                        {session.category && session.category !== 'other' && (
                          <>
                            <span className="text-[10px]">·</span>
                            <span className={`text-[9px] font-extrabold px-1.5 py-0.2 rounded-md ${
                              isActive
                                ? 'bg-[#e6f4ea] text-[#0d5d3a]'
                                : CATEGORY_COLORS[session.category] || CATEGORY_COLORS.other
                            }`}>
                              {session.category.replace('_', ' ')}
                            </span>
                          </>
                        )}
                      </div>

                      {/* Delete button */}
                      <button
                        type="button"
                        onClick={e => handleDelete(session._id, e)}
                        className={`absolute right-2 top-2.5 opacity-0 group-hover:opacity-100 w-6 h-6 flex items-center justify-center rounded-lg transition ${
                          deleteConfirm === session._id
                            ? 'bg-red-500 text-white opacity-100'
                            : 'bg-red-50 text-red-500 hover:bg-red-100'
                        }`}
                        title={deleteConfirm === session._id ? 'Click again to confirm' : 'Delete chat'}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </motion.div>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Footer stats */}
          {sessions.length > 0 && (
            <div className="border-t border-[#0d5d3a]/10 px-3.5 py-2.5 bg-white/70 backdrop-blur flex items-center justify-between flex-shrink-0 text-[10px] text-[#4a7c5d]">
              <span className="font-semibold">
                {sessions.length} conversation{sessions.length !== 1 ? 's' : ''} saved
              </span>
              <span className="text-[9px] text-[#10b981] font-bold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                <span>Private & Safe</span>
              </span>
            </div>
          )}
        </div>
      </motion.div>

      {/* Collapsed toggle button (when sidebar is closed) */}
      {!open && (
        <motion.button
          initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          onClick={onToggle}
          className="absolute left-0 top-1/2 -translate-y-1/2 z-50 w-6 h-14 bg-white border border-[#0d5d3a]/15 border-l-0 rounded-r-xl flex items-center justify-center text-[#0d5d3a] shadow-md hover:bg-[#f0fbf4] transition"
          title="Show chat history"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </motion.button>
      )}
    </>
  );
}
