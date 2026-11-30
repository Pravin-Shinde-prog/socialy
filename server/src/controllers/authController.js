import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import User from '../models/User.js'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function register(request, response) {
  try {
    const { fullName, username, email, password } = request.body ?? {}
    if ([fullName, username, email, password].some((value) => typeof value !== 'string' || value.length === 0)) {
      return response.status(400).json({ success: false, message: 'Full name, username, email, and password are required.' })
    }

    const normalizedFullName = fullName.trim()
    const normalizedUsername = username.trim().toLowerCase()
    const normalizedEmail = email.trim().toLowerCase()

    if (!normalizedFullName || !normalizedUsername || !normalizedEmail) {
      return response.status(400).json({ success: false, message: 'Full name, username, email, and password are required.' })
    }
    if (!emailPattern.test(normalizedEmail)) {
      return response.status(400).json({ success: false, message: 'Please provide a valid email address.' })
    }
    if (password.length < 8) {
      return response.status(400).json({ success: false, message: 'Password must be at least 8 characters.' })
    }
    if (!process.env.JWT_SECRET) {
      return response.status(500).json({ success: false, message: 'Registration is temporarily unavailable.' })
    }

    const existingUser = await User.findOne({
      $or: [{ username: normalizedUsername }, { email: normalizedEmail }],
    }).select('_id')
    if (existingUser) {
      return response.status(409).json({ success: false, message: 'Username or email is already registered.' })
    }

    const user = new User({
      fullName: normalizedFullName,
      username: normalizedUsername,
      email: normalizedEmail,
      password,
    })

    const token = jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: '7d' })
    await user.save()

    return response.status(201).json({
      success: true,
      message: 'Account registered successfully.',
      token,
      user: {
        id: user._id.toString(),
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        profilePicture: user.profilePicture,
        bio: user.bio,
        isPrivate: user.isPrivate,
      },
    })
  } catch (error) {
    if (error?.code === 11000) {
      return response.status(409).json({ success: false, message: 'Username or email is already registered.' })
    }
    if (error?.name === 'ValidationError') {
      return response.status(400).json({ success: false, message: 'Registration details are invalid.' })
    }
    return response.status(500).json({ success: false, message: 'Unable to register account right now.' })
  }
}

export async function login(request, response) {
  try {
    const { email, password } = request.body ?? {}
    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
      return response.status(400).json({ success: false, message: 'Email and password are required.' })
    }
    if (!process.env.JWT_SECRET) {
      return response.status(500).json({ success: false, message: 'Login is temporarily unavailable.' })
    }

    const normalizedEmail = email.trim().toLowerCase()
    const user = await User.findOne({ email: normalizedEmail }).select('+password')
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return response.status(401).json({ success: false, message: 'Invalid email or password.' })
    }

    const token = jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: '7d' })
    return response.status(200).json({
      success: true,
      message: 'Login successful.',
      token,
      user: {
        id: user._id.toString(),
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        profilePicture: user.profilePicture,
        bio: user.bio,
        isPrivate: user.isPrivate,
      },
    })
  } catch {
    return response.status(500).json({ success: false, message: 'Unable to log in right now.' })
  }
}

export function getMe(request, response) {
  const user = request.user
  if (!user) {
    return response.status(401).json({ success: false, message: 'Authentication is required.' })
  }

  return response.status(200).json({
    success: true,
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
}
