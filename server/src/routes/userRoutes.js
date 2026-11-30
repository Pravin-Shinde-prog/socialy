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
  getUserProfile,
  reportUser,
  searchUsers,
  unblockUser,
  updateMe,
  updateMyPreferences,
} from '../controllers/userController.js'
import { authMiddleware } from '../middleware/authMiddleware.js'

const userRoutes = Router()

userRoutes.patch('/me', authMiddleware, updateMe)
userRoutes.delete('/me', authMiddleware, deleteMyAccount)
userRoutes.get('/me/preferences', authMiddleware, getMyPreferences)
userRoutes.patch('/me/preferences', authMiddleware, updateMyPreferences)
userRoutes.patch('/me/password', authMiddleware, changeMyPassword)
userRoutes.get('/search', authMiddleware, searchUsers)
userRoutes.get('/follow-requests', authMiddleware, getIncomingFollowRequests)
userRoutes.patch('/follow-requests/:requestId/accept', authMiddleware, acceptFollowRequest)
userRoutes.patch('/follow-requests/:requestId/reject', authMiddleware, rejectFollowRequest)
userRoutes.get('/:userId', authMiddleware, getUserProfile)
userRoutes.post('/:userId/follow', authMiddleware, followUser)
userRoutes.delete('/:userId/follow', authMiddleware, unfollowUser)
userRoutes.post('/:userId/follow-request', authMiddleware, sendFollowRequest)
userRoutes.delete('/:userId/follow-request', authMiddleware, cancelFollowRequest)
userRoutes.post('/:userId/block', authMiddleware, blockUser)
userRoutes.delete('/:userId/block', authMiddleware, unblockUser)
userRoutes.post('/:userId/report', authMiddleware, reportUser)

export default userRoutes
