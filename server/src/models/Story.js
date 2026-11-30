import mongoose from 'mongoose'

const { Schema } = mongoose

const STORY_TTL_MS = 24 * 60 * 60 * 1000

const storySchema = new Schema({
  user: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Story owner is required.'],
  },
  imageUrl: {
    type: String,
    required: [true, 'Image URL is required.'],
    trim: true,
  },
  viewers: {
    type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    default: [],
  },
  expiresAt: {
    type: Date,
    required: true,
    default: () => new Date(Date.now() + STORY_TTL_MS),
  },
}, {
  timestamps: true,
})

// MongoDB TTL index removes stories automatically once expiresAt is reached.
storySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
storySchema.index({ user: 1, expiresAt: 1, createdAt: -1 })

const Story = mongoose.models.Story || mongoose.model('Story', storySchema)

export default Story
