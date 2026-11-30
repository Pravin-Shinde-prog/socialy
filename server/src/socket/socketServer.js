import jwt from 'jsonwebtoken'
import { Server } from 'socket.io'
import User from '../models/User.js'
import {
  assertConversationParticipant,
  createMessageInConversation,
  markConversationMessagesAsRead,
  markMessageAsRead,
  MessagingError,
} from '../utils/messagingService.js'

function extractSocketToken(socket) {
  const authToken = socket.handshake.auth?.token
  if (typeof authToken === 'string' && authToken.trim()) {
    return authToken.replace(/^Bearer\s+/i, '').trim()
  }

  const header = socket.handshake.headers?.authorization
  if (typeof header === 'string') {
    const match = /^Bearer\s+(\S+)$/i.exec(header.trim())
    if (match) return match[1]
  }

  return null
}

function respondAck(ack, payload) {
  if (typeof ack === 'function') {
    ack(payload)
  }
}

function handleSocketError(ack, error, fallbackMessage) {
  const message = error instanceof MessagingError ? error.message : fallbackMessage
  respondAck(ack, { success: false, message })
}

export function initSocketServer(httpServer, { corsOrigin }) {
  const io = new Server(httpServer, {
    cors: {
      origin: corsOrigin,
      credentials: true,
    },
  })

  io.use(async (socket, next) => {
    const token = extractSocketToken(socket)
    if (!token) {
      return next(new Error('Authentication token is required.'))
    }

    const secret = process.env.JWT_SECRET
    if (!secret) {
      return next(new Error('Authentication is temporarily unavailable.'))
    }

    let payload
    try {
      payload = jwt.verify(token, secret)
    } catch {
      return next(new Error('Invalid or expired authorization token.'))
    }

    if (!payload || typeof payload !== 'object' || typeof payload.id !== 'string' || !/^[a-f\d]{24}$/i.test(payload.id)) {
      return next(new Error('Invalid or expired authorization token.'))
    }

    try {
      const user = await User.findById(payload.id).select('_id username profilePicture fullName')
      if (!user) {
        return next(new Error('The account for this token no longer exists.'))
      }
      socket.data.user = user
      return next()
    } catch {
      return next(new Error('Unable to authenticate socket connection.'))
    }
  })

  io.on('connection', (socket) => {
    const user = socket.data.user
    const userId = user._id.toString()
    const userRoom = `user:${userId}`
    socket.join(userRoom)

    socket.on('conversation:join', async (data, ack) => {
      try {
        const conversationId = data?.conversationId
        const conversation = await assertConversationParticipant(conversationId, user._id)
        await socket.join(`conversation:${conversation._id.toString()}`)
        respondAck(ack, { success: true, conversationId: conversation._id.toString() })
      } catch (error) {
        handleSocketError(ack, error, 'Unable to join conversation.')
      }
    })

    socket.on('conversation:leave', async (data, ack) => {
      const conversationId = typeof data?.conversationId === 'string' ? data.conversationId : ''
      if (conversationId) {
        await socket.leave(`conversation:${conversationId}`)
      }
      respondAck(ack, { success: true })
    })

    socket.on('message:send', async (data, ack) => {
      try {
        const { message, conversation, receiverId, duplicate } = await createMessageInConversation({
          conversationId: data?.conversationId,
          senderId: user._id,
          text: data?.text,
          clientMessageId: data?.clientMessageId,
        })

        const conversationId = conversation._id.toString()
        if (!duplicate) {
          io.to(userRoom).to(`user:${receiverId}`).emit('message:new', {
            conversationId,
            message,
          })
          io.to(userRoom).to(`user:${receiverId}`).emit('conversation:updated', {
            conversationId,
            lastMessage: message,
          })
        }

        respondAck(ack, { success: true, message, duplicate })
      } catch (error) {
        handleSocketError(ack, error, 'Unable to send message right now.')
      }
    })

    socket.on('message:read', async (data, ack) => {
      try {
        const { message, wasUnread } = await markMessageAsRead({
          messageId: data?.messageId,
          readerId: user._id,
        })

        if (wasUnread) {
          io.to(`user:${message.sender.toString()}`).emit('message:read', {
            conversationId: message.conversation.toString(),
            messageId: message._id.toString(),
            readerId: userId,
          })
        }

        respondAck(ack, { success: true, message })
      } catch (error) {
        handleSocketError(ack, error, 'Unable to mark message as read.')
      }
    })

    socket.on('conversation:read', async (data, ack) => {
      try {
        const { conversation, modifiedCount } = await markConversationMessagesAsRead({
          conversationId: data?.conversationId,
          readerId: user._id,
        })

        if (modifiedCount > 0) {
          const otherParticipant = conversation.participants.find((id) => !id.equals(user._id))
          if (otherParticipant) {
            io.to(`user:${otherParticipant.toString()}`).emit('conversation:read', {
              conversationId: conversation._id.toString(),
              readerId: userId,
              modifiedCount,
            })
          }
        }

        respondAck(ack, { success: true, modifiedCount })
      } catch (error) {
        handleSocketError(ack, error, 'Unable to mark conversation as read.')
      }
    })
  })

  return io
}

export default initSocketServer
