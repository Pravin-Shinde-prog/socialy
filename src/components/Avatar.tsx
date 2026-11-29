interface AvatarProps { src: string; alt: string; size?: 'small' | 'medium' | 'large'; story?: boolean }

export default function Avatar({ src, alt, size = 'medium', story = false }: AvatarProps) {
  return <span className={`avatar avatar-${size}${story ? ' avatar-story' : ''}`}><img src={src} alt={alt} /></span>
}
