import { Router } from 'express'
import {
  createStory,
  deleteStory,
  getStories,
  getUserStories,
  viewStory,
} from '../controllers/storyController.js'
import { authMiddleware } from '../middleware/authMiddleware.js'

const storyRoutes = Router()

storyRoutes.use(authMiddleware)
storyRoutes.post('/', createStory)
storyRoutes.get('/', getStories)
storyRoutes.get('/user/:userId', getUserStories)
storyRoutes.post('/:storyId/view', viewStory)
storyRoutes.delete('/:storyId', deleteStory)

export default storyRoutes
