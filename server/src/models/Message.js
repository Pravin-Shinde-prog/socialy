import mongoose from 'mongoose'

const { Schema } = mongoose

const messageSchema = new Schema({
  conversation: {
    type: Schema.Types.ObjectId,
    ref: 'Conversation',
    required: [true, 'Conversation is required.'],
  },
  sender: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Sender is required.'],
  },
  receiver: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Receiver is required.'],
  },
  text: {
    type: String,
    required: [true, 'Message text is required.'],
    trim: true,
    maxlength: [2000, 'Message cannot exceed 2000 characters.'],
  },
  clientMessageId: {
    type: String,
    default: null,
    trim: true,
    maxlength: [100, 'Client message ID cannot exceed 100 characters.'],
  },
  isRead: {
    type: Boolean,
    default: false,
  },
}, {
  timestamps: true,
})

messageSchema.index({ conversation: 1, createdAt: -1, _id: -1 })
messageSchema.index({ conversation: 1, receiver: 1, isRead: 1 })
messageSchema.index({ receiver: 1, isRead: 1 })
messageSchema.index(
  { conversation: 1, sender: 1, clientMessageId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMessageId: { $type: 'string' } },
  },
)

const Message = mongoose.models.Message || mongoose.model('Message', messageSchema)

export default Message
