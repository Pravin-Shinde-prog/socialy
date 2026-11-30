import { Router } from 'express'
import {
  createOrGetConversation,
  getConversationMessages,
  getConversations,
  getUnreadMessageCount,
  markMessageRead,
} from '../controllers/messageController.js'
import { authMiddleware } from '../middleware/authMiddleware.js'

const messageRoutes = Router()

messageRoutes.use(authMiddleware)
messageRoutes.get('/conversations', getConversations)
messageRoutes.post('/conversations', createOrGetConversation)
messageRoutes.get('/conversations/:conversationId/messages', getConversationMessages)
messageRoutes.get('/messages/unread-count', getUnreadMessageCount)
messageRoutes.patch('/messages/:messageId/read', markMessageRead)

export default messageRoutes
