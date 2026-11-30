import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'
import Conversation from '../models/Conversation.js'
import FollowRequest from '../models/FollowRequest.js'
import Message from '../models/Message.js'
import Notification from '../models/Notification.js'
import Post from '../models/Post.js'
import Report from '../models/Report.js'
import SavedPost from '../models/SavedPost.js'
import Story from '../models/Story.js'
import User from '../models/User.js'

const preferenceFields = new Set([
  'isPrivate',
  'whoCanMessage',
  'activityVisibility',
  'notifyLikes',
  'notifyComments',
  'notifyFollows',
  'theme',
])
const editableFields = new Set(['fullName', 'username', 'bio', 'profilePicture', ...preferenceFields])
const audienceValues = new Set(['everyone', 'following', 'nobody'])
const themeValues = new Set(['light', 'dark'])
const passwordPattern = /(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}/
const usernamePattern = /^[a-z0-9._]{3,24}$/
const DEFAULT_SEARCH_PAGE = 1
const DEFAULT_SEARCH_LIMIT = 10
const MAX_SEARCH_LIMIT = 100
const MAX_SEARCH_LENGTH = 100

function parseSearchPagination(query) {
  const parseValue = (value, fallback, name, maximum = Number.MAX_SAFE_INTEGER) => {
    if (value === undefined) return { value: fallback }
    if (typeof value !== 'string' || !/^\d+$/.test(value)) {
      return { error: `${name} must be a positive integer.` }
    }
    const parsed = Number(value)
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) {
      return { error: `${name} must be a positive integer${maximum < Number.MAX_SAFE_INTEGER ? ` no greater than ${maximum}` : ''}.` }
    }
    return { value: parsed }
  }

  const page = parseValue(query.page, DEFAULT_SEARCH_PAGE, 'page')
  if (page.error) return page
  const limit = parseValue(query.limit, DEFAULT_SEARCH_LIMIT, 'limit', MAX_SEARCH_LIMIT)
  if (limit.error) return limit
  return { value: { page: page.value, limit: limit.value } }
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export async function searchUsers(request, response) {
  const { q } = request.query
  if (q !== undefined && typeof q !== 'string') {
    return response.status(400).json({ success: false, message: 'Search query must be a single string.' })
  }

  const keyword = (q ?? '').trim()
  if (keyword.length > MAX_SEARCH_LENGTH) {
    return response.status(400).json({ success: false, message: `Search query cannot exceed ${MAX_SEARCH_LENGTH} characters.` })
  }

  const pagination = parseSearchPagination(request.query)
  if (pagination.error) {
    return response.status(400).json({ success: false, message: pagination.error })
  }

  if (!keyword) {
    const { page, limit } = pagination.value
    return response.status(200).json({
      success: true,
      users: [],
      pagination: { page, limit, total: 0, totalPages: 0 },
    })
  }

  const { page, limit } = pagination.value
  const expression = new RegExp(escapeRegex(keyword), 'i')
  const filter = {
    _id: { $ne: request.user._id },
    $or: [{ username: expression }, { fullName: expression }],
  }

  try {
    const [users, total] = await Promise.all([
      User.find(filter)
        .select('fullName username profilePicture bio isPrivate')
        .sort({ username: 1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      User.countDocuments(filter),
    ])

    return response.status(200).json({
      success: true,
      users: users.map((user) => ({
        id: user._id.toString(),
        fullName: user.fullName,
        username: user.username,
        profilePicture: user.profilePicture,
        bio: user.bio,
        isPrivate: user.isPrivate,
      })),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to search users right now.' })
  }
}

export async function updateMe(request, response) {
  const user = request.user
  if (!user) {
    return response.status(401).json({ success: false, message: 'Authentication is required.' })
  }

  const updates = request.body
  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
    return response.status(400).json({ success: false, message: 'A profile update object is required.' })
  }

  const fields = Object.keys(updates)
  if (fields.length === 0 || fields.some((field) => !editableFields.has(field))) {
    return response.status(400).json({ success: false, message: 'Request contains no editable fields or includes unsupported fields.' })
  }

  const normalized = {}
  for (const field of fields) {
    const value = updates[field]
    if (field === 'fullName') {
      if (typeof value !== 'string' || !value.trim()) {
        return response.status(400).json({ success: false, message: 'Full name must be a non-empty string.' })
      }
      normalized.fullName = value.trim()
    } else if (field === 'username') {
      if (typeof value !== 'string') {
        return response.status(400).json({ success: false, message: 'Username must be a string.' })
      }
      normalized.username = value.trim().toLowerCase()
      if (!usernamePattern.test(normalized.username)) {
        return response.status(400).json({ success: false, message: 'Username must be 3–24 characters using letters, numbers, periods, or underscores.' })
      }
    } else if (field === 'bio') {
      if (typeof value !== 'string') {
        return response.status(400).json({ success: false, message: 'Bio must be a string.' })
      }
      normalized.bio = value.trim()
      if (normalized.bio.length > 150) {
        return response.status(400).json({ success: false, message: 'Bio cannot exceed 150 characters.' })
      }
    } else if (field === 'profilePicture') {
      if (typeof value !== 'string') {
        return response.status(400).json({ success: false, message: 'Profile picture must be a string.' })
      }
      normalized.profilePicture = value.trim()
    } else if (field === 'isPrivate') {
      if (typeof value !== 'boolean') {
        return response.status(400).json({ success: false, message: 'isPrivate must be a boolean.' })
      }
      normalized.isPrivate = value
    } else if (field === 'whoCanMessage') {
      if (typeof value !== 'string' || !audienceValues.has(value)) {
        return response.status(400).json({ success: false, message: 'whoCanMessage must be everyone, following, or nobody.' })
      }
      normalized.whoCanMessage = value
    } else if (field === 'activityVisibility') {
      if (typeof value !== 'string' || !audienceValues.has(value)) {
        return response.status(400).json({ success: false, message: 'activityVisibility must be everyone, following, or nobody.' })
      }
      normalized.activityVisibility = value
    } else if (field === 'notifyLikes' || field === 'notifyComments' || field === 'notifyFollows') {
      if (typeof value !== 'boolean') {
        return response.status(400).json({ success: false, message: `${field} must be a boolean.` })
      }
      normalized[field] = value
    } else if (field === 'theme') {
      if (typeof value !== 'string' || !themeValues.has(value)) {
        return response.status(400).json({ success: false, message: 'theme must be light or dark.' })
      }
      normalized.theme = value
    }
  }

  try {
    if (normalized.username && normalized.username !== user.username) {
      const existingUser = await User.findOne({ username: normalized.username }).select('_id')
      if (existingUser && !existingUser._id.equals(user._id)) {
        return response.status(409).json({ success: false, message: 'That username is already taken.' })
      }
    }

    Object.assign(user, normalized)
    await user.save()

    return response.status(200).json({
      success: true,
      message: 'Profile updated successfully.',
      user: {
        id: user._id.toString(),
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        profilePicture: user.profilePicture,
        bio: user.bio,
        followers: user.followers.map((followerId) => followerId.toString()),
        following: user.following.map((followingId) => followingId.toString()),
        isPrivate: user.isPrivate,
        whoCanMessage: user.whoCanMessage ?? 'everyone',
        activityVisibility: user.activityVisibility ?? 'everyone',
        notifyLikes: user.notifyLikes !== false,
        notifyComments: user.notifyComments !== false,
        notifyFollows: user.notifyFollows !== false,
        theme: user.theme === 'dark' ? 'dark' : 'light',
        blockedUsers: (user.blockedUsers ?? []).map((blockedId) => blockedId.toString()),
      },
    })
  } catch (error) {
    if (error?.code === 11000) {
      return response.status(409).json({ success: false, message: 'That username is already taken.' })
    }
    if (error?.name === 'ValidationError') {
      return response.status(400).json({ success: false, message: 'Profile updates are invalid.' })
    }
    return response.status(500).json({ success: false, message: 'Unable to update profile right now.' })
  }
}

export async function getUserProfile(request, response) {
  const { userId } = request.params
  if (!mongoose.isValidObjectId(userId)) {
    return response.status(400).json({ success: false, message: 'User ID is invalid.' })
  }

  try {
    const targetUser = await User.findById(userId)
      .select('fullName username bio profilePicture isPrivate followers following blockedUsers')
      .lean()

    if (!targetUser) {
      return response.status(404).json({ success: false, message: 'User not found.' })
    }

    const requesterId = request.user._id
    const requesterBlocked = Array.isArray(request.user.blockedUsers)
      && request.user.blockedUsers.some((id) => id.equals(targetUser._id))
    const targetBlockedRequester = Array.isArray(targetUser.blockedUsers)
      && targetUser.blockedUsers.some((id) => id.equals(requesterId))

    if (requesterBlocked || targetBlockedRequester) {
      return response.status(403).json({ success: false, message: 'This profile is unavailable.' })
    }

    const followers = Array.isArray(targetUser.followers) ? targetUser.followers : []
    const following = Array.isArray(targetUser.following) ? targetUser.following : []
    const isOwner = targetUser._id.equals(requesterId)
    const isFollowing = followers.some((followerId) => followerId.equals(requesterId))
    const canViewDetails = !targetUser.isPrivate || isOwner || isFollowing
    const hasPendingFollowRequest = !isOwner && !isFollowing && targetUser.isPrivate
      ? Boolean(await FollowRequest.exists({ sender: requesterId, recipient: targetUser._id, status: 'pending' }))
      : false

    return response.status(200).json({
      success: true,
      user: {
        id: targetUser._id.toString(),
        username: targetUser.username,
        fullName: targetUser.fullName,
        bio: targetUser.bio ?? '',
        profilePicture: targetUser.profilePicture ?? '',
        isPrivate: targetUser.isPrivate === true,
        followerCount: followers.length,
        followingCount: following.length,
        isFollowing,
        hasPendingFollowRequest,
        canViewPosts: canViewDetails,
      },
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to load user profile right now.' })
  }
}

export async function getUserConnections(request, response) {
  const { userId } = request.params
  if (!mongoose.isValidObjectId(userId)) {
    return response.status(400).json({ success: false, message: 'User ID is invalid.' })
  }

  const type = request.query?.type
  if (type !== 'followers' && type !== 'following') {
    return response.status(400).json({ success: false, message: 'type must be followers or following.' })
  }

  try {
    const targetUser = await User.findById(userId)
      .select(`_id isPrivate followers blockedUsers ${type}`)
      .populate(type, 'username fullName profilePicture')
      .lean()

    if (!targetUser) {
      return response.status(404).json({ success: false, message: 'User not found.' })
    }

    const requesterId = request.user._id
    const requesterBlocked = Array.isArray(request.user.blockedUsers)
      && request.user.blockedUsers.some((id) => id.equals(targetUser._id))
    const targetBlockedRequester = Array.isArray(targetUser.blockedUsers)
      && targetUser.blockedUsers.some((id) => id.equals(requesterId))

    if (requesterBlocked || targetBlockedRequester) {
      return response.status(403).json({ success: false, message: 'This profile is unavailable.' })
    }

    const isOwner = targetUser._id.equals(requesterId)
    const isFollower = Array.isArray(targetUser.followers)
      && targetUser.followers.some((entry) => (entry?._id ?? entry).equals(requesterId))
    if (targetUser.isPrivate && !isOwner && !isFollower) {
      return response.status(403).json({ success: false, message: 'This account is private.' })
    }

    const blockedSet = new Set((request.user.blockedUsers ?? []).map((id) => id.toString()))
    const list = (Array.isArray(targetUser[type]) ? targetUser[type] : [])
      .filter((entry) => entry && entry._id && !blockedSet.has(entry._id.toString()))
      .map((entry) => ({
        id: entry._id.toString(),
        username: entry.username,
        fullName: entry.fullName,
        profilePicture: entry.profilePicture ?? '',
      }))

    return response.status(200).json({
      success: true,
      type,
      users: list,
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to load connections right now.' })
  }
}

export async function blockUser(request, response) {
  const { userId } = request.params
  if (!mongoose.isValidObjectId(userId)) {
    return response.status(400).json({ success: false, message: 'User ID is invalid.' })
  }

  const requesterId = request.user._id
  if (requesterId.toString() === userId.toLowerCase()) {
    return response.status(400).json({ success: false, message: 'You cannot block yourself.' })
  }

  try {
    const targetUser = await User.findById(userId).select('_id')
    if (!targetUser) {
      return response.status(404).json({ success: false, message: 'User not found.' })
    }

    const [updatedRequester] = await Promise.all([
      User.findByIdAndUpdate(
        requesterId,
        {
          $addToSet: { blockedUsers: targetUser._id },
          $pull: { following: targetUser._id, followers: targetUser._id },
        },
        { new: true, projection: 'blockedUsers following followers' },
      ).lean(),
      User.updateOne(
        { _id: targetUser._id },
        { $pull: { following: requesterId, followers: requesterId } },
      ),
      FollowRequest.deleteMany({
        $or: [
          { sender: requesterId, recipient: targetUser._id, status: 'pending' },
          { sender: targetUser._id, recipient: requesterId, status: 'pending' },
        ],
      }),
      Notification.deleteMany({
        $or: [
          { recipient: requesterId, eventKey: `follow_request:${requesterId.toString()}:${targetUser._id.toString()}` },
          { recipient: targetUser._id, eventKey: `follow_request:${targetUser._id.toString()}:${requesterId.toString()}` },
        ],
      }),
    ])

    return response.status(200).json({
      success: true,
      blocked: true,
      blockedUsers: (updatedRequester?.blockedUsers ?? []).map((id) => id.toString()),
      following: (updatedRequester?.following ?? []).map((id) => id.toString()),
      followers: (updatedRequester?.followers ?? []).map((id) => id.toString()),
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to block this user right now.' })
  }
}

export async function unblockUser(request, response) {
  const { userId } = request.params
  if (!mongoose.isValidObjectId(userId)) {
    return response.status(400).json({ success: false, message: 'User ID is invalid.' })
  }

  const requesterId = request.user._id
  if (requesterId.toString() === userId.toLowerCase()) {
    return response.status(400).json({ success: false, message: 'You cannot unblock yourself.' })
  }

  try {
    const targetExists = await User.exists({ _id: userId })
    if (!targetExists) {
      return response.status(404).json({ success: false, message: 'User not found.' })
    }

    const updatedRequester = await User.findByIdAndUpdate(
      requesterId,
      { $pull: { blockedUsers: new mongoose.Types.ObjectId(userId) } },
      { new: true, projection: 'blockedUsers' },
    ).lean()

    return response.status(200).json({
      success: true,
      blocked: false,
      blockedUsers: (updatedRequester?.blockedUsers ?? []).map((id) => id.toString()),
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to unblock this user right now.' })
  }
}

function serializePreferences(user) {
  return {
    privateAccount: user.isPrivate === true,
    isPrivate: user.isPrivate === true,
    whoCanMessage: user.whoCanMessage ?? 'everyone',
    activityVisibility: user.activityVisibility ?? 'everyone',
    notifyLikes: user.notifyLikes !== false,
    notifyComments: user.notifyComments !== false,
    notifyFollows: user.notifyFollows !== false,
    theme: user.theme === 'dark' ? 'dark' : 'light',
  }
}

export function getMyPreferences(request, response) {
  if (!request.user) {
    return response.status(401).json({ success: false, message: 'Authentication is required.' })
  }
  return response.status(200).json({
    success: true,
    preferences: serializePreferences(request.user),
  })
}

export async function updateMyPreferences(request, response) {
  const user = request.user
  if (!user) {
    return response.status(401).json({ success: false, message: 'Authentication is required.' })
  }

  const updates = request.body
  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
    return response.status(400).json({ success: false, message: 'A preferences update object is required.' })
  }

  const normalizedInput = { ...updates }
  if ('privateAccount' in normalizedInput && !('isPrivate' in normalizedInput)) {
    normalizedInput.isPrivate = normalizedInput.privateAccount
    delete normalizedInput.privateAccount
  }

  const fields = Object.keys(normalizedInput)
  if (fields.length === 0 || fields.some((field) => !preferenceFields.has(field))) {
    return response.status(400).json({ success: false, message: 'Request contains no valid preference fields.' })
  }

  for (const field of fields) {
    const value = normalizedInput[field]
    if (field === 'isPrivate' || field === 'notifyLikes' || field === 'notifyComments' || field === 'notifyFollows') {
      if (typeof value !== 'boolean') {
        return response.status(400).json({ success: false, message: `${field} must be a boolean.` })
      }
    } else if (field === 'whoCanMessage' || field === 'activityVisibility') {
      if (typeof value !== 'string' || !audienceValues.has(value)) {
        return response.status(400).json({ success: false, message: `${field} must be everyone, following, or nobody.` })
      }
    } else if (field === 'theme') {
      if (typeof value !== 'string' || !themeValues.has(value)) {
        return response.status(400).json({ success: false, message: 'theme must be light or dark.' })
      }
    }
  }

  try {
    Object.assign(user, normalizedInput)
    await user.save()
    return response.status(200).json({
      success: true,
      preferences: serializePreferences(user),
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to update preferences right now.' })
  }
}

export async function changeMyPassword(request, response) {
  if (!request.user) {
    return response.status(401).json({ success: false, message: 'Authentication is required.' })
  }

  const { currentPassword, newPassword } = request.body ?? {}
  if (typeof currentPassword !== 'string' || !currentPassword || typeof newPassword !== 'string' || !newPassword) {
    return response.status(400).json({ success: false, message: 'Current password and new password are required.' })
  }
  if (!passwordPattern.test(newPassword)) {
    return response.status(400).json({ success: false, message: 'New password must be at least 8 characters and include uppercase, lowercase, and a number.' })
  }
  if (currentPassword === newPassword) {
    return response.status(400).json({ success: false, message: 'New password must be different from your current password.' })
  }

  try {
    const user = await User.findById(request.user._id).select('+password')
    if (!user) {
      return response.status(404).json({ success: false, message: 'Account not found.' })
    }

    const matches = await bcrypt.compare(currentPassword, user.password)
    if (!matches) {
      return response.status(400).json({ success: false, message: 'Current password is incorrect.' })
    }

    user.password = newPassword
    await user.save()

    return response.status(200).json({
      success: true,
      message: 'Password updated successfully.',
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to update password right now.' })
  }
}

export async function deleteMyAccount(request, response) {
  if (!request.user) {
    return response.status(401).json({ success: false, message: 'Authentication is required.' })
  }

  const { password } = request.body ?? {}
  if (typeof password !== 'string' || !password) {
    return response.status(400).json({ success: false, message: 'Password confirmation is required to delete your account.' })
  }

  try {
    const user = await User.findById(request.user._id).select('+password')
    if (!user) {
      return response.status(404).json({ success: false, message: 'Account not found.' })
    }

    const matches = await bcrypt.compare(password, user.password)
    if (!matches) {
      return response.status(403).json({ success: false, message: 'Incorrect password. Account was not deleted.' })
    }

    const userId = user._id
    const [ownPosts, userConversations] = await Promise.all([
      Post.find({ user: userId }).select('_id').lean(),
      Conversation.find({ participants: userId }).select('_id').lean(),
    ])
    const ownPostIds = ownPosts.map((post) => post._id)
    const conversationIds = userConversations.map((conversation) => conversation._id)

    await Promise.all([
      ownPostIds.length ? SavedPost.deleteMany({ post: { $in: ownPostIds } }) : Promise.resolve(),
      ownPostIds.length ? Notification.deleteMany({ post: { $in: ownPostIds } }) : Promise.resolve(),
      Post.deleteMany({ user: userId }),
      Post.updateMany({}, { $pull: { likes: userId, comments: { user: userId } } }),
      SavedPost.deleteMany({ user: userId }),
      Story.deleteMany({ user: userId }),
      Story.updateMany({}, { $pull: { viewers: userId } }),
      conversationIds.length ? Message.deleteMany({ conversation: { $in: conversationIds } }) : Promise.resolve(),
      conversationIds.length ? Conversation.deleteMany({ _id: { $in: conversationIds } }) : Promise.resolve(),
      FollowRequest.deleteMany({ $or: [{ sender: userId }, { recipient: userId }] }),
      Notification.deleteMany({ $or: [{ recipient: userId }, { sender: userId }] }),
      Report.deleteMany({ $or: [{ reporter: userId }, { reportedUser: userId }] }),
      User.updateMany({}, { $pull: { followers: userId, following: userId, blockedUsers: userId } }),
    ])

    await User.deleteOne({ _id: userId })

    return response.status(200).json({
      success: true,
      message: 'Account deleted successfully.',
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to delete account right now.' })
  }
}

export async function reportUser(request, response) {
  const { userId } = request.params
  if (!mongoose.isValidObjectId(userId)) {
    return response.status(400).json({ success: false, message: 'User ID is invalid.' })
  }

  const reporterId = request.user._id
  if (reporterId.toString() === userId.toLowerCase()) {
    return response.status(400).json({ success: false, message: 'You cannot report yourself.' })
  }

  const body = request.body ?? {}
  if (typeof body !== 'object' || Array.isArray(body)) {
    return response.status(400).json({ success: false, message: 'Invalid report payload.' })
  }

  const reason = typeof body.reason === 'string' && body.reason.trim()
    ? body.reason.trim().slice(0, 100)
    : 'Inappropriate behavior'
  const description = typeof body.description === 'string'
    ? body.description.trim().slice(0, 500)
    : ''

  try {
    const targetExists = await User.exists({ _id: userId })
    if (!targetExists) {
      return response.status(404).json({ success: false, message: 'User not found.' })
    }

    const existing = await Report.findOne({ reporter: reporterId, reportedUser: userId })
    if (existing) {
      return response.status(409).json({ success: false, message: 'You have already reported this user.' })
    }

    await Report.create({
      reporter: reporterId,
      reportedUser: userId,
      reason,
      description,
    })

    return response.status(201).json({
      success: true,
      message: 'Report submitted.',
    })
  } catch (error) {
    if (error?.code === 11000) {
      return response.status(409).json({ success: false, message: 'You have already reported this user.' })
    }
    return response.status(500).json({ success: false, message: 'Unable to submit report right now.' })
  }
}
