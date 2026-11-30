import mongoose from 'mongoose'

const { Schema } = mongoose

const reportSchema = new Schema({
  reporter: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Reporter is required.'],
  },
  reportedUser: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Reported user is required.'],
  },
  reason: {
    type: String,
    trim: true,
    maxlength: [100, 'Reason cannot exceed 100 characters.'],
    default: 'Inappropriate behavior',
  },
  description: {
    type: String,
    trim: true,
    maxlength: [500, 'Description cannot exceed 500 characters.'],
    default: '',
  },
}, {
  timestamps: true,
})

reportSchema.index({ reporter: 1, reportedUser: 1 }, { unique: true })
reportSchema.index({ reportedUser: 1, createdAt: -1 })

const Report = mongoose.models.Report || mongoose.model('Report', reportSchema)

export default Report
