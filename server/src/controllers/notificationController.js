import mongoose from 'mongoose'
import Notification from '../models/Notification.js'

const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 20
const MAX_LIMIT = 100
const senderProjection = 'username profilePicture fullName'
const postProjection = 'imageUrl caption'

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

export async function getNotifications(request, response) {
  const pagination = parsePagination(request.query)
  if (pagination.error) {
    return response.status(400).json({ success: false, message: pagination.error })
  }

  const { page, limit } = pagination.value
  const filter = { recipient: request.user._id }

  try {
    const [notifications, total, unreadCount] = await Promise.all([
      Notification.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('sender', senderProjection)
        .populate('post', postProjection)
        .exec(),
      Notification.countDocuments(filter),
      Notification.countDocuments({ recipient: request.user._id, isRead: false }),
    ])

    return response.status(200).json({
      success: true,
      notifications,
      unreadCount,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to fetch notifications right now.' })
  }
}

export async function getUnreadNotificationCount(request, response) {
  try {
    const unreadCount = await Notification.countDocuments({
      recipient: request.user._id,
      isRead: false,
    })

    return response.status(200).json({
      success: true,
      unreadCount,
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to fetch unread notification count right now.' })
  }
}

export async function markNotificationRead(request, response) {
  const { notificationId } = request.params
  if (!mongoose.isValidObjectId(notificationId)) {
    return response.status(400).json({ success: false, message: 'Notification ID is invalid.' })
  }

  try {
    const notification = await Notification.findById(notificationId)
    if (!notification) {
      return response.status(404).json({ success: false, message: 'Notification not found.' })
    }
    if (!notification.recipient.equals(request.user._id)) {
      return response.status(403).json({ success: false, message: 'You can update only your own notifications.' })
    }

    if (!notification.isRead) {
      notification.isRead = true
      await notification.save()
    }

    return response.status(200).json({
      success: true,
      notification,
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to update notification right now.' })
  }
}

export async function markAllNotificationsRead(request, response) {
  try {
    const result = await Notification.updateMany(
      { recipient: request.user._id, isRead: false },
      { $set: { isRead: true } },
    )

    return response.status(200).json({
      success: true,
      modifiedCount: result.modifiedCount ?? 0,
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to mark notifications as read right now.' })
  }
}
