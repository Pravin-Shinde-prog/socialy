import { useState } from 'react'

interface AvatarProps {
  src: string
  alt: string
  name?: string
  size?: 'small' | 'medium' | 'large'
  story?: boolean
}

function getAvatarInitials(label: string): string {
  const parts = label.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return (parts[0]?.[0] ?? 'U').toUpperCase()
}

export default function Avatar({ src, alt, name, size = 'medium', story = false }: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const trimmedSrc = (src ?? '').trim()
  const showImage = Boolean(trimmedSrc) && failedSrc !== trimmedSrc
  const initials = getAvatarInitials(name?.trim() || alt.trim() || 'U')

  return (
    <span className={`avatar avatar-${size}${story ? ' avatar-story' : ''}`}>
      {showImage ? (
        <img src={trimmedSrc} alt={alt} onError={() => setFailedSrc(trimmedSrc)} />
      ) : (
        <span className="avatar-fallback" role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={!alt || undefined}>
          {initials}
        </span>
      )}
    </span>
  )
}
