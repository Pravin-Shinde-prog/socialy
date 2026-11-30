import { Router } from 'express'
import { followUser, unfollowUser } from '../controllers/followController.js'
import { searchUsers, updateMe } from '../controllers/userController.js'
import { authMiddleware } from '../middleware/authMiddleware.js'

const userRoutes = Router()

userRoutes.patch('/me', authMiddleware, updateMe)
userRoutes.get('/search', authMiddleware, searchUsers)
userRoutes.post('/:userId/follow', authMiddleware, followUser)
userRoutes.delete('/:userId/follow', authMiddleware, unfollowUser)

export default userRoutes
