import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import ZenSession from '../models/ZenSession.js';
import ZenMessage from '../models/ZenMessage.js';

const router = Router();
router.use(requireAuth);

// ── GET /api/zen-sessions
// List all sessions for the current user (sidebar data), sorted by latest activity (updatedAt) first
router.get('/', async (req, res) => {
  try {
    const sessions = await ZenSession
      .find({ userId: req.user.id })
      .sort({ updatedAt: -1, createdAt: -1 })
      .limit(100)
      .select('title category messageCount moodScore createdAt updatedAt');
    res.json({ sessions });
  } catch (err) {
    console.error('[ZenSessions] list error:', err.message);
    res.status(500).json({ error: 'Failed to load sessions' });
  }
});

// ── DELETE /api/zen-sessions/all
// Delete all sessions and messages for current user
router.delete('/all', async (req, res) => {
  try {
    const sessions = await ZenSession.find({ userId: req.user.id }).select('_id');
    const sessionIds = sessions.map(s => s._id);
    await Promise.all([
      ZenSession.deleteMany({ userId: req.user.id }),
      ZenMessage.deleteMany({ sessionId: { $in: sessionIds } }),
    ]);
    res.json({ ok: true, message: 'All conversations cleared.' });
  } catch (err) {
    console.error('[ZenSessions] delete all error:', err.message);
    res.status(500).json({ error: 'Failed to clear all conversations.' });
  }
});

// ── POST /api/zen-sessions
// Create a new session (or ensure one exists)
router.post('/', async (req, res) => {
  try {
    const { title, category } = req.body;
    const session = await ZenSession.create({
      userId: req.user.id,
      title: (title || 'New Conversation').slice(0, 80),
      category: category || 'other',
    });
    res.json({ ok: true, session });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create session' });
  }
});

// ── POST /api/zen-sessions/:id/messages
// Record user and/or assistant messages into a session (e.g. for slash commands, forms, interactive cards)
router.post('/:id/messages', async (req, res) => {
  try {
    const session = await ZenSession.findOne({ _id: req.params.id, userId: req.user.id });
    if (!session) return res.status(404).json({ error: 'Session not found' });

    const { messages: msgsToSave } = req.body;
    if (!Array.isArray(msgsToSave) || msgsToSave.length === 0) {
      return res.status(400).json({ error: 'messages array required' });
    }

    const docs = msgsToSave.map(m => ({
      sessionId: session._id,
      role: m.role,
      content: m.content,
      action: m.action || null,
      createdAt: m.createdAt ? new Date(m.createdAt) : new Date(),
    }));

    await ZenMessage.insertMany(docs);
    await ZenSession.findByIdAndUpdate(session._id, {
      $inc: { messageCount: docs.length },
      $set: { updatedAt: new Date() }
    });

    res.json({ ok: true, count: docs.length });
  } catch (err) {
    console.error('[ZenSessions] save messages error:', err.message);
    res.status(500).json({ error: 'Failed to record messages' });
  }
});

// ── GET /api/zen-sessions/:id/messages
// Load messages for a specific session (restore a past chat)
// Returns all messages for session; client can request older ones with ?before=<timestamp>
router.get('/:id/messages', async (req, res) => {
  try {
    const session = await ZenSession.findOne({ _id: req.params.id, userId: req.user.id });
    if (!session) return res.status(404).json({ error: 'Session not found' });

    const query = {
      $or: [
        { sessionId: session._id },
        { sessionId: String(session._id) }
      ]
    };
    if (req.query.before) {
      query.createdAt = { $lt: new Date(req.query.before) };
    }
    const limit = req.query.limit ? Math.min(Number(req.query.limit) || 100, 1000) : 500;
    const messages = await ZenMessage
      .find(query)
      .sort({ createdAt: 1 })
      .limit(limit)
      .select('role content action createdAt');

    res.json({ messages, sessionId: session._id, title: session.title, category: session.category });
  } catch (err) {
    console.error('[ZenSessions] messages error:', err.message);
    res.status(500).json({ error: 'Failed to load messages' });
  }
});

// ── PATCH /api/zen-sessions/:id
// Update session title or category
router.patch('/:id', async (req, res) => {
  try {
    const { title, category } = req.body;
    const update = {};
    if (title)    update.title    = String(title).slice(0, 80);
    if (category) update.category = category;

    const session = await ZenSession.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      { $set: update },
      { new: true }
    );
    if (!session) return res.status(404).json({ error: 'Session not found' });
    res.json({ session });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update session' });
  }
});

// ── PATCH /api/zen-sessions/:id/mood
// Save a passive mood score (from "Feeling good 😊" button = 8)
// or an active daily slider score (1-10)
router.patch('/:id/mood', async (req, res) => {
  try {
    const score = Number(req.body.score);
    if (!score || score < 1 || score > 10) {
      return res.status(400).json({ error: 'score must be 1-10' });
    }
    const session = await ZenSession.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      { $set: { moodScore: score } },
      { new: true }
    );
    if (!session) return res.status(404).json({ error: 'Session not found' });
    res.json({ ok: true, moodScore: session.moodScore });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save mood score' });
  }
});

// ── DELETE /api/zen-sessions/:id
// Delete a session and all its messages
router.delete('/:id', async (req, res) => {
  try {
    const session = await ZenSession.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
    if (!session) return res.status(404).json({ error: 'Session not found' });
    // Delete all messages for this session
    await ZenMessage.deleteMany({ sessionId: session._id });
    res.json({ ok: true });
  } catch (err) {
    console.error('[ZenSessions] delete error:', err.message);
    res.status(500).json({ error: 'Failed to delete session' });
  }
});

export default router;
