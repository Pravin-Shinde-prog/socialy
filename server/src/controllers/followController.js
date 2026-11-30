import mongoose from 'mongoose'
import FollowRequest from '../models/FollowRequest.js'
import Notification from '../models/Notification.js'
import User from '../models/User.js'
import { createNotification } from '../utils/createNotification.js'

const userIdPattern = /^[a-f\d]{24}$/i

function validateFollowTarget(request, response) {
  if (!request.user) {
    response.status(401).json({ success: false, message: 'Authentication is required.' })
    return false
  }
  if (!userIdPattern.test(request.params.userId ?? '')) {
    response.status(400).json({ success: false, message: 'A valid user ID is required.' })
    return false
  }
  if (request.user._id.toString() === request.params.userId.toLowerCase()) {
    response.status(400).json({ success: false, message: 'You cannot follow yourself.' })
    return false
  }
  return true
}

async function finishTransaction(session) {
  await session.endSession().catch(() => {})
}

export async function followUser(request, response) {
  if (!validateFollowTarget(request, response)) return

  const currentUserId = request.user._id
  const targetUserId = new mongoose.Types.ObjectId(request.params.userId)
  let session
  let result

  try {
    session = await mongoose.startSession()
    await session.withTransaction(async () => {
      result = undefined
      const currentUser = await User.findById(currentUserId).select('_id following blockedUsers').session(session)
      if (!currentUser) { result = { kind: 'current_missing' }; return }

      const targetUser = await User.findById(targetUserId).select('_id isPrivate blockedUsers').session(session)
      if (!targetUser) { result = { kind: 'target_missing' }; return }

      const isBlocked = (currentUser.blockedUsers ?? []).some((id) => id.equals(targetUserId))
        || (targetUser.blockedUsers ?? []).some((id) => id.equals(currentUserId))
      if (isBlocked) {
        result = { kind: 'blocked' }
        return
      }

      const alreadyFollowing = currentUser.following.some((id) => id.equals(targetUserId))
      if (targetUser.isPrivate && !alreadyFollowing) {
        result = { kind: 'private' }
        return
      }

      const currentUpdate = await User.updateOne(
        { _id: currentUserId },
        { $addToSet: { following: targetUserId } },
        { session },
      )
      const targetUpdate = await User.updateOne(
        { _id: targetUserId },
        { $addToSet: { followers: currentUserId } },
        { session },
      )
      if (currentUpdate.matchedCount !== 1 || targetUpdate.matchedCount !== 1) {
        throw new Error('Follow relationship could not be updated atomically.')
      }
      result = { kind: 'success', alreadyFollowing }
    })

    if (result?.kind === 'current_missing') {
      return response.status(401).json({ success: false, message: 'The authenticated account no longer exists.' })
    }
    if (result?.kind === 'target_missing') {
      return response.status(404).json({ success: false, message: 'User not found.' })
    }
    if (result?.kind === 'blocked') {
      return response.status(403).json({ success: false, message: 'Follow is unavailable while either account is blocked.', isFollowing: false })
    }
    if (result?.kind === 'private') {
      return response.status(501).json({ success: false, message: 'Follow requests for private accounts are not implemented yet.', isFollowing: false })
    }

    if (!result.alreadyFollowing) {
      await createNotification({
        recipientId: targetUserId,
        senderId: currentUserId,
        type: 'follow',
        message: 'started following you',
        eventKey: `follow:${targetUserId.toString()}:${currentUserId.toString()}`,
      })
    }

    return response.status(200).json({
      success: true,
      message: result.alreadyFollowing ? 'You are already following this user.' : 'User followed successfully.',
      userId: targetUserId.toString(),
      isFollowing: true,
      alreadyFollowing: result.alreadyFollowing,
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to update follow relationship right now.' })
  } finally {
    if (session) await finishTransaction(session)
  }
}

export async function sendFollowRequest(request, response) {
  if (!validateFollowTarget(request, response)) return

  const senderId = request.user._id
  const recipientId = new mongoose.Types.ObjectId(request.params.userId)

  try {
    const [sender, recipient] = await Promise.all([
      User.findById(senderId).select('_id following blockedUsers'),
      User.findById(recipientId).select('_id isPrivate followers blockedUsers'),
    ])

    if (!sender) {
      return response.status(401).json({ success: false, message: 'The authenticated account no longer exists.' })
    }
    if (!recipient) {
      return response.status(404).json({ success: false, message: 'User not found.' })
    }

    const blocked = (sender.blockedUsers ?? []).some((id) => id.equals(recipientId))
      || (recipient.blockedUsers ?? []).some((id) => id.equals(senderId))
    if (blocked) {
      return response.status(403).json({ success: false, message: 'Follow requests are unavailable while either account is blocked.' })
    }

    if (!recipient.isPrivate) {
      return response.status(400).json({ success: false, message: 'This account is public. Use the follow endpoint directly.' })
    }

    const alreadyFollowing = (sender.following ?? []).some((id) => id.equals(recipientId))
      || (recipient.followers ?? []).some((id) => id.equals(senderId))
    if (alreadyFollowing) {
      return response.status(400).json({ success: false, message: 'You are already following this user.' })
    }

    const existing = await FollowRequest.findOne({
      sender: senderId,
      recipient: recipientId,
      status: 'pending',
    })
    if (existing) {
      return response.status(409).json({ success: false, message: 'Follow request already sent.' })
    }

    const followRequest = await FollowRequest.create({
      sender: senderId,
      recipient: recipientId,
      status: 'pending',
    })

    await createNotification({
      recipientId,
      senderId,
      type: 'follow_request',
      message: 'requested to follow you',
      eventKey: `follow_request:${recipientId.toString()}:${senderId.toString()}`,
    })

    return response.status(201).json({
      success: true,
      requested: true,
      request: followRequest,
    })
  } catch (error) {
    if (error?.code === 11000) {
      return response.status(409).json({ success: false, message: 'Follow request already sent.' })
    }
    return response.status(500).json({ success: false, message: 'Unable to send follow request right now.' })
  }
}

export async function getIncomingFollowRequests(request, response) {
  if (!request.user) {
    return response.status(401).json({ success: false, message: 'Authentication is required.' })
  }

  try {
    const blockedSet = new Set((request.user.blockedUsers ?? []).map((id) => id.toString()))
    const requests = await FollowRequest.find({
      recipient: request.user._id,
      status: 'pending',
    })
      .sort({ createdAt: -1, _id: -1 })
      .populate('sender', 'username fullName profilePicture')
      .exec()

    const visibleRequests = requests.filter((entry) => {
      const senderId = entry.sender?._id ? entry.sender._id.toString() : entry.sender?.toString()
      return Boolean(entry.sender && senderId && !blockedSet.has(senderId))
    })

    return response.status(200).json({
      success: true,
      requests: visibleRequests,
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to load follow requests right now.' })
  }
}

export async function acceptFollowRequest(request, response) {
  if (!request.user) {
    return response.status(401).json({ success: false, message: 'Authentication is required.' })
  }
  const { requestId } = request.params
  if (!userIdPattern.test(requestId ?? '')) {
    return response.status(400).json({ success: false, message: 'A valid follow request ID is required.' })
  }

  let session
  let result
  try {
    session = await mongoose.startSession()
    await session.withTransaction(async () => {
      result = undefined
      const followReq = await FollowRequest.findById(requestId).session(session)
      if (!followReq) { result = { kind: 'missing' }; return }
      if (!followReq.recipient.equals(request.user._id)) { result = { kind: 'forbidden' }; return }
      if (followReq.status !== 'pending') { result = { kind: 'not_pending' }; return }

      const [sender, recipient] = await Promise.all([
        User.findById(followReq.sender).select('_id blockedUsers').session(session),
        User.findById(followReq.recipient).select('_id blockedUsers').session(session),
      ])
      if (!sender || !recipient) { result = { kind: 'missing' }; return }

      const blocked = (sender.blockedUsers ?? []).some((id) => id.equals(recipient._id))
        || (recipient.blockedUsers ?? []).some((id) => id.equals(sender._id))
      if (blocked) { result = { kind: 'blocked' }; return }

      followReq.status = 'accepted'
      await followReq.save({ session })
      await User.updateOne({ _id: sender._id }, { $addToSet: { following: recipient._id } }, { session })
      await User.updateOne({ _id: recipient._id }, { $addToSet: { followers: sender._id } }, { session })

      result = { kind: 'success', followReq }
    })

    if (result?.kind === 'missing') {
      return response.status(404).json({ success: false, message: 'Follow request not found.' })
    }
    if (result?.kind === 'forbidden') {
      return response.status(403).json({ success: false, message: 'You can respond only to your own follow requests.' })
    }
    if (result?.kind === 'not_pending') {
      return response.status(400).json({ success: false, message: 'This follow request has already been processed.' })
    }
    if (result?.kind === 'blocked') {
      return response.status(403).json({ success: false, message: 'Cannot accept follow request while either account is blocked.' })
    }

    const followReq = result.followReq
    await Notification.deleteOne({
      recipient: request.user._id,
      eventKey: `follow_request:${request.user._id.toString()}:${followReq.sender.toString()}`,
    }).catch(() => {})

    await createNotification({
      recipientId: followReq.sender,
      senderId: request.user._id,
      type: 'follow_request_accepted',
      message: 'accepted your follow request',
      eventKey: `follow_request_accepted:${followReq._id.toString()}`,
    })

    return response.status(200).json({
      success: true,
      request: followReq,
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to accept follow request right now.' })
  } finally {
    if (session) await finishTransaction(session)
  }
}

export async function rejectFollowRequest(request, response) {
  if (!request.user) {
    return response.status(401).json({ success: false, message: 'Authentication is required.' })
  }
  const { requestId } = request.params
  if (!userIdPattern.test(requestId ?? '')) {
    return response.status(400).json({ success: false, message: 'A valid follow request ID is required.' })
  }

  try {
    const followReq = await FollowRequest.findById(requestId)
    if (!followReq) {
      return response.status(404).json({ success: false, message: 'Follow request not found.' })
    }
    if (!followReq.recipient.equals(request.user._id)) {
      return response.status(403).json({ success: false, message: 'You can respond only to your own follow requests.' })
    }
    if (followReq.status !== 'pending') {
      return response.status(400).json({ success: false, message: 'This follow request has already been processed.' })
    }

    followReq.status = 'rejected'
    await followReq.save()

    await Notification.deleteOne({
      recipient: request.user._id,
      eventKey: `follow_request:${request.user._id.toString()}:${followReq.sender.toString()}`,
    }).catch(() => {})

    return response.status(200).json({
      success: true,
      request: followReq,
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to reject follow request right now.' })
  }
}

export async function cancelFollowRequest(request, response) {
  if (!validateFollowTarget(request, response)) return

  const senderId = request.user._id
  const recipientId = new mongoose.Types.ObjectId(request.params.userId)

  try {
    const deleted = await FollowRequest.findOneAndDelete({
      sender: senderId,
      recipient: recipientId,
      status: 'pending',
    })

    await Notification.deleteOne({
      recipient: recipientId,
      eventKey: `follow_request:${recipientId.toString()}:${senderId.toString()}`,
    }).catch(() => {})

    return response.status(200).json({
      success: true,
      requested: false,
      cancelled: Boolean(deleted),
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to cancel follow request right now.' })
  }
}

export async function unfollowUser(request, response) {
  if (!validateFollowTarget(request, response)) return

  const currentUserId = request.user._id
  const targetUserId = new mongoose.Types.ObjectId(request.params.userId)
  let session
  let result

  try {
    session = await mongoose.startSession()
    await session.withTransaction(async () => {
      result = undefined
      const currentUser = await User.findById(currentUserId).select('_id following').session(session)
      if (!currentUser) { result = { kind: 'current_missing' }; return }

      const targetUser = await User.findById(targetUserId).select('_id').session(session)
      if (!targetUser) { result = { kind: 'target_missing' }; return }

      const wasFollowing = currentUser.following.some((id) => id.equals(targetUserId))
      const currentUpdate = await User.updateOne(
        { _id: currentUserId },
        { $pull: { following: targetUserId } },
        { session },
      )
      const targetUpdate = await User.updateOne(
        { _id: targetUserId },
        { $pull: { followers: currentUserId } },
        { session },
      )
      if (currentUpdate.matchedCount !== 1 || targetUpdate.matchedCount !== 1) {
        throw new Error('Follow relationship could not be updated atomically.')
      }
      result = { kind: 'success', wasFollowing }
    })

    if (result?.kind === 'current_missing') {
      return response.status(401).json({ success: false, message: 'The authenticated account no longer exists.' })
    }
    if (result?.kind === 'target_missing') {
      return response.status(404).json({ success: false, message: 'User not found.' })
    }
    if (result?.kind === 'blocked') {
      return response.status(403).json({ success: false, message: 'Follow is unavailable while either account is blocked.', isFollowing: false })
    }

    return response.status(200).json({
      success: true,
      message: result.wasFollowing ? 'User unfollowed successfully.' : 'You were not following this user.',
      userId: targetUserId.toString(),
      isFollowing: false,
      alreadyUnfollowed: !result.wasFollowing,
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to update follow relationship right now.' })
  } finally {
    if (session) await finishTransaction(session)
  }
}
