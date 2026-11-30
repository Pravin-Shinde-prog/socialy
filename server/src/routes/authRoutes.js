import { Router } from 'express'
import { getMe, login, register } from '../controllers/authController.js'
import { authFullUserMiddleware } from '../middleware/authMiddleware.js'

const authRoutes = Router()

authRoutes.post('/register', register)
authRoutes.post('/login', login)
authRoutes.get('/me', authFullUserMiddleware, getMe)

export default authRoutes
