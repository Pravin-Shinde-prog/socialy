import { Router } from 'express'
import {
  createComment,
  createPost,
  deleteComment,
  deletePost,
  getExplorePosts,
  getFeed,
  getSavedPosts,
  getUserPosts,
  likePost,
  savePost,
  unlikePost,
  unsavePost,
  updatePost,
} from '../controllers/postController.js'
import { authMiddleware } from '../middleware/authMiddleware.js'

const postRoutes = Router()

postRoutes.use(authMiddleware)
postRoutes.post('/', createPost)
postRoutes.get('/', getFeed)
postRoutes.get('/explore', getExplorePosts)
postRoutes.get('/saved', getSavedPosts)
postRoutes.get('/user/:userId', getUserPosts)
postRoutes.patch('/:postId', updatePost)
postRoutes.delete('/:postId', deletePost)
postRoutes.post('/:postId/save', savePost)
postRoutes.delete('/:postId/save', unsavePost)
postRoutes.post('/:postId/like', likePost)
postRoutes.delete('/:postId/like', unlikePost)
postRoutes.post('/:postId/comments', createComment)
postRoutes.delete('/:postId/comments/:commentId', deleteComment)

export default postRoutes
