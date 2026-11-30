import { Router } from 'express'
import {
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from '../controllers/notificationController.js'
import { authMiddleware } from '../middleware/authMiddleware.js'

const notificationRoutes = Router()

notificationRoutes.use(authMiddleware)
notificationRoutes.get('/', getNotifications)
notificationRoutes.get('/unread-count', getUnreadNotificationCount)
notificationRoutes.patch('/read-all', markAllNotificationsRead)
notificationRoutes.patch('/:notificationId/read', markNotificationRead)

export default notificationRoutes
