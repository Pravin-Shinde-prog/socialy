import mongoose from 'mongoose'
import Story from '../models/Story.js'
import User from '../models/User.js'

const STORY_TTL_MS = 24 * 60 * 60 * 1000
const ownerProjection = 'username profilePicture fullName'
const viewerProjection = 'username profilePicture'

function validImageUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false
  try {
    const url = new URL(value.trim())
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

function validateObjectId(value, label) {
  if (!mongoose.isValidObjectId(value)) {
    return { error: { success: false, message: `${label} is invalid.` } }
  }
  return { value }
}

function serializeStory(story, viewerId) {
  const ownerId = story.user?._id ? story.user._id.toString() : story.user.toString()
  const isOwner = ownerId === viewerId.toString()
  const viewers = Array.isArray(story.viewers) ? story.viewers : []
  const viewedByMe = viewers.some((entry) => {
    const id = entry?._id ? entry._id.toString() : entry.toString()
    return id === viewerId.toString()
  })

  return {
    _id: story._id,
    user: story.user,
    imageUrl: story.imageUrl,
    viewerCount: viewers.length,
    viewedByMe,
    ...(isOwner ? { viewers } : {}),
    expiresAt: story.expiresAt,
    createdAt: story.createdAt,
    updatedAt: story.updatedAt,
  }
}

export async function createStory(request, response) {
  const body = request.body
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return response.status(400).json({ success: false, message: 'A story details object is required.' })
  }
  if (Object.keys(body).some((field) => field !== 'imageUrl')) {
    return response.status(400).json({ success: false, message: 'Only imageUrl may be provided.' })
  }
  if (!validImageUrl(body.imageUrl)) {
    return response.status(400).json({ success: false, message: 'A valid HTTP or HTTPS imageUrl is required.' })
  }

  try {
    const story = new Story({
      user: request.user._id,
      imageUrl: body.imageUrl.trim(),
      expiresAt: new Date(Date.now() + STORY_TTL_MS),
    })
    await story.save()
    await story.populate('user', ownerProjection)

    return response.status(201).json({
      success: true,
      story: serializeStory(story, request.user._id),
    })
  } catch (error) {
    if (error?.name === 'ValidationError') {
      return response.status(400).json({ success: false, message: 'Story details are invalid.' })
    }
    return response.status(500).json({ success: false, message: 'Unable to create story right now.' })
  }
}

export async function getStories(request, response) {
  try {
    const followingIds = Array.isArray(request.user.following) ? request.user.following : []
    const visibleUserIds = [request.user._id, ...followingIds]
    const now = new Date()

    const stories = await Story.find({
      user: { $in: visibleUserIds },
      expiresAt: { $gt: now },
    })
      .sort({ createdAt: -1, _id: -1 })
      .populate('user', ownerProjection)
      .populate('viewers', viewerProjection)
      .exec()

    return response.status(200).json({
      success: true,
      stories: stories.map((story) => serializeStory(story, request.user._id)),
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to fetch stories right now.' })
  }
}

export async function getUserStories(request, response) {
  const id = validateObjectId(request.params.userId, 'User ID')
  if (id.error) return response.status(400).json(id.error)

  try {
    const targetUser = await User.findById(id.value).select('_id isPrivate')
    if (!targetUser) {
      return response.status(404).json({ success: false, message: 'User not found.' })
    }

    const isSelf = targetUser._id.equals(request.user._id)
    const isFollowing = Array.isArray(request.user.following)
      && request.user.following.some((followedId) => followedId.equals(targetUser._id))

    if (targetUser.isPrivate && !isSelf && !isFollowing) {
      return response.status(403).json({ success: false, message: 'This account is private.' })
    }

    const stories = await Story.find({
      user: targetUser._id,
      expiresAt: { $gt: new Date() },
    })
      .sort({ createdAt: -1, _id: -1 })
      .populate('user', ownerProjection)
      .populate('viewers', viewerProjection)
      .exec()

    return response.status(200).json({
      success: true,
      stories: stories.map((story) => serializeStory(story, request.user._id)),
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to fetch user stories right now.' })
  }
}

export async function viewStory(request, response) {
  const id = validateObjectId(request.params.storyId, 'Story ID')
  if (id.error) return response.status(400).json(id.error)

  try {
    const story = await Story.findOne({
      _id: id.value,
      expiresAt: { $gt: new Date() },
    }).populate('user', '_id isPrivate')

    if (!story) {
      return response.status(404).json({ success: false, message: 'Story not found or expired.' })
    }

    const ownerId = story.user?._id ?? story.user
    const isSelf = ownerId.equals(request.user._id)
    const isFollowing = Array.isArray(request.user.following)
      && request.user.following.some((followedId) => followedId.equals(ownerId))

    if (story.user?.isPrivate && !isSelf && !isFollowing) {
      return response.status(403).json({ success: false, message: 'This account is private.' })
    }

    const updated = await Story.findByIdAndUpdate(
      story._id,
      { $addToSet: { viewers: request.user._id } },
      { new: true, projection: 'viewers' },
    ).lean()

    const viewerCount = [...new Set((updated?.viewers ?? []).map((entry) => entry.toString()))].length
    return response.status(200).json({
      success: true,
      storyId: story._id.toString(),
      viewerCount,
      viewed: true,
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to record story view right now.' })
  }
}

export async function deleteStory(request, response) {
  const id = validateObjectId(request.params.storyId, 'Story ID')
  if (id.error) return response.status(400).json(id.error)

  try {
    const story = await Story.findById(id.value)
    if (!story) {
      return response.status(404).json({ success: false, message: 'Story not found.' })
    }
    if (!story.user.equals(request.user._id)) {
      return response.status(403).json({ success: false, message: 'You can delete only your own stories.' })
    }

    await story.deleteOne()
    return response.status(200).json({ success: true, message: 'Story deleted.' })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to delete story right now.' })
  }
}
