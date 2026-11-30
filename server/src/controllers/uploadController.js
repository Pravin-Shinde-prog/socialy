import { configureCloudinary, isCloudinaryConfigured } from '../config/cloudinary.js'

const FOLDER_BY_TYPE = {
  profile: 'socialy/profiles',
  post: 'socialy/posts',
  story: 'socialy/stories',
}

function uploadBufferToCloudinary(cloudinaryClient, buffer, folder) {
  return new Promise((resolve, reject) => {
    const stream = cloudinaryClient.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
      },
      (error, result) => {
        if (error || !result?.secure_url) {
          reject(error ?? new Error('Cloudinary upload failed.'))
          return
        }
        resolve(result)
      },
    )
    stream.end(buffer)
  })
}

export async function uploadImage(request, response) {
  if (!request.file || !request.file.buffer) {
    return response.status(400).json({ success: false, message: 'An image file is required.' })
  }

  const rawType = typeof request.body?.type === 'string' ? request.body.type.trim().toLowerCase() : 'post'
  if (rawType && !Object.hasOwn(FOLDER_BY_TYPE, rawType)) {
    return response.status(400).json({ success: false, message: 'Upload type must be profile, post, or story.' })
  }

  if (!isCloudinaryConfigured()) {
    return response.status(503).json({ success: false, message: 'Image uploads are not configured on the server yet.' })
  }

  try {
    const cloudinaryClient = configureCloudinary()
    const folder = FOLDER_BY_TYPE[rawType || 'post']
    const result = await uploadBufferToCloudinary(cloudinaryClient, request.file.buffer, folder)

    return response.status(201).json({
      success: true,
      imageUrl: result.secure_url,
      publicId: result.public_id,
    })
  } catch {
    return response.status(502).json({ success: false, message: 'Unable to upload image right now. Please try again.' })
  }
}
