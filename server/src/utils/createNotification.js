import Notification from '../models/Notification.js'
import User from '../models/User.js'

/**
 * Create a notification safely without breaking the primary social action.
 * Skips self-notifications, respects recipient preferences, and deduplicates using (recipient, eventKey).
 */
export async function createNotification({
  recipientId,
  senderId,
  type,
  postId = null,
  message = '',
  commentText = '',
  eventKey,
}) {
  if (!recipientId || !senderId || !type || !eventKey) return
  if (recipientId.toString() === senderId.toString()) return

  try {
    const recipient = await User.findById(recipientId)
      .select('notifyLikes notifyComments notifyFollows')
      .lean()
    if (recipient) {
      if (type === 'like' && recipient.notifyLikes === false) return
      if (type === 'comment' && recipient.notifyComments === false) return
      if (['follow', 'follow_request', 'follow_request_accepted'].includes(type) && recipient.notifyFollows === false) return
    }

    await Notification.updateOne(
      { recipient: recipientId, eventKey },
      {
        $setOnInsert: {
          recipient: recipientId,
          sender: senderId,
          type,
          post: postId,
          message: typeof message === 'string' ? message.trim() : '',
          commentText: typeof commentText === 'string' ? commentText.trim().slice(0, 1000) : '',
          eventKey,
          isRead: false,
        },
      },
      { upsert: true },
    )
  } catch (error) {
    // Ignore duplicate key races and never fail the primary follow/like/comment request.
    if (error?.code !== 11000) {
      console.error('Notification creation failed:', error instanceof Error ? error.message : 'Unknown error')
    }
  }
}

export default createNotification
