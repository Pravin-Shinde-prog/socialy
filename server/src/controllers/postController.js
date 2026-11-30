import mongoose from 'mongoose'
import Post from '../models/Post.js'
import User from '../models/User.js'

const MAX_CAPTION_LENGTH = 2200
const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 10
const MAX_LIMIT = 100
const ownerProjection = 'username profilePicture'
const MAX_COMMENT_LENGTH = 1000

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

function validImageUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false
  try {
    const url = new URL(value.trim())
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

function validationError(response) {
  return response.status(400).json({ success: false, message: 'Post details are invalid.' })
}

export async function createPost(request, response) {
  const body = request.body
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return response.status(400).json({ success: false, message: 'A post details object is required.' })
  }
  if (Object.keys(body).some((field) => !['caption', 'imageUrl'].includes(field))) {
    return response.status(400).json({ success: false, message: 'Only caption and imageUrl may be provided.' })
  }
  if (!validImageUrl(body.imageUrl)) {
    return response.status(400).json({ success: false, message: 'A valid HTTP or HTTPS imageUrl is required.' })
  }

  const caption = body.caption === undefined ? '' : body.caption
  if (typeof caption !== 'string' || caption.trim().length > MAX_CAPTION_LENGTH) {
    return response.status(400).json({ success: false, message: `Caption must be text no longer than ${MAX_CAPTION_LENGTH} characters.` })
  }

  try {
    const post = new Post({
      user: request.user._id,
      caption: caption.trim(),
      imageUrl: body.imageUrl.trim(),
    })
    await post.save()
    await post.populate('user', ownerProjection)

    return response.status(201).json({ success: true, post })
  } catch (error) {
    if (error?.name === 'ValidationError') return validationError(response)
    return response.status(500).json({ success: false, message: 'Unable to create post right now.' })
  }
}

