import mongoose from 'mongoose'
import Conversation from '../models/Conversation.js'
import Message from '../models/Message.js'
import User from '../models/User.js'

export const MAX_MESSAGE_LENGTH = 2000
export const participantProjection = 'username profilePicture fullName'

export function buildParticipantKey(firstUserId, secondUserId) {
  return [firstUserId.toString(), secondUserId.toString()].sort().join('_')
}

export class MessagingError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.name = 'MessagingError'
    this.status = status
  }
}

export async function assertCanMessage(senderId, targetUserId) {
  const [senderUser, targetUser] = await Promise.all([
    User.findById(senderId).select('_id blockedUsers'),
    User.findById(targetUserId).select('_id whoCanMessage following blockedUsers'),
  ])

  if (!senderUser) {
    throw new MessagingError('The authenticated account no longer exists.', 401)
  }
  if (!targetUser) {
    throw new MessagingError('User not found.', 404)
  }

  const senderBlockedTarget = Array.isArray(senderUser.blockedUsers)
    && senderUser.blockedUsers.some((id) => id.equals(targetUser._id))
  const targetBlockedSender = Array.isArray(targetUser.blockedUsers)
    && targetUser.blockedUsers.some((id) => id.equals(senderUser._id))

  if (senderBlockedTarget || targetBlockedSender) {
    throw new MessagingError('Messaging is unavailable while either account is blocked.', 403)
  }

  const setting = targetUser.whoCanMessage ?? 'everyone'
  if (setting === 'nobody') {
    throw new MessagingError('This user does not accept direct messages.', 403)
  }
  if (setting === 'following') {
    const targetFollowsSender = Array.isArray(targetUser.following)
      && targetUser.following.some((id) => id.equals(senderUser._id))
    if (!targetFollowsSender) {
      throw new MessagingError('This user only accepts messages from people they follow.', 403)
    }
  }
}

export async function findOrCreateConversation(currentUserId, targetUserId) {
  if (!mongoose.isValidObjectId(targetUserId)) {
    throw new MessagingError('A valid participant user ID is required.', 400)
  }
  if (currentUserId.toString() === targetUserId.toString()) {
    throw new MessagingError('You cannot start a conversation with yourself.', 400)
  }

  await assertCanMessage(currentUserId, targetUserId)

  const participantKey = buildParticipantKey(currentUserId, targetUserId)
  const existing = await Conversation.findOne({ participantKey })
    .populate('participants', participantProjection)
    .populate({ path: 'lastMessage', populate: { path: 'sender', select: participantProjection } })

  if (existing) {
    return { conversation: existing, created: false }
  }

  try {
    const conversation = await Conversation.create({
      participants: [currentUserId, targetUserId],
      participantKey,
    })
    await conversation.populate('participants', participantProjection)
    return { conversation, created: true }
  } catch (error) {
    if (error?.code === 11000) {
      const raced = await Conversation.findOne({ participantKey })
        .populate('participants', participantProjection)
        .populate({ path: 'lastMessage', populate: { path: 'sender', select: participantProjection } })
      if (raced) return { conversation: raced, created: false }
    }
    throw error
  }
}

export async function assertConversationParticipant(conversationId, userId) {
  if (!mongoose.isValidObjectId(conversationId)) {
    throw new MessagingError('Conversation ID is invalid.', 400)
  }

  const conversation = await Conversation.findById(conversationId)
  if (!conversation) {
    throw new MessagingError('Conversation not found.', 404)
  }

  const isParticipant = conversation.participants.some((id) => id.equals(userId))
  if (!isParticipant) {
    throw new MessagingError('You do not have access to this conversation.', 403)
  }

  return conversation
}

export async function createMessageInConversation({
  conversationId,
  senderId,
  text,
  clientMessageId = null,
}) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new MessagingError('Message text cannot be empty.', 400)
  }
  const normalizedText = text.trim()
  if (normalizedText.length > MAX_MESSAGE_LENGTH) {
    throw new MessagingError(`Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`, 400)
  }

  const normalizedClientId = typeof clientMessageId === 'string' && clientMessageId.trim()
    ? clientMessageId.trim().slice(0, 100)
    : null

  const conversation = await assertConversationParticipant(conversationId, senderId)
  const receiverId = conversation.participants.find((id) => !id.equals(senderId))
  if (!receiverId || receiverId.equals(senderId)) {
    throw new MessagingError('You cannot send a message to yourself.', 400)
  }

  await assertCanMessage(senderId, receiverId)

  let message
  let duplicate = false
  try {
    message = await Message.create({
      conversation: conversation._id,
      sender: senderId,
      receiver: receiverId,
      text: normalizedText,
      clientMessageId: normalizedClientId,
      isRead: false,
    })
  } catch (error) {
    if (error?.code === 11000 && normalizedClientId) {
      message = await Message.findOne({
        conversation: conversation._id,
        sender: senderId,
        clientMessageId: normalizedClientId,
      })
      duplicate = true
    } else {
      throw error
    }
  }

  if (!message) {
    throw new MessagingError('Unable to create message right now.', 500)
  }

  if (!duplicate) {
    await Conversation.updateOne(
      { _id: conversation._id },
      { $set: { lastMessage: message._id, updatedAt: new Date() } },
    )
  }

  await message.populate([
    { path: 'sender', select: participantProjection },
    { path: 'receiver', select: participantProjection },
  ])

  return { message, conversation, receiverId: receiverId.toString(), duplicate }
}

export async function markMessageAsRead({ messageId, readerId }) {
  if (!mongoose.isValidObjectId(messageId)) {
    throw new MessagingError('Message ID is invalid.', 400)
  }

  const message = await Message.findById(messageId)
  if (!message) {
    throw new MessagingError('Message not found.', 404)
  }
  if (!message.receiver.equals(readerId)) {
    throw new MessagingError('You can mark only messages sent to you as read.', 403)
  }

  const wasUnread = !message.isRead
  if (wasUnread) {
    message.isRead = true
    await message.save()
  }

  return { message, wasUnread }
}

export async function markConversationMessagesAsRead({ conversationId, readerId }) {
  const conversation = await assertConversationParticipant(conversationId, readerId)
  const result = await Message.updateMany(
    { conversation: conversation._id, receiver: readerId, isRead: false },
    { $set: { isRead: true } },
  )
  return { conversation, modifiedCount: result.modifiedCount ?? 0 }
}
