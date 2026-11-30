import http from 'node:http'
import cors from 'cors'
import dotenv from 'dotenv'
import express from 'express'
import { connectDB } from './config/db.js'
import authRoutes from './routes/authRoutes.js'
import messageRoutes from './routes/messageRoutes.js'
import notificationRoutes from './routes/notificationRoutes.js'
import postRoutes from './routes/postRoutes.js'
import storyRoutes from './routes/storyRoutes.js'
import uploadRoutes from './routes/uploadRoutes.js'
import userRoutes from './routes/userRoutes.js'
import { initSocketServer } from './socket/socketServer.js'

dotenv.config()

const app = express()
const httpServer = http.createServer(app)
const port = Number(process.env.PORT) || 5000
const host = '0.0.0.0'

const configuredClientOrigins = (process.env.CLIENT_URL ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
const allowedOrigins = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  ...configuredClientOrigins,
])

function corsOrigin(origin, callback) {
  // Requests without an Origin header (for example curl and health checks) are allowed.
  const isLocalDevelopmentOrigin = origin
    ? /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
    : false

  if (!origin || allowedOrigins.has(origin) || isLocalDevelopmentOrigin) {
    callback(null, true)
    return
  }

  callback(new Error(`Origin ${origin} is not allowed by CORS`))
}

app.use(cors({ origin: corsOrigin }))
app.use(express.json())
app.use('/api/auth', authRoutes)
app.use('/api', messageRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/posts', postRoutes)
app.use('/api/stories', storyRoutes)
app.use('/api/uploads', uploadRoutes)
app.use('/api/users', userRoutes)

const io = initSocketServer(httpServer, { corsOrigin })
app.set('io', io)

app.get('/api/health', (_request, response) => {
  response.json({
    success: true,
    message: 'Socialy API is running',
    timestamp: new Date().toISOString(),
  })
})

async function startServer() {
  try {
    await connectDB()
    httpServer.listen(port, host, () => {
      console.log(`Socialy API listening on ${host}:${port}`)
    })
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Server startup failed.')
    process.exit(1)
  }
}

void startServer()
