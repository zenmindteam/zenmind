import mongoose from 'mongoose';

const PulseHabitSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  title: {
    type: String,
    required: true,
    trim: true,
  },
  description: {
    type: String,
    default: '',
  },
  category: {
    type: String,
    enum: ['Health', 'Fitness', 'Learning', 'Career', 'Mind', 'Personal', 'Social', 'Finance', 'Custom'],
    default: 'Mind',
  },
  measurementType: {
    type: String,
    enum: ['binary', 'duration', 'quantity', 'count'],
    default: 'binary',
  },
  targetValue: {
    type: Number,
    default: 1, // e.g. 30 (min), 10 (pages), 1 (done)
  },
  minimumValue: {
    type: Number,
    default: 1, // The "Showed Up" minimum viable threshold (e.g. 5 min, 2 pages)
  },
  unit: {
    type: String,
    default: 'times',
  },
  frequencyType: {
    type: String,
    enum: ['daily', 'weekdays', 'specific_days', 'times_per_week'],
    default: 'daily',
  },
  frequencyDays: [{
    type: Number, // 1 = Mon ... 7 = Sun
  }],
  cueType: {
    type: String,
    enum: ['time', 'routine', 'location', 'custom'],
    default: 'routine',
  },
  cueText: {
    type: String,
    default: '', // e.g. "After dinner", "Morning coffee", "When opening laptop"
  },
  preferredTime: {
    type: String,
    enum: ['Morning', 'Afternoon', 'Evening', 'Anytime'],
    default: 'Anytime',
  },
  difficulty: {
    type: String,
    enum: ['easy', 'moderate', 'hard'],
    default: 'easy',
  },
  status: {
    type: String,
    enum: ['active', 'paused', 'archived'],
    default: 'active',
    index: true,
  },
  currentStreak: {
    type: Number,
    default: 0,
  },
  bestStreak: {
    type: Number,
    default: 0,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

PulseHabitSchema.pre('save', function (next) {
  this.updatedAt = new Date();
  next();
});

export default mongoose.model('PulseHabit', PulseHabitSchema);
