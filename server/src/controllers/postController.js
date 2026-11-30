import mongoose from 'mongoose'
import Post from '../models/Post.js'
import SavedPost from '../models/SavedPost.js'
import User from '../models/User.js'
import { createNotification } from '../utils/createNotification.js'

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

async function getHiddenUserIds(currentUser) {
  const followingIds = Array.isArray(currentUser.following) ? currentUser.following : []
  const blockedIds = Array.isArray(currentUser.blockedUsers) ? currentUser.blockedUsers : []
  const restrictedUsers = await User.find({
    $or: [
      { isPrivate: true, _id: { $ne: currentUser._id, $nin: followingIds } },
      { blockedUsers: currentUser._id },
    ],
  }).select('_id').lean()

  const hidden = new Map()
  for (const id of blockedIds) {
    if (!id.equals?.(currentUser._id) && id.toString() !== currentUser._id.toString()) {
      hidden.set(id.toString(), id)
    }
  }
  for (const entry of restrictedUsers) {
    if (entry?._id && entry._id.toString() !== currentUser._id.toString()) {
      hidden.set(entry._id.toString(), entry._id)
    }
  }
  return [...hidden.values()]
}

export async function getFeed(request, response) {
  if (!request.user) {
    return response.status(401).json({ success: false, message: 'Authentication is required.' })
  }
  const pagination = parsePagination(request.query)
  if (pagination.error) {
    return response.status(400).json({ success: false, message: pagination.error })
  }
  try {
    const hiddenUserIds = await getHiddenUserIds(request.user)
    const filter = hiddenUserIds.length ? { user: { $nin: hiddenUserIds } } : {}
    return listPosts(response, filter, pagination.value)
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to fetch posts right now.' })
  }
}

export async function getExplorePosts(request, response) {
  if (!request.user) {
    return response.status(401).json({ success: false, message: 'Authentication is required.' })
  }
  const pagination = parsePagination(request.query)
  if (pagination.error) {
    return response.status(400).json({ success: false, message: pagination.error })
  }
  try {
    const hiddenUserIds = await getHiddenUserIds(request.user)
    return listPosts(response, { user: { $nin: [request.user._id, ...hiddenUserIds] } }, pagination.value)
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to fetch explore posts right now.' })
  }
}