async function listPosts(response, filter, pagination) {
  const { page, limit } = pagination
  try {
    const [posts, total] = await Promise.all([
      Post.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('user', ownerProjection)
        .populate('comments.user', ownerProjection)
        .exec(),
      Post.countDocuments(filter),
    ])

    return response.status(200).json({
      success: true,
      posts,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to fetch posts right now.' })
  }
}

export async function getFeed(request, response) {
  const pagination = parsePagination(request.query)
  if (pagination.error) {
    return response.status(400).json({ success: false, message: pagination.error })
  }
  return listPosts(response, {}, pagination.value)
}

export async function getExplorePosts(request, response) {
  const pagination = parsePagination(request.query)
  if (pagination.error) {
    return response.status(400).json({ success: false, message: pagination.error })
  }
  return listPosts(response, { user: { $ne: request.user._id } }, pagination.value)
}

export async function getUserPosts(request, response) {
  const { userId } = request.params
  if (!mongoose.isValidObjectId(userId)) {
    return response.status(400).json({ success: false, message: 'User ID is invalid.' })
  }

  const pagination = parsePagination(request.query)
  if (pagination.error) {
    return response.status(400).json({ success: false, message: pagination.error })
  }

  try {
    const userExists = await User.exists({ _id: userId })
    if (!userExists) {
      return response.status(404).json({ success: false, message: 'User not found.' })
    }
    return listPosts(response, { user: userId }, pagination.value)
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to fetch user posts right now.' })
  }
}

function validateObjectId(value, label) {
  if (!mongoose.isValidObjectId(value)) {
    return { error: { success: false, message: `${label} is invalid.` } }
  }
  return { value }
}

export async function likePost(request, response) {
  const id = validateObjectId(request.params.postId, 'Post ID')
  if (id.error) return response.status(400).json(id.error)

  try {
    const post = await Post.findByIdAndUpdate(
      id.value,
      { $addToSet: { likes: request.user._id } },
      { new: true, projection: 'likes' },
    ).lean()
    if (!post) return response.status(404).json({ success: false, message: 'Post not found.' })

    const likes = [...new Set((post.likes ?? []).map((userId) => userId.toString()))]
    return response.status(200).json({
      success: true,
      likeCount: likes.length,
      liked: likes.includes(request.user._id.toString()),
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to like this post right now.' })
  }
}

export async function unlikePost(request, response) {
  const id = validateObjectId(request.params.postId, 'Post ID')
  if (id.error) return response.status(400).json(id.error)

  try {
    const post = await Post.findByIdAndUpdate(
      id.value,
      { $pull: { likes: request.user._id } },
      { new: true, projection: 'likes' },
    ).lean()
    if (!post) return response.status(404).json({ success: false, message: 'Post not found.' })

    const likes = [...new Set((post.likes ?? []).map((userId) => userId.toString()))]
    return response.status(200).json({
      success: true,
      likeCount: likes.length,
      liked: likes.includes(request.user._id.toString()),
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to unlike this post right now.' })
  }
}

export async function createComment(request, response) {
  const id = validateObjectId(request.params.postId, 'Post ID')
  if (id.error) return response.status(400).json(id.error)

  const body = request.body
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((field) => field !== 'text')) {
    return response.status(400).json({ success: false, message: 'Provide comment text only.' })
  }
  if (typeof body.text !== 'string' || !body.text.trim()) {
    return response.status(400).json({ success: false, message: 'Comment text cannot be empty.' })
  }
  const text = body.text.trim()
  if (text.length > MAX_COMMENT_LENGTH) {
    return response.status(400).json({ success: false, message: `Comment cannot exceed ${MAX_COMMENT_LENGTH} characters.` })
  }

  try {
    const post = await Post.findById(id.value)
    if (!post) return response.status(404).json({ success: false, message: 'Post not found.' })

    post.comments.push({ user: request.user._id, text })
    await post.save()
    const comment = post.comments[post.comments.length - 1]

    return response.status(201).json({
      success: true,
      comment: {
        _id: comment._id,
        user: {
          _id: request.user._id,
          username: request.user.username,
          profilePicture: request.user.profilePicture,
        },
        text: comment.text,
        createdAt: comment.createdAt,
      },
    })
  } catch (error) {
    if (error?.name === 'ValidationError') {
      return response.status(400).json({ success: false, message: 'Comment details are invalid.' })
    }
    return response.status(500).json({ success: false, message: 'Unable to add comment right now.' })
  }
}

export async function deleteComment(request, response) {
  const postId = validateObjectId(request.params.postId, 'Post ID')
  if (postId.error) return response.status(400).json(postId.error)
  const commentId = validateObjectId(request.params.commentId, 'Comment ID')
  if (commentId.error) return response.status(400).json(commentId.error)

  try {
    const post = await Post.findById(postId.value)
    if (!post) return response.status(404).json({ success: false, message: 'Post not found.' })

    const comment = post.comments.id(commentId.value)
    if (!comment) return response.status(404).json({ success: false, message: 'Comment not found.' })
    if (!comment.user.equals(request.user._id)) {
      return response.status(403).json({ success: false, message: 'You can delete only your own comments.' })
    }

    post.comments.pull(commentId.value)
    await post.save()
    return response.status(200).json({ success: true, message: 'Comment deleted.' })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to delete comment right now.' })
  }
}

export async function updatePost(request, response) {
  const id = validateObjectId(request.params.postId, 'Post ID')
  if (id.error) return response.status(400).json(id.error)

  const body = request.body
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return response.status(400).json({ success: false, message: 'A post update object is required.' })
  }

  const fields = Object.keys(body)
  if (fields.length === 0 || fields.some((field) => !['caption', 'imageUrl'].includes(field))) {
    return response.status(400).json({ success: false, message: 'Only caption and imageUrl may be updated.' })
  }

  if ('imageUrl' in body && !validImageUrl(body.imageUrl)) {
    return response.status(400).json({ success: false, message: 'A valid HTTP or HTTPS imageUrl is required.' })
  }

  if ('caption' in body && (typeof body.caption !== 'string' || body.caption.trim().length > MAX_CAPTION_LENGTH)) {
    return response.status(400).json({ success: false, message: `Caption must be text no longer than ${MAX_CAPTION_LENGTH} characters.` })
  }

  try {
    const post = await Post.findById(id.value)
    if (!post) return response.status(404).json({ success: false, message: 'Post not found.' })
    if (!post.user.equals(request.user._id)) {
      return response.status(403).json({ success: false, message: 'You can edit only your own posts.' })
    }

    if ('caption' in body) post.caption = body.caption.trim()
    if ('imageUrl' in body) post.imageUrl = body.imageUrl.trim()

    await post.save()
    await post.populate([
      { path: 'user', select: ownerProjection },
      { path: 'comments.user', select: ownerProjection },
    ])

    return response.status(200).json({ success: true, post })
  } catch (error) {
    if (error?.name === 'ValidationError') return validationError(response)
    return response.status(500).json({ success: false, message: 'Unable to update this post right now.' })
  }
}

export async function deletePost(request, response) {
  const id = validateObjectId(request.params.postId, 'Post ID')
  if (id.error) return response.status(400).json(id.error)

  try {
    const post = await Post.findById(id.value)
    if (!post) return response.status(404).json({ success: false, message: 'Post not found.' })
    if (!post.user.equals(request.user._id)) {
      return response.status(403).json({ success: false, message: 'You can delete only your own posts.' })
    }

    await post.deleteOne()
    return response.status(200).json({ success: true, message: 'Post deleted.' })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to delete this post right now.' })
  }
}
