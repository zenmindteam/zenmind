import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import UserMemory from '../models/UserMemory.js';

function getIstTime() {
  const now = new Date();
  const istDate = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const day = istDate.toLocaleDateString('en-IN', { weekday: 'long' });
  const date = istDate.toLocaleDateString('en-IN', { year: 'numeric', month: '2-digit', day: '2-digit' });
  const time = istDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) + ' IST';
  return { day, date, time, timestamp: now };
}

const router = Router();

/**
 * GET /api/user-memory
 * List all memories for the authenticated user.
 */
router.get('/', requireAuth, async (req, res) => {
  try {
    const memories = await UserMemory.find({ userId: req.user.id })
      .sort({ updatedAt: -1 })
      .lean();

    const facts = memories.filter(m => m.type === 'fact');
    const events = memories.filter(m => m.type === 'event');

    return res.json({ facts, events });
  } catch (err) {
    console.error('[UserMemory] GET error:', err.message);
    return res.status(500).json({ error: 'Failed to load memories.' });
  }
});

/**
 * POST /api/user-memory
 * Manually add a memory (from /remember command).
 * Body: { text: string }
 */
router.post('/', requireAuth, async (req, res) => {
  const { text } = req.body;
  if (!text || typeof text !== 'string' || text.trim().length < 2) {
    return res.status(400).json({ error: 'Please provide text to remember.' });
  }

  const trimmed = text.trim();

  try {
    // Try to parse "key: value" or "key is value" format
    let key = 'note';
    let value = trimmed;
    let category = 'other';

    // Check for "my X is Y" pattern
    const myMatch = trimmed.match(/^my\s+(\w+(?:\s+\w+)?)\s+is\s+(.+)$/i);
    if (myMatch) {
      key = myMatch[1].toLowerCase().replace(/\s+/g, '_');
      value = myMatch[2].trim();

      // Guess category from key
      if (['name', 'age', 'gender', 'city', 'location'].includes(key)) category = 'personal';
      else if (['school', 'college', 'university', 'branch', 'major', 'year', 'class', 'semester'].includes(key)) category = 'education';
      else if (['bike', 'car', 'vehicle', 'scooty', 'scooter'].includes(key)) category = 'vehicle';
      else if (['boyfriend', 'girlfriend', 'partner', 'relationship', 'status'].includes(key)) category = 'relationship';
      else if (key.startsWith('fav') || key.startsWith('favorite')) category = 'favorite';
      else if (['job', 'company', 'workplace', 'role', 'salary'].includes(key)) category = 'career';
    }

    const { day, date, time, timestamp } = getIstTime();

    // Upsert for facts
    const existing = await UserMemory.findOne({
      userId: req.user.id,
      type: 'fact',
      key,
    });

    if (existing) {
      if (existing.value.toLowerCase() !== value.toLowerCase()) {
        existing.previous.push(existing.value);
      }
      existing.value = value;
      existing.category = category;
      existing.source = 'user_command';
      existing.day = day;
      existing.date = date;
      existing.time = time;
      existing.timestamp = timestamp;
      await existing.save();
    } else {
      await UserMemory.create({
        userId: req.user.id,
        type: 'fact',
        category,
        key,
        value,
        day,
        date,
        time,
        timestamp,
        source: 'user_command',
      });
    }

    return res.json({
      ok: true,
      key,
      value,
      day,
      date,
      time,
      message: `Remembered: ${key} = ${value} on ${day}, ${date} at ${time}`,
    });
  } catch (err) {
    console.error('[UserMemory] POST error:', err.message);
    return res.status(500).json({ error: 'Failed to save memory.' });
  }
});

/**
 * DELETE /api/user-memory/all
 * Wipe ALL memories for the authenticated user (called from Settings Clear Memory).
 */
router.delete('/all', requireAuth, async (req, res) => {
  try {
    const result = await UserMemory.deleteMany({ userId: req.user.id });
    return res.json({
      ok: true,
      deletedCount: result.deletedCount,
      message: 'All your AI memories have been permanently cleared from the database.',
    });
  } catch (err) {
    console.error('[UserMemory] Clear all error:', err.message);
    return res.status(500).json({ error: 'Failed to clear memories.' });
  }
});

/**
 * DELETE /api/user-memory/:id
 * Delete a specific memory by its MongoDB _id.
 */
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const result = await UserMemory.findOneAndDelete({
      _id: req.params.id,
      userId: req.user.id,
    });

    if (!result) {
      return res.status(404).json({ error: 'Memory not found.' });
    }

    return res.json({ ok: true, message: 'Memory deleted.' });
  } catch (err) {
    console.error('[UserMemory] DELETE error:', err.message);
    return res.status(500).json({ error: 'Failed to delete memory.' });
  }
});

/**
 * DELETE /api/user-memory/by-key/:key
 * Delete a memory by its key name (from /forget command).
 */
router.delete('/by-key/:key', requireAuth, async (req, res) => {
  try {
    const result = await UserMemory.findOneAndDelete({
      userId: req.user.id,
      key: req.params.key.toLowerCase(),
    });

    if (!result) {
      return res.status(404).json({ error: `No memory found with key "${req.params.key}".` });
    }

    return res.json({ ok: true, message: `Forgot: ${req.params.key}` });
  } catch (err) {
    console.error('[UserMemory] DELETE by-key error:', err.message);
    return res.status(500).json({ error: 'Failed to delete memory.' });
  }
});

export default router;