export async function getUserPosts(request, response) {
  if (!request.user) {
    return response.status(401).json({ success: false, message: 'Authentication is required.' })
  }
  const { userId } = request.params
  if (!mongoose.isValidObjectId(userId)) {
    return response.status(400).json({ success: false, message: 'User ID is invalid.' })
  }

  const pagination = parsePagination(request.query)
  if (pagination.error) {
    return response.status(400).json({ success: false, message: pagination.error })
  }

  try {
    const targetUser = await User.findById(userId).select('_id isPrivate followers blockedUsers')
    if (!targetUser) {
      return response.status(404).json({ success: false, message: 'User not found.' })
    }

    const requesterId = request.user._id
    const requesterBlocked = Array.isArray(request.user.blockedUsers)
      && request.user.blockedUsers.some((id) => id.equals(targetUser._id))
    const targetBlockedRequester = Array.isArray(targetUser.blockedUsers)
      && targetUser.blockedUsers.some((id) => id.equals(requesterId))
    if (requesterBlocked || targetBlockedRequester) {
      return response.status(403).json({ success: false, message: 'Posts from this account are unavailable.' })
    }

    const isOwner = targetUser._id.equals(requesterId)
    const isFollower = (Array.isArray(targetUser.followers) && targetUser.followers.some((id) => id.equals(requesterId)))
      || (Array.isArray(request.user.following) && request.user.following.some((id) => id.equals(targetUser._id)))
    if (targetUser.isPrivate && !isOwner && !isFollower) {
      return response.status(403).json({ success: false, message: 'This account is private.' })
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
    const existingPost = await Post.findById(id.value).select('user').lean()
    if (!existingPost) return response.status(404).json({ success: false, message: 'Post not found.' })
    if (!existingPost.user.equals(request.user._id)) {
      const postOwner = await User.findById(existingPost.user).select('blockedUsers').lean()
      const blocked = (request.user.blockedUsers ?? []).some((blockedId) => blockedId.equals(existingPost.user))
        || (postOwner?.blockedUsers ?? []).some((blockedId) => blockedId.equals(request.user._id))
      if (blocked) {
        return response.status(403).json({ success: false, message: 'You cannot interact with this post.' })
      }
    }

    const post = await Post.findByIdAndUpdate(
      id.value,
      { $addToSet: { likes: request.user._id } },
      { new: true, projection: 'likes user' },
    ).lean()
    if (!post) return response.status(404).json({ success: false, message: 'Post not found.' })

    const likes = [...new Set((post.likes ?? []).map((userId) => userId.toString()))]
    const liked = likes.includes(request.user._id.toString())
    if (liked) {
      await createNotification({
        recipientId: post.user,
        senderId: request.user._id,
        type: 'like',
        postId: post._id,
        message: 'liked your post',
        eventKey: `like:${post._id.toString()}:${request.user._id.toString()}`,
      })
    }

    return response.status(200).json({
      success: true,
      likeCount: likes.length,
      liked,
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
    if (!post.user.equals(request.user._id)) {
      const postOwner = await User.findById(post.user).select('blockedUsers').lean()
      const blocked = (request.user.blockedUsers ?? []).some((blockedId) => blockedId.equals(post.user))
        || (postOwner?.blockedUsers ?? []).some((blockedId) => blockedId.equals(request.user._id))
      if (blocked) {
        return response.status(403).json({ success: false, message: 'You cannot comment on this post.' })
      }
    }

    post.comments.push({ user: request.user._id, text })
    await post.save()
    const comment = post.comments[post.comments.length - 1]

    await createNotification({
      recipientId: post.user,
      senderId: request.user._id,
      type: 'comment',
      postId: post._id,
      commentText: comment.text,
      message: 'commented on your post',
      eventKey: `comment:${post._id.toString()}:${comment._id.toString()}`,
    })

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
      const postOwner = await User.findById(post.user).select('blockedUsers').lean()
      const blocked = (request.user.blockedUsers ?? []).some((blockedId) => blockedId.equals(post.user))
        || (postOwner?.blockedUsers ?? []).some((blockedId) => blockedId.equals(request.user._id))
      if (blocked) {
        return response.status(403).json({ success: false, message: 'You cannot comment on this post.' })
      }
    }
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
      const postOwner = await User.findById(post.user).select('blockedUsers').lean()
      const blocked = (request.user.blockedUsers ?? []).some((blockedId) => blockedId.equals(post.user))
        || (postOwner?.blockedUsers ?? []).some((blockedId) => blockedId.equals(request.user._id))
      if (blocked) {
        return response.status(403).json({ success: false, message: 'You cannot comment on this post.' })
      }
    }
    if (!post.user.equals(request.user._id)) {
      return response.status(403).json({ success: false, message: 'You can delete only your own posts.' })
    }

    await post.deleteOne()
    await SavedPost.deleteMany({ post: post._id })
    return response.status(200).json({ success: true, message: 'Post deleted.' })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to delete this post right now.' })
  }
}

export async function savePost(request, response) {
  const id = validateObjectId(request.params.postId, 'Post ID')
  if (id.error) return response.status(400).json(id.error)

  try {
    const post = await Post.findById(id.value).select('_id user').lean()
    if (!post) return response.status(404).json({ success: false, message: 'Post not found.' })

    if (!post.user.equals(request.user._id)) {
      const postOwner = await User.findById(post.user).select('isPrivate followers blockedUsers').lean()
      const blocked = (request.user.blockedUsers ?? []).some((blockedId) => blockedId.equals(post.user))
        || (postOwner?.blockedUsers ?? []).some((blockedId) => blockedId.equals(request.user._id))
      if (blocked) {
        return response.status(403).json({ success: false, message: 'You cannot save this post.' })
      }
      const isFollower = (postOwner?.followers ?? []).some((followerId) => followerId.equals(request.user._id))
        || (request.user.following ?? []).some((followedId) => followedId.equals(post.user))
      if (postOwner?.isPrivate && !isFollower) {
        return response.status(403).json({ success: false, message: 'This account is private.' })
      }
    }

    await SavedPost.updateOne(
      { user: request.user._id, post: post._id },
      { $setOnInsert: { user: request.user._id, post: post._id } },
      { upsert: true },
    )

    return response.status(200).json({
      success: true,
      saved: true,
      postId: post._id.toString(),
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to save this post right now.' })
  }
}

export async function unsavePost(request, response) {
  const id = validateObjectId(request.params.postId, 'Post ID')
  if (id.error) return response.status(400).json(id.error)

  try {
    await SavedPost.deleteOne({ user: request.user._id, post: id.value })
    return response.status(200).json({
      success: true,
      saved: false,
      postId: id.value,
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to unsave this post right now.' })
  }
}

export async function getSavedPosts(request, response) {
  if (!request.user) {
    return response.status(401).json({ success: false, message: 'Authentication is required.' })
  }
  const pagination = parsePagination(request.query)
  if (pagination.error) {
    return response.status(400).json({ success: false, message: pagination.error })
  }

  const { page, limit } = pagination.value
  try {
    const hiddenUserIds = await getHiddenUserIds(request.user)
    const hiddenPostIds = hiddenUserIds.length
      ? await Post.find({ user: { $in: hiddenUserIds } }).distinct('_id')
      : []

    const filter = hiddenPostIds.length
      ? { user: request.user._id, post: { $nin: hiddenPostIds } }
      : { user: request.user._id }

    const [entries, total] = await Promise.all([
      SavedPost.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate({
          path: 'post',
          select: 'user caption imageUrl likes comments createdAt',
          populate: [
            { path: 'user', select: ownerProjection },
            { path: 'comments.user', select: ownerProjection },
          ],
        })
        .lean(),
      SavedPost.countDocuments(filter),
    ])

    const posts = entries
      .map((entry) => entry.post)
      .filter((post) => Boolean(post && post.user))

    return response.status(200).json({
      success: true,
      posts,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to fetch saved posts right now.' })
  }
}
