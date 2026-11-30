import mongoose from 'mongoose'

const { Schema } = mongoose

const commentSchema = new Schema({
  user: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Comment author is required.'],
  },
  text: {
    type: String,
    required: [true, 'Comment text is required.'],
    trim: true,
    maxlength: [1000, 'Comment cannot exceed 1000 characters.'],
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
})

const postSchema = new Schema({
  user: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Post author is required.'],
  },
  caption: {
    type: String,
    default: '',
    trim: true,
    maxlength: [2200, 'Caption cannot exceed 2200 characters.'],
  },
  imageUrl: {
    type: String,
    required: [true, 'Image URL is required.'],
    trim: true,
  },
  likes: {
    type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    default: [],
  },
  comments: {
    type: [commentSchema],
    default: [],
  },
}, {
  timestamps: true,
})

postSchema.index({ createdAt: -1, _id: -1 })
postSchema.index({ user: 1, createdAt: -1, _id: -1 })

const Post = mongoose.models.Post || mongoose.model('Post', postSchema)

export default Post
