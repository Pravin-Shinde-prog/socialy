import mongoose from 'mongoose'

const { Schema } = mongoose

const savedPostSchema = new Schema({
  user: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'User is required.'],
  },
  post: {
    type: Schema.Types.ObjectId,
    ref: 'Post',
    required: [true, 'Post is required.'],
  },
}, {
  timestamps: true,
})

savedPostSchema.index({ user: 1, post: 1 }, { unique: true })
savedPostSchema.index({ user: 1, createdAt: -1 })

const SavedPost = mongoose.models.SavedPost || mongoose.model('SavedPost', savedPostSchema)

export default SavedPost
