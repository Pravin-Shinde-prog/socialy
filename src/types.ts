export interface Person {
  id: string
  username: string
  name: string
  avatar: string
  bio?: string
  followed?: boolean
}

export interface Comment {
  id: string
  /** Stable identity for comments created by accounts. Missing on unresolved legacy comments. */
  authorId?: string
  authorAvatar?: string
  /** Preserved for legacy comments and as a fallback if an account is deleted. */
  username: string
  text: string
}

export interface Post {
  id: string
  user: Person
  image: string
  location?: string
  caption: string
  likes: number
  comments: Comment[]
  time: string
}

export interface Story {
  id: string
  userId: string
  image: string
  createdAt: string
  expiresAt: string
}
