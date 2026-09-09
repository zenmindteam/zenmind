import mongoose from 'mongoose';

const StepSchema = new mongoose.Schema({
  title: { type: String, required: true },
  completed: { type: Boolean, default: false },
}, { _id: true });

const CadenceTaskSchema = new mongoose.Schema({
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
  state: {
    type: String,
    enum: ['inbox', 'ready', 'scheduled', 'in_progress', 'done', 'blocked', 'someday', 'cancelled'],
    default: 'scheduled',
    index: true,
  },
  priority: {
    type: Number,
    enum: [1, 2, 3], // 1 = Must Do (Top 3), 2 = Medium, 3 = Low / If Time Permits
    default: 2,
    index: true,
  },
  energyRequired: {
    type: String,
    enum: ['low', 'medium', 'high'],
    default: 'medium',
  },
  context: {
    type: String,
    enum: ['laptop', 'phone', 'errands', 'home', 'office', 'anywhere'],
    default: 'anywhere',
  },
  estimatedMinutes: {
    type: Number,
    default: 25,
  },
  actualMinutes: {
    type: Number,
    default: 0,
  },
  firstStep: {
    type: String,
    trim: true,
    default: '',
  },
  scheduledDate: {
    type: String, // 'YYYY-MM-DD'
    index: true,
  },
  scheduledTime: {
    type: String, // 'HH:mm'
  },
  projectName: {
    type: String,
    trim: true,
    default: 'General',
  },
  notes: {
    type: String,
    default: '',
  },
  steps: [StepSchema],
  blockedReason: {
    type: String,
    default: '',
  },
  postponeCount: {
    type: Number,
    default: 0,
  },
  postponeReasons: [{
    type: String,
  }],
  completedAt: {
    type: Date,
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

CadenceTaskSchema.pre('save', function (next) {
  this.updatedAt = new Date();
  next();
});

export default mongoose.model('CadenceTask', CadenceTaskSchema);
