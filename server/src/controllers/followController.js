import mongoose from 'mongoose'
import User from '../models/User.js'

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
      const currentUser = await User.findById(currentUserId).select('_id following').session(session)
      if (!currentUser) { result = { kind: 'current_missing' }; return }

      const targetUser = await User.findById(targetUserId).select('_id isPrivate').session(session)
      if (!targetUser) { result = { kind: 'target_missing' }; return }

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
    if (result?.kind === 'private') {
      return response.status(501).json({ success: false, message: 'Follow requests for private accounts are not implemented yet.', isFollowing: false })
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
