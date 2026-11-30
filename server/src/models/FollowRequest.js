import mongoose from 'mongoose'

const { Schema } = mongoose

const followRequestSchema = new Schema({
  sender: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Follow request sender is required.'],
  },
  recipient: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Follow request recipient is required.'],
  },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'rejected'],
    default: 'pending',
  },
}, {
  timestamps: true,
})

followRequestSchema.index(
  { sender: 1, recipient: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } },
)
followRequestSchema.index({ recipient: 1, status: 1, createdAt: -1 })

const FollowRequest = mongoose.models.FollowRequest || mongoose.model('FollowRequest', followRequestSchema)

export default FollowRequest
