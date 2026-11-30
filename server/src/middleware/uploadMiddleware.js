import multer from 'multer'

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024
export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
])

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 1,
  },
  fileFilter(_request, file, callback) {
    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
      callback(new Error('Only JPEG, PNG, WebP, and GIF images are supported.'))
      return
    }
    callback(null, true)
  },
})

export function uploadImageMiddleware(request, response, next) {
  upload.single('image')(request, response, (error) => {
    if (!error) return next()

    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return response.status(400).json({ success: false, message: 'Image must be 5 MB or smaller.' })
      }
      return response.status(400).json({ success: false, message: 'Invalid image upload request.' })
    }

    return response.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : 'Unsupported image file.',
    })
  })
}

export default uploadImageMiddleware
