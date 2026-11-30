import mongoose from 'mongoose'

const { Schema } = mongoose

const notificationSchema = new Schema({
  recipient: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Notification recipient is required.'],
  },
  sender: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Notification sender is required.'],
  },
  type: {
    type: String,
    enum: ['follow', 'like', 'comment', 'follow_request', 'follow_request_accepted'],
    required: [true, 'Notification type is required.'],
  },
  post: {
    type: Schema.Types.ObjectId,
    ref: 'Post',
    default: null,
  },
  message: {
    type: String,
    default: '',
    trim: true,
    maxlength: [300, 'Notification message cannot exceed 300 characters.'],
  },
  commentText: {
    type: String,
    default: '',
    trim: true,
    maxlength: [1000, 'Comment preview cannot exceed 1000 characters.'],
  },
  eventKey: {
    type: String,
    required: [true, 'Notification event key is required.'],
    trim: true,
  },
  isRead: {
    type: Boolean,
    default: false,
  },
}, {
  timestamps: true,
})

notificationSchema.index({ recipient: 1, eventKey: 1 }, { unique: true })
notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 })

const Notification = mongoose.models.Notification || mongoose.model('Notification', notificationSchema)

export default Notification
