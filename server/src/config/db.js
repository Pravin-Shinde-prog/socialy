import mongoose from 'mongoose'
import { logDatabaseError } from '../utils/logDatabaseError.js'

export async function connectDB() {
  const mongoUri = process.env.MONGODB_URI?.trim()
  if (!mongoUri) {
    const error = new Error('MONGODB_URI is not configured.')
    error.name = 'ConfigurationError'
    logDatabaseError('MongoDB connection configuration failed', error)
    throw error
  }

  try {
    await mongoose.connect(mongoUri)
    console.log('MongoDB connected successfully.')
  } catch (error) {
    logDatabaseError('MongoDB connection failed', error)
    throw new Error('MongoDB connection failed. Check the Atlas network access list and database user configuration.')
  }
}
