import Conversation from '../models/Conversation.js'
import Message from '../models/Message.js'
import {
  assertConversationParticipant,
  findOrCreateConversation,
  markMessageAsRead,
  MessagingError,
  participantProjection,
} from '../utils/messagingService.js'

const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 30
const MAX_LIMIT = 100

function parsePagination(query) {
  const parseValue = (value, fallback, name, maximum = Number.MAX_SAFE_INTEGER) => {
    if (value === undefined) return { value: fallback }
    const parsed = Number(value)
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > maximum) {
      return { error: `${name} must be a positive integer${maximum < Number.MAX_SAFE_INTEGER ? ` no greater than ${maximum}` : ''}.` }
    }
    return { value: parsed }
  }

  const page = parseValue(query.page, DEFAULT_PAGE, 'page')
  if (page.error) return page
  const limit = parseValue(query.limit, DEFAULT_LIMIT, 'limit', MAX_LIMIT)
  if (limit.error) return limit
  return { value: { page: page.value, limit: limit.value } }
}

function handleMessagingError(response, error, fallbackMessage) {
  if (error instanceof MessagingError) {
    return response.status(error.status).json({ success: false, message: error.message })
  }
  return response.status(500).json({ success: false, message: fallbackMessage })
}

export async function getConversations(request, response) {
  try {
    const userId = request.user._id
    const conversations = await Conversation.find({ participants: userId })
      .sort({ updatedAt: -1, _id: -1 })
      .populate('participants', participantProjection)
      .populate({
        path: 'lastMessage',
        populate: { path: 'sender', select: participantProjection },
      })
      .lean()

    const conversationIds = conversations.map((item) => item._id)
    const unreadRows = conversationIds.length
      ? await Message.aggregate([
        { $match: { conversation: { $in: conversationIds }, receiver: userId, isRead: false } },
        { $group: { _id: '$conversation', count: { $sum: 1 } } },
      ])
      : []

    const unreadByConversation = new Map(unreadRows.map((row) => [row._id.toString(), row.count]))

    return response.status(200).json({
      success: true,
      conversations: conversations.map((conversation) => ({
        ...conversation,
        unreadCount: unreadByConversation.get(conversation._id.toString()) ?? 0,
      })),
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to load conversations right now.' })
  }
}

export async function getUnreadMessageCount(request, response) {
  try {
    const userId = request.user._id
    const blockedIds = Array.isArray(request.user.blockedUsers) ? request.user.blockedUsers : []
    const filter = {
      receiver: userId,
      isRead: false,
      ...(blockedIds.length ? { sender: { $nin: blockedIds } } : {}),
    }
    const unreadCount = await Message.countDocuments(filter)
    return response.status(200).json({ success: true, unreadCount })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to load unread message count right now.' })
  }
}

export async function createOrGetConversation(request, response) {
  const body = request.body
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return response.status(400).json({ success: false, message: 'A conversation request object is required.' })
  }

  const targetUserId = body.participantId ?? body.userId
  if (typeof targetUserId !== 'string' || !targetUserId.trim()) {
    return response.status(400).json({ success: false, message: 'participantId is required.' })
  }

  try {
    const { conversation, created } = await findOrCreateConversation(request.user._id, targetUserId.trim())
    return response.status(created ? 201 : 200).json({
      success: true,
      conversation,
    })
  } catch (error) {
    return handleMessagingError(response, error, 'Unable to start this conversation right now.')
  }
}

export async function getConversationMessages(request, response) {
  const pagination = parsePagination(request.query)
  if (pagination.error) {
    return response.status(400).json({ success: false, message: pagination.error })
  }

  const { page, limit } = pagination.value
  try {
    const conversation = await assertConversationParticipant(request.params.conversationId, request.user._id)
    const filter = { conversation: conversation._id }

    const [messages, total] = await Promise.all([
      Message.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('sender', participantProjection)
        .populate('receiver', participantProjection)
        .exec(),
      Message.countDocuments(filter),
    ])

    return response.status(200).json({
      success: true,
      messages,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    })
  } catch (error) {
    return handleMessagingError(response, error, 'Unable to load messages right now.')
  }
}

export async function markMessageRead(request, response) {
  try {
    const { message, wasUnread } = await markMessageAsRead({
      messageId: request.params.messageId,
      readerId: request.user._id,
    })

    if (wasUnread) {
      const io = request.app.get('io')
      if (io) {
        io.to(`user:${message.sender.toString()}`).emit('message:read', {
          conversationId: message.conversation.toString(),
          messageId: message._id.toString(),
          readerId: request.user._id.toString(),
        })
      }
    }

    return response.status(200).json({
      success: true,
      message,
    })
  } catch (error) {
    return handleMessagingError(response, error, 'Unable to mark message as read right now.')
  }
}
