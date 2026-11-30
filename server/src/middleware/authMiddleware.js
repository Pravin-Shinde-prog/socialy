import jwt from 'jsonwebtoken'
import User from '../models/User.js'
import { logDatabaseError } from '../utils/logDatabaseError.js'

const LEAN_USER_PROJECTION = '_id username profilePicture following blockedUsers'

export function createAuthMiddleware({ fullDocument = false } = {}) {
  return async function authenticateRequest(request, response, next) {
    const authorization = request.get('Authorization')
    if (!authorization) {
      return response.status(401).json({ success: false, message: 'Authorization token is required.' })
    }

    const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim())
    if (!match) {
      return response.status(401).json({ success: false, message: 'Authorization header must use the Bearer token format.' })
    }

    const secret = process.env.JWT_SECRET
    if (!secret) {
      return response.status(500).json({ success: false, message: 'Authentication is temporarily unavailable.' })
    }

    let payload
    try {
      payload = jwt.verify(match[1], secret)
    } catch {
      return response.status(401).json({ success: false, message: 'Invalid or expired authorization token.' })
    }

    if (!payload || typeof payload !== 'object' || typeof payload.id !== 'string' || !/^[a-f\d]{24}$/i.test(payload.id)) {
      return response.status(401).json({ success: false, message: 'Invalid or expired authorization token.' })
    }

    let user
    try {
      user = fullDocument
        ? await User.findById(payload.id).select('-password')
        : await User.findById(payload.id).select(LEAN_USER_PROJECTION).lean()
    } catch (error) {
      logDatabaseError('Authentication user lookup failed', error)
      return response.status(500).json({ success: false, message: 'Unable to authenticate this request.' })
    }

    if (!user) {
      return response.status(401).json({ success: false, message: 'The account for this token no longer exists.' })
    }

    request.user = user
    return next()
  }
}

export const authMiddleware = createAuthMiddleware({ fullDocument: false })
export const authFullUserMiddleware = createAuthMiddleware({ fullDocument: true })

export default authMiddleware
