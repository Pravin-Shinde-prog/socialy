import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'

const { Schema } = mongoose

const userSchema = new Schema({
  fullName: {
    type: String,
    required: [true, 'Full name is required.'],
    trim: true,
  },
  username: {
    type: String,
    required: [true, 'Username is required.'],
    unique: true,
    trim: true,
    lowercase: true,
    minlength: [3, 'Username must be at least 3 characters.'],
    maxlength: [24, 'Username cannot exceed 24 characters.'],
    match: [/^[a-z0-9._]+$/, 'Username may contain only letters, numbers, periods, and underscores.'],
  },
  email: {
    type: String,
    required: [true, 'Email is required.'],
    unique: true,
    trim: true,
    lowercase: true,
    validate: {
      validator: (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
      message: 'Please provide a valid email address.',
    },
  },
  password: {
    type: String,
    required: [true, 'Password is required.'],
    minlength: [8, 'Password must be at least 8 characters.'],
    select: false,
  },
  profilePicture: {
    type: String,
    default: '',
    trim: true,
  },
  bio: {
    type: String,
    default: '',
    trim: true,
    maxlength: [150, 'Bio cannot exceed 150 characters.'],
  },
  followers: {
    type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    default: [],
  },
  following: {
    type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    default: [],
  },
  isPrivate: {
    type: Boolean,
    default: false,
  },
  whoCanMessage: {
    type: String,
    enum: ['everyone', 'following', 'nobody'],
    default: 'everyone',
  },
  activityVisibility: {
    type: String,
    enum: ['everyone', 'following', 'nobody'],
    default: 'everyone',
  },
  notifyLikes: {
    type: Boolean,
    default: true,
  },
  notifyComments: {
    type: Boolean,
    default: true,
  },
  notifyFollows: {
    type: Boolean,
    default: true,
  },
  theme: {
    type: String,
    enum: ['light', 'dark'],
    default: 'light',
  },
  blockedUsers: {
    type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    default: [],
  },
}, {
  timestamps: true,
})

// `unique: true` creates MongoDB unique indexes; these enforce uniqueness at the database level.
userSchema.index({ isPrivate: 1 })
userSchema.index({ blockedUsers: 1 })

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return
  this.password = await bcrypt.hash(this.password, 12)
})

const User = mongoose.models.User || mongoose.model('User', userSchema)

export default User
