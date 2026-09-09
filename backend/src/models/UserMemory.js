import mongoose from 'mongoose';

const MEMORY_CATEGORIES = [
  'personal', 'vehicle', 'education', 'relationship', 'favorite',
  'career', 'health', 'milestone', 'family', 'hobby', 'finance', 'other',
];

const userMemorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['fact', 'event'],
      required: true,
    },
    category: {
      type: String,
      enum: MEMORY_CATEGORIES,
      default: 'other',
    },
    key: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    value: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    previous: {
      type: [String],
      default: [],
    },
    day: {
      type: String,
      default: '',
    },
    date: {
      type: String,
      default: '',
    },
    time: {
      type: String,
      default: '',
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
    source: {
      type: String,
      enum: ['ai_extracted', 'user_command', 'onboarding'],
      default: 'ai_extracted',
    },
  },
  { timestamps: true }
);

// For facts: one key per user (upsert replaces). Events can have duplicates.
userMemorySchema.index({ userId: 1, type: 1, category: 1 });
userMemorySchema.index({ userId: 1, key: 1 });

export default mongoose.models.UserMemory ||
  mongoose.model('UserMemory', userMemorySchema);
