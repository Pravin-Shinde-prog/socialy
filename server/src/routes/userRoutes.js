import { Router } from 'express'
import {
  acceptFollowRequest,
  cancelFollowRequest,
  followUser,
  getIncomingFollowRequests,
  rejectFollowRequest,
  sendFollowRequest,
  unfollowUser,
} from '../controllers/followController.js'
import {
  blockUser,
  changeMyPassword,
  deleteMyAccount,
  getMyPreferences,
  getUserConnections,
  getUserProfile,
  reportUser,
  searchUsers,
  unblockUser,
  updateMe,
  updateMyPreferences,
} from '../controllers/userController.js'
import { authFullUserMiddleware, authMiddleware } from '../middleware/authMiddleware.js'

const userRoutes = Router()

userRoutes.patch('/me', authFullUserMiddleware, updateMe)
userRoutes.delete('/me', authMiddleware, deleteMyAccount)
userRoutes.get('/me/preferences', authFullUserMiddleware, getMyPreferences)
userRoutes.patch('/me/preferences', authFullUserMiddleware, updateMyPreferences)
userRoutes.patch('/me/password', authMiddleware, changeMyPassword)
userRoutes.get('/search', authMiddleware, searchUsers)
userRoutes.get('/follow-requests', authMiddleware, getIncomingFollowRequests)
userRoutes.patch('/follow-requests/:requestId/accept', authMiddleware, acceptFollowRequest)
userRoutes.patch('/follow-requests/:requestId/reject', authMiddleware, rejectFollowRequest)
userRoutes.get('/:userId', authMiddleware, getUserProfile)
userRoutes.get('/:userId/connections', authMiddleware, getUserConnections)
userRoutes.post('/:userId/follow', authMiddleware, followUser)
userRoutes.delete('/:userId/follow', authMiddleware, unfollowUser)
userRoutes.post('/:userId/follow-request', authMiddleware, sendFollowRequest)
userRoutes.delete('/:userId/follow-request', authMiddleware, cancelFollowRequest)
userRoutes.post('/:userId/block', authMiddleware, blockUser)
userRoutes.delete('/:userId/block', authMiddleware, unblockUser)
userRoutes.post('/:userId/report', authMiddleware, reportUser)

export default userRoutes
