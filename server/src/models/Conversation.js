import mongoose from 'mongoose'

const { Schema } = mongoose

const conversationSchema = new Schema({
  participants: {
    type: [{ type: Schema.Types.ObjectId, ref: 'User', required: true }],
    required: [true, 'Conversation participants are required.'],
    validate: {
      validator(value) {
        if (!Array.isArray(value) || value.length !== 2) return false
        return value[0].toString() !== value[1].toString()
      },
      message: 'A conversation must have exactly two distinct participants.',
    },
  },
  participantKey: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },
  lastMessage: {
    type: Schema.Types.ObjectId,
    ref: 'Message',
    default: null,
  },
}, {
  timestamps: true,
})

conversationSchema.index({ participants: 1, updatedAt: -1 })

const Conversation = mongoose.models.Conversation || mongoose.model('Conversation', conversationSchema)

export default Conversation
