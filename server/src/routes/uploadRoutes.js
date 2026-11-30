import { Router } from 'express'
import { uploadImage } from '../controllers/uploadController.js'
import { authMiddleware } from '../middleware/authMiddleware.js'
import { uploadImageMiddleware } from '../middleware/uploadMiddleware.js'

const uploadRoutes = Router()

uploadRoutes.post('/image', authMiddleware, uploadImageMiddleware, uploadImage)

export default uploadRoutes
