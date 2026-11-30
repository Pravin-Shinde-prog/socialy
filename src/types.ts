export interface Person {
  id: string
  username: string
  name: string
  avatar: string
  bio?: string
  isPrivate?: boolean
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
  createdAt?: string
}

export interface Post {
  id: string
  user: Person
  image: string
  location?: string
  caption: string
  likes: number
  likedBy?: string[]
  commentCount?: number
  comments: Comment[]
  time: string
  createdAt?: string
}

export interface Story {
  id: string
  userId: string
  user?: Person
  image: string
  viewerCount: number
  viewedByMe: boolean
  createdAt: string
  expiresAt: string
}
