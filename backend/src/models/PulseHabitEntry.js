import mongoose from 'mongoose';

const PulseHabitEntrySchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  habitId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'PulseHabit',
    required: true,
    index: true,
  },
  date: {
    type: String, // 'YYYY-MM-DD'
    required: true,
    index: true,
  },
  status: {
    type: String,
    enum: ['completed', 'partial', 'skipped', 'missed'],
    required: true,
  },
  value: {
    type: Number,
    default: 0,
  },
  targetValue: {
    type: Number,
    default: 1,
  },
  mood: {
    type: String,
    enum: ['great', 'good', 'neutral', 'hard'],
  },
  note: {
    type: String,
    default: '',
  },
  missReason: {
    type: String,
    enum: [
      'forgot',
      'too_tired',
      'distracted',
      'no_time',
      'lost_motivation',
      'schedule_changed',
      'goal_too_difficult',
      'other',
    ],
  },
  completedAt: {
    type: Date,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Composite index to ensure 1 entry per habit per day per user
PulseHabitEntrySchema.index({ userId: 1, habitId: 1, date: 1 }, { unique: true });

export default mongoose.model('PulseHabitEntry', PulseHabitEntrySchema);
