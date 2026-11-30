export class ApiError extends Error {
  readonly status: number | null

  constructor(message: string, status: number | null = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  token?: string
}

const apiBaseUrl = import.meta.env.VITE_API_URL?.replace(/\/+$/, '')

export const socketBaseUrl = apiBaseUrl ? apiBaseUrl.replace(/\/api$/i, '') : ''

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  if (!apiBaseUrl) {
    throw new ApiError('The Socialy API URL is not configured.')
  }

  const headers = new Headers({ Accept: 'application/json' })
  if (options.body !== undefined) headers.set('Content-Type', 'application/json')
  if (options.token) headers.set('Authorization', `Bearer ${options.token}`)

  let response: Response
  try {
    response = await fetch(`${apiBaseUrl}/${path.replace(/^\/+/, '')}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new ApiError('Unable to reach Socialy. Check your connection and try again.')
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new ApiError('Socialy returned an unreadable response.', response.status)
  }

  if (!response.ok) {
    const message = payload && typeof payload === 'object' && 'message' in payload && typeof payload.message === 'string'
      ? payload.message
      : 'The request could not be completed. Please try again.'
    throw new ApiError(message, response.status)
  }

  return payload as T
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024
const ALLOWED_UPLOAD_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_UPLOAD_TYPES.has(file.type)) {
    return 'Only JPEG, PNG, WebP, and GIF images are supported.'
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'Image must be 5 MB or smaller.'
  }
  return null
}

export async function uploadImageFile(
  file: File,
  type: 'profile' | 'post' | 'story',
  token: string,
): Promise<string> {
  if (!apiBaseUrl) {
    throw new ApiError('The Socialy API URL is not configured.')
  }
  const validationError = validateImageFile(file)
  if (validationError) {
    throw new ApiError(validationError, 400)
  }

  const formData = new FormData()
  formData.append('type', type)
  formData.append('image', file)

  let response: Response
  try {
    response = await fetch(`${apiBaseUrl}/uploads/image`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    })
  } catch {
    throw new ApiError('Unable to upload image. Check your connection and try again.')
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new ApiError('Socialy returned an unreadable upload response.', response.status)
  }

  if (!response.ok || !payload || typeof payload !== 'object' || !('imageUrl' in payload) || typeof payload.imageUrl !== 'string') {
    const message = payload && typeof payload === 'object' && 'message' in payload && typeof payload.message === 'string'
      ? payload.message
      : 'Image upload failed. Please try again.'
    throw new ApiError(message, response.status)
  }

  return payload.imageUrl
}
