import User from '../models/User.js'

const editableFields = new Set(['fullName', 'username', 'bio', 'profilePicture', 'isPrivate'])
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
