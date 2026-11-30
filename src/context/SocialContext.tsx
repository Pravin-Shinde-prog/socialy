import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { io, type Socket } from 'socket.io-client'
import { getStoredAuthToken, useAuth } from './AuthContext'
import { apiRequest, socketBaseUrl } from '../api/client'
import { accountToPerson } from '../profileUtils'
import { readStored, writeStored } from '../storage'
import type { Person, Post, Story } from '../types'

const LAST_ACTIVE_KEY = 'socialy-demo-last-active'
type FollowGraph = Record<string, string[]>
export interface DirectMessage {
  id: string
  senderId: string
  receiverId?: string
  text: string
  createdAt: string
  isRead: boolean
  readBy: string[]
}
export interface Conversation {
  id: string
  participantId: string
  participant?: Person
  messages: DirectMessage[]
  lastMessage?: DirectMessage | null
  unreadCount: number
  messagesLoaded?: boolean
  hasMoreMessages?: boolean
  messagesPage?: number
  updatedAt: string
}
export interface SocialNotification {
  id: string
  eventKey: string
  recipientId: string
  actorId: string
  actorUsername: string
  actorAvatar: string
  type: 'follow' | 'like' | 'comment' | 'follow_request' | 'follow_request_accepted'
  postId?: string
  postImageUrl?: string
  message?: string
  commentText?: string
  createdAt: string
  read: boolean
}
export interface UserPreferences {
  privateAccount: boolean
  whoCanMessage: 'everyone' | 'following' | 'nobody'
  activityVisibility: 'everyone' | 'following' | 'nobody'
  notifyLikes: boolean
  notifyComments: boolean
  notifyFollows: boolean
  theme: 'light' | 'dark'
}
export interface FollowRequest {
  id: string
  requesterId: string
  targetId: string
  createdAt: string
}
export interface IncomingFollowRequest extends FollowRequest { requester: Person }
interface ApiFollowRequest {
  _id: string
  sender: string | ApiPostUser
  recipient: string
  status: 'pending' | 'accepted' | 'rejected'
  createdAt: string
}
interface FollowRequestsResponse { success: true; requests: ApiFollowRequest[] }
interface FollowRequestMutationResponse { success: true; requested?: boolean; cancelled?: boolean }
const DEFAULT_PREFERENCES: UserPreferences = { privateAccount: false, whoCanMessage: 'everyone', activityVisibility: 'everyone', notifyLikes: true, notifyComments: true, notifyFollows: true, theme: 'light' }
const mongoIdPattern = /^[a-f\d]{24}$/i

interface ApiPostUser {
  _id: string
  username: string
  profilePicture?: string
  fullName?: string
}

interface ApiComment {
  _id: string
  user: string | ApiPostUser
  text: string
  createdAt: string
}

interface ApiPost {
  _id: string
  user: string | ApiPostUser
  caption: string
  imageUrl: string
  likes: string[]
  comments: ApiComment[]
  createdAt: string
}

interface PostsResponse {
  success: true
  posts: ApiPost[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

interface PostMutationResponse { success: true; post: ApiPost }
interface LikeMutationResponse { success: true; likeCount: number; liked: boolean }
interface CommentMutationResponse { success: true; comment: ApiComment }

interface ApiStory {
  _id: string
  user: string | ApiPostUser
  imageUrl: string
  viewerCount?: number
  viewedByMe?: boolean
  expiresAt: string
  createdAt: string
}

interface StoriesResponse { success: true; stories: ApiStory[] }
interface StoryMutationResponse { success: true; story: ApiStory }
interface StoryViewResponse { success: true; storyId: string; viewerCount: number; viewed: boolean }

interface ApiNotificationPost {
  _id: string
  imageUrl?: string
  caption?: string
}

interface ApiNotification {
  _id: string
  recipient: string
  sender: string | ApiPostUser
  type: 'follow' | 'like' | 'comment'
  post?: string | ApiNotificationPost | null
  message?: string
  commentText?: string
  eventKey: string
  isRead: boolean
  createdAt: string
}

interface NotificationsResponse {
  success: true
  notifications: ApiNotification[]
  unreadCount: number
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

interface NotificationReadResponse { success: true; notification: ApiNotification }
interface MarkAllReadResponse { success: true; modifiedCount: number }

interface ApiMessage {
  _id: string
  conversation: string
  sender: string | ApiPostUser
  receiver: string | ApiPostUser
  text: string
  isRead?: boolean
  createdAt: string
}

interface ApiConversation {
  _id: string
  participants: Array<string | ApiPostUser>
  lastMessage?: ApiMessage | null
  unreadCount?: number
  updatedAt: string
}

interface ConversationsResponse { success: true; conversations: ApiConversation[] }
interface ConversationMutationResponse { success: true; conversation: ApiConversation }
interface MessagesResponse {
  success: true
  messages: ApiMessage[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}
interface MessageReadResponse { success: true; message: ApiMessage }

function apiMessageToMessage(value: ApiMessage): DirectMessage {
  const senderId = idString(value.sender)
  const receiverId = idString(value.receiver)
  const isRead = value.isRead === true
  return {
    id: value._id,
    senderId,
    receiverId,
    text: value.text,
    createdAt: value.createdAt,
    isRead,
    readBy: isRead ? [senderId, receiverId] : [senderId],
  }
}

function apiConversationToConversation(value: ApiConversation, currentUserId: string): Conversation {
  const other = (value.participants ?? []).find((entry) => idString(entry) !== currentUserId)
  const participantId = other ? idString(other) : currentUserId
  const participantObj = other && typeof other !== 'string' ? other : null
  const participant: Person | undefined = participantObj
    ? {
      id: idString(participantObj._id),
      username: participantObj.username,
      name: participantObj.fullName ?? participantObj.username,
      avatar: participantObj.profilePicture ?? '',
    }
    : undefined
  const lastMessage = value.lastMessage ? apiMessageToMessage(value.lastMessage) : null
  return {
    id: value._id,
    participantId,
    participant,
    messages: [],
    lastMessage,
    unreadCount: typeof value.unreadCount === 'number' ? value.unreadCount : 0,
    messagesLoaded: false,
    hasMoreMessages: false,
    messagesPage: 0,
    updatedAt: value.updatedAt,
  }
}

interface ApiProfileConnection {
  id: string
  username: string
  fullName: string
  profilePicture?: string
}

export interface RemoteUserProfile {
  id: string
  username: string
  fullName: string
  bio: string
  profilePicture: string
  isPrivate: boolean
  followerCount: number
  followingCount: number
  isFollowing: boolean
  hasPendingFollowRequest: boolean
  canViewPosts: boolean
  followers?: Person[]
  following?: Person[]
}

interface UserProfileResponse {
  success: true
  user: {
    id: string
    username: string
    fullName: string
    bio: string
    profilePicture: string
    isPrivate: boolean
    followerCount: number
    followingCount: number
    isFollowing: boolean
    hasPendingFollowRequest?: boolean
    canViewPosts: boolean
    followers?: ApiProfileConnection[]
    following?: ApiProfileConnection[]
  }
}

interface UserConnectionsResponse {
  success: true
  type: 'followers' | 'following'
  users: ApiProfileConnection[]
}

function apiConnectionToPerson(entry: ApiProfileConnection): Person {
  return {
    id: entry.id,
    username: entry.username,
    name: entry.fullName ?? entry.username,
    avatar: entry.profilePicture ?? '',
  }
}

function mergeMessages(current: DirectMessage[], incoming: DirectMessage[]): DirectMessage[] {
  return [...new Map([...current, ...incoming].map((message) => [message.id, message])).values()]
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
}

function apiStoryToStory(value: ApiStory): Story {
  const owner = typeof value.user === 'string' ? { _id: value.user, username: 'unknown' } : value.user
  const userId = idString(owner._id)
  return {
    id: value._id,
    userId,
    user: {
      id: userId,
      username: owner.username,
      name: owner.fullName ?? owner.username,
      avatar: owner.profilePicture ?? '',
    },
    image: value.imageUrl,
    viewerCount: typeof value.viewerCount === 'number' ? value.viewerCount : 0,
    viewedByMe: value.viewedByMe === true,
    createdAt: value.createdAt,
    expiresAt: value.expiresAt,
  }
}

function apiNotificationToNotification(value: ApiNotification): SocialNotification {
  const sender = typeof value.sender === 'string' ? null : value.sender
  const post = value.post && typeof value.post === 'object' ? value.post : null
  const postId = value.post ? (typeof value.post === 'string' ? value.post : value.post._id) : undefined
  return {
    id: value._id,
    eventKey: value.eventKey,
    recipientId: idString(value.recipient),
    actorId: idString(value.sender),
    actorUsername: sender?.username ?? 'Socialy user',
    actorAvatar: sender?.profilePicture ?? '',
    type: value.type,
    postId,
    postImageUrl: post?.imageUrl,
    message: value.message ?? '',
    commentText: value.commentText ?? '',
    createdAt: value.createdAt,
    read: value.isRead === true,
  }
}

function mapApiFollowRequest(entry: ApiFollowRequest): IncomingFollowRequest | null {
  const senderObj = typeof entry.sender === 'string' ? null : entry.sender
  const requesterId = idString(entry.sender)
  if (!senderObj) return null
  return {
    id: entry._id,
    requesterId,
    targetId: idString(entry.recipient),
    createdAt: entry.createdAt,
    requester: {
      id: requesterId,
      username: senderObj.username,
      name: senderObj.fullName ?? senderObj.username,
      avatar: senderObj.profilePicture ?? '',
    },
  }
}

function idString(value: string | { _id?: string; toString(): string }): string {
  return typeof value === 'string' ? value : value._id ?? value.toString()
}

function apiCommentToComment(comment: ApiComment) {
  const author = typeof comment.user === 'string' ? null : comment.user
  return {
    id: comment._id,
    authorId: idString(comment.user),
    authorAvatar: author?.profilePicture,
    username: author?.username ?? 'Socialy user',
    text: comment.text,
    createdAt: comment.createdAt,
  }
}

function apiPostToPost(value: ApiPost): Post {
  const owner = typeof value.user === 'string' ? { _id: value.user, username: 'unknown' } : value.user
  const likedBy = [...new Set((value.likes ?? []).map((id) => idString(id)))]
  const created = Date.parse(value.createdAt)
  const age = Math.max(0, Date.now() - (Number.isFinite(created) ? created : Date.now()))
  const time = age < 60_000 ? 'JUST NOW' : age < 3_600_000 ? `${Math.floor(age / 60_000)} MINUTES AGO` : age < 86_400_000 ? `${Math.floor(age / 3_600_000)} HOURS AGO` : `${Math.floor(age / 86_400_000)} DAYS AGO`
  return {
    id: value._id,
    user: { id: idString(owner._id), username: owner.username, name: owner.fullName ?? owner.username, avatar: owner.profilePicture ?? '' },
    image: value.imageUrl,
    caption: value.caption ?? '',
    likes: likedBy.length,
    likedBy,
    commentCount: (value.comments ?? []).length,
    comments: (value.comments ?? []).map(apiCommentToComment),
    time,
    createdAt: value.createdAt,
  }
}

function mergePosts(current: Post[], incoming: Post[]): Post[] {
  return [...new Map([...current, ...incoming].map((post) => [post.id, post])).values()]
    .sort((a, b) => Date.parse(b.createdAt ?? '') - Date.parse(a.createdAt ?? ''))
}

function uniquePosts(posts: Post[]) {
  return [...new Map(posts.map((post) => [post.id, post])).values()]
}

interface SaveMutationResponse { success: true; saved: boolean; postId: string }

interface SocialContextValue {
  posts: Post[]
  postsLoading: boolean
  postsError: string
  hasMorePosts: boolean
  loadMorePosts: () => Promise<string | null>
  loadUserPosts: (userId: string) => Promise<string | null>
  loadMoreUserPosts: (userId: string) => Promise<string | null>
  hasMoreUserPosts: (userId: string) => boolean
  isUserPostsLoading: (userId: string) => boolean
  explorePosts: Post[]
  exploreLoading: boolean
  exploreError: string
  hasMoreExplorePosts: boolean
  loadExplorePosts: () => Promise<string | null>
  loadMoreExplorePosts: () => Promise<string | null>
  userPostCounts: Record<string, number>
  addPost: (details: { caption: string; imageUrl: string }) => Promise<string | null>
  updatePosts: (updater: (posts: Post[]) => Post[]) => void
  canManagePost: (postId: string) => boolean
  editPost: (postId: string, details: { caption: string; imageUrl: string }) => Promise<string | null>
  deletePost: (postId: string) => Promise<string | null>
  toggleSavedPost: (postId: string) => Promise<string | null>
  isPostSaved: (postId: string) => boolean
  savedPosts: Post[]
  savedPostsLoading: boolean
  savedPostsError: string
  hasMoreSavedPosts: boolean
  refreshSavedPosts: (force?: boolean) => Promise<string | null>
  loadMoreSavedPosts: () => Promise<string | null>
  toggleLike: (postId: string) => Promise<string | null>
  isPostLiked: (postId: string) => boolean
  addComment: (postId: string, text: string) => Promise<string | null>
  deleteComment: (postId: string, commentId: string) => Promise<string | null>
  profiles: Person[]
  loadUserProfile: (userId: string) => Promise<string | null>
  loadUserConnections: (userId: string, type: 'followers' | 'following') => Promise<string | null>
  followingByUser: FollowGraph
  isFollowing: (profileId: string) => boolean
  toggleFollow: (profileId: string) => Promise<string | null>
  isFollowActionPending: (profileId: string) => boolean
  followersOf: (profileId: string) => Person[]
  followingFor: (profileId: string) => Person[]
  followerCount: (profileId: string) => number
  followingCount: (profileId: string) => number
  notifications: SocialNotification[]
  unreadNotificationCount: number
  notificationsLoading: boolean
  notificationsError: string
  hasMoreNotifications: boolean
  refreshNotifications: (force?: boolean) => Promise<string | null>
  loadMoreNotifications: () => Promise<string | null>
  markNotificationRead: (notificationId: string) => Promise<void>
  markAllNotificationsRead: () => Promise<void>
  conversations: Conversation[]
  conversationsLoading: boolean
  messagesError: string
  socketConnected: boolean
  unreadMessageCount: number
  refreshConversations: (force?: boolean) => Promise<string | null>
  startConversation: (participantId: string) => Promise<string | null>
  loadConversationMessages: (conversationId: string, page?: number) => Promise<string | null>
  joinConversation: (conversationId: string) => void
  leaveConversation: (conversationId: string) => void
  sendMessage: (conversationId: string, text: string) => Promise<string | null>
  markMessageRead: (messageId: string) => Promise<void>
  markConversationRead: (conversationId: string) => Promise<void>
  preferences: UserPreferences
  updatePreferences: (updates: Partial<UserPreferences>) => Promise<string | null>
  canMessage: (profileId: string) => boolean
  canViewProfilePosts: (profileId: string) => boolean
  stories: Story[]
  storiesLoading: boolean
  storiesError: string
  refreshStories: () => Promise<string | null>
  loadUserStories: (userId: string) => Promise<string | null>
  addStory: (imageUrl: string) => Promise<string | null>
  deleteStory: (storyId: string) => Promise<string | null>
  markStoryViewed: (storyId: string) => Promise<void>
  isStoryViewed: (storyId: string) => boolean
  blockedUserIds: string[]
  isBlocked: (profileId: string) => boolean
  blockUser: (profileId: string) => Promise<string | null>
  unblockUser: (profileId: string) => Promise<string | null>
  reportUser: (profileId: string, reason?: string, description?: string) => Promise<string | null>
  incomingFollowRequests: IncomingFollowRequest[]
  refreshFollowRequests: (force?: boolean) => Promise<string | null>
  hasPendingFollowRequest: (profileId: string) => boolean
  cancelFollowRequest: (profileId: string) => Promise<string | null>
  acceptFollowRequest: (requestId: string) => Promise<string | null>
  rejectFollowRequest: (requestId: string) => Promise<string | null>
  isActivityVisible: (profileId: string) => boolean
}

const SocialContext = createContext<SocialContextValue | null>(null)

export function SocialProvider({ children }: { children: ReactNode }) {
  const { user, accounts, changeFollow, changeBlock, refreshMe } = useAuth()
  const [profileDetailsById, setProfileDetailsById] = useState<Record<string, RemoteUserProfile>>({})
  const profileDetailsRequests = useRef(new Map<string, Promise<string | null>>())
  const pendingFollowIds = useRef(new Set<string>())
  const [pendingFollowList, setPendingFollowList] = useState<string[]>([])
  const [posts, setPosts] = useState<Post[]>([])
  const [postsLoading, setPostsLoading] = useState(true)
  const [postsError, setPostsError] = useState('')
  const [feedPage, setFeedPage] = useState(1)
  const [hasMorePosts, setHasMorePosts] = useState(false)
  const [explorePostIds, setExplorePostIds] = useState<string[]>([])
  const [exploreLoading, setExploreLoading] = useState(false)
  const [exploreError, setExploreError] = useState('')
  const [explorePage, setExplorePage] = useState(1)
  const [hasMoreExplorePosts, setHasMoreExplorePosts] = useState(false)
  const [userPostCounts, setUserPostCounts] = useState<Record<string, number>>({})
  const [userPostPagination, setUserPostPagination] = useState<Record<string, { page: number; hasMore: boolean; loading: boolean }>>({})
  const feedRequestPending = useRef(false)
  const exploreRequestPending = useRef(false)
  const profileRequests = useRef(new Map<string, Promise<string | null>>())
  const pendingPostActions = useRef(new Set<string>())
  const [stories, setStories] = useState<Story[]>([])
  const [storiesLoading, setStoriesLoading] = useState(false)
  const [storiesError, setStoriesError] = useState('')
  const [incomingFollowRequestsState, setIncomingFollowRequestsState] = useState<IncomingFollowRequest[]>([])
  const [outgoingRequestIds, setOutgoingRequestIds] = useState<string[]>([])
  const [savedPostIds, setSavedPostIds] = useState<string[]>([])
  const [savedPostsLoading, setSavedPostsLoading] = useState(false)
  const [savedPostsError, setSavedPostsError] = useState('')
  const [savedPostsPage, setSavedPostsPage] = useState(1)
  const [hasMoreSavedPosts, setHasMoreSavedPosts] = useState(false)
  const savedRequestPending = useRef(false)
  const [notifications, setNotifications] = useState<SocialNotification[]>([])
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0)
  const [notificationsLoading, setNotificationsLoading] = useState(false)
  const [notificationsError, setNotificationsError] = useState('')
  const [notificationsPage, setNotificationsPage] = useState(1)
  const [hasMoreNotifications, setHasMoreNotifications] = useState(false)
  const notificationsRequestPending = useRef(false)
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [conversationsLoaded, setConversationsLoaded] = useState(false)
  const [serverUnreadMessageCount, setServerUnreadMessageCount] = useState(0)
  const [conversationsLoading, setConversationsLoading] = useState(false)
  const [messagesError, setMessagesError] = useState('')
  const [socketConnected, setSocketConnected] = useState(false)
  const socketRef = useRef<Socket | null>(null)
  const activeConversationIdRef = useRef<string | null>(null)
  const conversationsLoadedRef = useRef(false)
  const blockedUserIdsRef = useRef<string[]>([])
  const notificationsFetchedAtRef = useRef(0)
  const savedFetchedAtRef = useRef(0)
  const conversationsFetchedAtRef = useRef(0)
  const followRequestsFetchedAtRef = useRef(0)
  const conversationsRequestPending = useRef(false)
  const postsRef = useRef(posts)
  const savedPostIdsRef = useRef(savedPostIds)
  const notificationsRef = useRef(notifications)
  useEffect(() => { postsRef.current = posts }, [posts])
  useEffect(() => { savedPostIdsRef.current = savedPostIds }, [savedPostIds])
  useEffect(() => { notificationsRef.current = notifications }, [notifications])
  useEffect(() => { blockedUserIdsRef.current = user?.blockedUsers ?? [] }, [user?.blockedUsers])
  const [lastActiveByUser] = useState<Record<string, number>>(() => readStored(LAST_ACTIVE_KEY, {}))
  const activityAccountId = user?.id
  useEffect(() => {
    const token = getStoredAuthToken()
    if (!activityAccountId || !token) return
    let active = true
    void apiRequest<PostsResponse>('posts?page=1&limit=10', { token })
      .then((response) => {
        if (!active) return
        setPosts((current) => mergePosts(current, response.posts.map(apiPostToPost)))
        setFeedPage(1)
        setHasMorePosts(response.pagination.page < response.pagination.totalPages)
        setPostsError('')
      })
      .catch((error: unknown) => {
        if (active) setPostsError(error instanceof Error ? error.message : 'Unable to load posts right now.')
      })
      .finally(() => { if (active) setPostsLoading(false) })
    return () => { active = false }
  }, [activityAccountId])
  useEffect(() => {
    const expireStories = () => setStories((current) => {
      const active = current.filter((story) => Date.parse(story.expiresAt) > Date.now())
      return active.length === current.length ? current : active
    })
    const timer = window.setInterval(expireStories, 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const refreshFollowRequests = useCallback(async (force = false): Promise<string | null> => {
    const token = getStoredAuthToken()
    if (!activityAccountId || !token) return null
    if (!force && Date.now() - followRequestsFetchedAtRef.current < 60_000) return null
    try {
      const response = await apiRequest<FollowRequestsResponse>('users/follow-requests', { token })
      followRequestsFetchedAtRef.current = Date.now()
      setIncomingFollowRequestsState(
        response.requests.map(mapApiFollowRequest).filter((item): item is IncomingFollowRequest => Boolean(item)),
      )
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to load follow requests right now.'
    }
  }, [activityAccountId])

  const refreshStories = useCallback(async (): Promise<string | null> => {
    const token = getStoredAuthToken()
    if (!activityAccountId || !token) return null
    setStoriesLoading(true)
    setStoriesError('')
    try {
      const response = await apiRequest<StoriesResponse>('stories', { token })
      const now = Date.now()
      setStories(response.stories.map(apiStoryToStory).filter((story) => Date.parse(story.expiresAt) > now))
      return null
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load stories right now.'
      setStoriesError(message)
      return message
    } finally {
      setStoriesLoading(false)
    }
  }, [activityAccountId])

  const fetchNotificationsPage = useCallback(async (page: number, replace: boolean): Promise<string | null> => {
    const token = getStoredAuthToken()
    if (!activityAccountId || !token) return null
    if (notificationsRequestPending.current) return null
    notificationsRequestPending.current = true
    setNotificationsLoading(true)
    setNotificationsError('')
    try {
      const response = await apiRequest<NotificationsResponse>(`notifications?page=${page}&limit=20`, { token })
      const mapped = response.notifications.map(apiNotificationToNotification)
      setNotifications((current) => {
        if (replace) return mapped
        const combined = [...current, ...mapped]
        return [...new Map(combined.map((item) => [item.id, item])).values()]
      })
      setUnreadNotificationCount(response.unreadCount)
      setNotificationsPage(response.pagination.page)
      setHasMoreNotifications(response.pagination.page < response.pagination.totalPages)
      notificationsFetchedAtRef.current = Date.now()
      return null
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load notifications right now.'
      setNotificationsError(message)
      return message
    } finally {
      notificationsRequestPending.current = false
      setNotificationsLoading(false)
    }
  }, [activityAccountId])

  const refreshNotifications = useCallback((force = false) => {
    if (!force && Date.now() - notificationsFetchedAtRef.current < 60_000) return Promise.resolve(null)
    return fetchNotificationsPage(1, true)
  }, [fetchNotificationsPage])
  const loadMoreNotifications = useCallback(() => (
    hasMoreNotifications ? fetchNotificationsPage(notificationsPage + 1, false) : Promise.resolve(null)
  ), [fetchNotificationsPage, hasMoreNotifications, notificationsPage])

  const refreshConversations = useCallback(async (force = false): Promise<string | null> => {
    const token = getStoredAuthToken()
    if (!activityAccountId || !token) return null
    if (!force && Date.now() - conversationsFetchedAtRef.current < 60_000) return null
    if (conversationsRequestPending.current) return null
    conversationsRequestPending.current = true
    setConversationsLoading(true)
    setMessagesError('')
    try {
      const response = await apiRequest<ConversationsResponse>('conversations', { token })
      conversationsFetchedAtRef.current = Date.now()
      conversationsLoadedRef.current = true
      setConversationsLoaded(true)
      setConversations((current) => {
        const existingById = new Map(current.map((item) => [item.id, item]))
        return response.conversations
          .map((item) => {
            const mapped = apiConversationToConversation(item, activityAccountId)
            const existing = existingById.get(mapped.id)
            return existing
              ? {
                ...mapped,
                messages: existing.messages,
                messagesLoaded: existing.messagesLoaded,
                hasMoreMessages: existing.hasMoreMessages,
                messagesPage: existing.messagesPage,
              }
              : mapped
          })
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      })
      return null
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load conversations right now.'
      setMessagesError(message)
      return message
    } finally {
      conversationsRequestPending.current = false
      setConversationsLoading(false)
    }
  }, [activityAccountId])

  useEffect(() => {
    const token = getStoredAuthToken()
    if (!activityAccountId || !token) return
    let active = true

    void apiRequest<StoriesResponse>('stories', { token })
      .then((response) => {
        if (!active) return
        const now = Date.now()
        setStories(response.stories.map(apiStoryToStory).filter((story) => Date.parse(story.expiresAt) > now))
        setStoriesError('')
      })
      .catch((error: unknown) => {
        if (active) setStoriesError(error instanceof Error ? error.message : 'Unable to load stories right now.')
      })

    void apiRequest<NotificationsResponse>('notifications?page=1&limit=20', { token })
      .then((response) => {
        if (!active) return
        setNotifications(response.notifications.map(apiNotificationToNotification))
        setUnreadNotificationCount(response.unreadCount)
        setNotificationsPage(response.pagination.page)
        setHasMoreNotifications(response.pagination.page < response.pagination.totalPages)
        notificationsFetchedAtRef.current = Date.now()
        setNotificationsError('')
      })
      .catch((error: unknown) => {
        if (active) setNotificationsError(error instanceof Error ? error.message : 'Unable to load notifications right now.')
      })

    void apiRequest<{ success: true; unreadCount: number }>('messages/unread-count', { token })
      .then((response) => {
        if (active) setServerUnreadMessageCount(response.unreadCount)
      })
      .catch(() => { /* Best effort initial badge count. */ })

    return () => { active = false }
  }, [activityAccountId])

  useEffect(() => {
    const token = getStoredAuthToken()
    if (!activityAccountId || !token || !socketBaseUrl) {
      socketRef.current?.disconnect()
      socketRef.current = null
      return
    }

    const socket = io(socketBaseUrl, {
      auth: { token },
      autoConnect: true,
      reconnection: true,
    })
    socketRef.current = socket

    socket.on('connect', () => {
      setSocketConnected(true)
      const activeId = activeConversationIdRef.current
      if (activeId) {
        socket.emit('conversation:join', { conversationId: activeId })
      }
    })

    socket.on('disconnect', () => {
      setSocketConnected(false)
    })

    socket.on('message:new', (payload: { conversationId?: string; message?: ApiMessage }) => {
      if (!payload?.conversationId || !payload?.message) return
      const incoming = apiMessageToMessage(payload.message)
      let foundConversation = false
      setConversations((current) => {
        const next = current.map((item) => {
          if (item.id !== payload.conversationId) return item
          foundConversation = true
          const alreadyExists = item.messages.some((entry) => entry.id === incoming.id)
          const isIncomingForOther = incoming.senderId !== activityAccountId
          const isActiveOpen = activeConversationIdRef.current === item.id
          return {
            ...item,
            messages: mergeMessages(item.messages, [incoming]),
            lastMessage: incoming,
            updatedAt: incoming.createdAt,
            unreadCount: !alreadyExists && isIncomingForOther && !isActiveOpen
              ? item.unreadCount + 1
              : item.unreadCount,
          }
        })
        return next.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      })

      if (!foundConversation) {
        if (!conversationsLoadedRef.current) {
          const isIncomingForOther = incoming.senderId !== activityAccountId
          const isSenderBlocked = blockedUserIdsRef.current.includes(incoming.senderId)
          if (isIncomingForOther && !isSenderBlocked) {
            setServerUnreadMessageCount((count) => count + 1)
          }
          return
        }
        void apiRequest<ConversationsResponse>('conversations', { token })
          .then((response) => {
            setConversations((current) => {
              const byExisting = new Map(current.map((item) => [item.id, item]))
              return response.conversations
                .map((item) => {
                  const mapped = apiConversationToConversation(item, activityAccountId)
                  const existing = byExisting.get(mapped.id)
                  return existing
                    ? { ...mapped, messages: existing.messages, messagesLoaded: existing.messagesLoaded, hasMoreMessages: existing.hasMoreMessages, messagesPage: existing.messagesPage }
                    : mapped
                })
                .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
            })
          })
          .catch(() => { /* Best effort refresh for new conversation. */ })
      }
    })

    socket.on('conversation:updated', (payload: { conversationId?: string; lastMessage?: ApiMessage }) => {
      if (!payload?.conversationId || !payload?.lastMessage) return
      const lastMessage = apiMessageToMessage(payload.lastMessage)
      setConversations((current) => current
        .map((item) => item.id === payload.conversationId ? { ...item, lastMessage, updatedAt: lastMessage.createdAt } : item)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
    })

    socket.on('message:read', (payload: { conversationId?: string; messageId?: string; readerId?: string }) => {
      if (!payload?.conversationId || !payload?.messageId || !payload?.readerId) return
      const readerId = payload.readerId
      setConversations((current) => current.map((item) => {
        if (item.id !== payload.conversationId) return item
        const last = item.lastMessage
        return {
          ...item,
          messages: item.messages.map((message) => (
            message.id === payload.messageId
              ? { ...message, isRead: true, readBy: [...new Set([...message.readBy, readerId])] }
              : message
          )),
          lastMessage: last && last.id === payload.messageId
            ? { ...last, isRead: true, readBy: [...new Set([...last.readBy, readerId])] }
            : last,
        }
      }))
    })

    socket.on('conversation:read', (payload: { conversationId?: string; readerId?: string }) => {
      if (!payload?.conversationId || !payload?.readerId) return
      const readerId = payload.readerId
      setConversations((current) => current.map((item) => {
        if (item.id !== payload.conversationId) return item
        return {
          ...item,
          messages: item.messages.map((message) => (
            message.receiverId === readerId || message.senderId === activityAccountId
              ? { ...message, isRead: true, readBy: [...new Set([...message.readBy, readerId])] }
              : message
          )),
          lastMessage: item.lastMessage && (item.lastMessage.receiverId === readerId || item.lastMessage.senderId === activityAccountId)
            ? { ...item.lastMessage, isRead: true, readBy: [...new Set([...item.lastMessage.readBy, readerId])] }
            : item.lastMessage,
        }
      }))
    })

    return () => {
      socket.disconnect()
      if (socketRef.current === socket) {
        socketRef.current = null
      }
      setSocketConnected(false)
    }
  }, [activityAccountId])
  useEffect(() => {
    if (!activityAccountId) return
    const refresh = () => {
      const current = readStored<Record<string, number>>(LAST_ACTIVE_KEY, {})
      writeStored(LAST_ACTIVE_KEY, { ...current, [activityAccountId]: Date.now() })
    }
    refresh()
    const timer = window.setInterval(refresh, 60_000)
    return () => window.clearInterval(timer)
  }, [activityAccountId])
  const profiles = useMemo(() => {
    const merged = new Map<string, Person>()
    for (const account of accounts) {
      const person = accountToPerson(account)
      merged.set(person.id, person)
    }
    for (const detail of Object.values(profileDetailsById)) {
      if (!merged.has(detail.id)) {
        merged.set(detail.id, {
          id: detail.id,
          username: detail.username,
          name: detail.fullName,
          avatar: detail.profilePicture,
          bio: detail.bio,
          isPrivate: detail.isPrivate,
        })
      }
    }
    return [...merged.values()]
  }, [accounts, profileDetailsById])
  const byId = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles])
  const followingByUser = useMemo(() => {
    const map: FollowGraph = {}
    if (user) map[user.id] = user.following
    for (const detail of Object.values(profileDetailsById)) {
      if (detail.following) map[detail.id] = detail.following.map((person) => person.id)
    }
    return map
  }, [profileDetailsById, user])
  const blockedUserIds = useMemo(() => user?.blockedUsers ?? [], [user?.blockedUsers])
  const isBlocked = useCallback((profileId: string) => Boolean(user && blockedUserIds.includes(profileId)), [blockedUserIds, user])
  const blockedUsernames = useMemo(() => new Set(profiles.filter((profile) => blockedUserIds.includes(profile.id)).map((profile) => profile.username.toLowerCase())), [profiles, blockedUserIds])
  const preferences: UserPreferences = useMemo(() => user
    ? {
      privateAccount: user.isPrivate,
      whoCanMessage: user.whoCanMessage,
      activityVisibility: user.activityVisibility,
      notifyLikes: user.notifyLikes,
      notifyComments: user.notifyComments,
      notifyFollows: user.notifyFollows,
      theme: user.theme,
    }
    : DEFAULT_PREFERENCES, [user])
  const isPrivateAccount = useCallback((profileId: string) => {
    if (user && profileId === user.id) return user.isPrivate
    return profileDetailsById[profileId]?.isPrivate ?? byId.get(profileId)?.isPrivate ?? false
  }, [byId, profileDetailsById, user])
  useEffect(() => { document.documentElement.dataset.theme = preferences.theme }, [preferences.theme])
  const isFollowing = useCallback((profileId: string) => Boolean(user && followingByUser[user.id]?.includes(profileId)), [followingByUser, user])
  const isActivityVisible = useCallback((profileId: string) => {
    if (!user || profileId === user.id || !byId.has(profileId)) return false
    if (Date.now() - (lastActiveByUser[profileId] ?? 0) > 5 * 60_000) return false
    return (followingByUser[user.id] ?? []).includes(profileId)
  }, [byId, followingByUser, lastActiveByUser, user])
  const loadMorePosts = useCallback(async (): Promise<string | null> => {
    if (!user || !hasMorePosts || feedRequestPending.current) return null
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    feedRequestPending.current = true
    setPostsLoading(true)
    setPostsError('')
    try {
      const nextPage = feedPage + 1
      const response = await apiRequest<PostsResponse>(`posts?page=${nextPage}&limit=10`, { token })
      setPosts((current) => mergePosts(current, response.posts.map(apiPostToPost)))
      setFeedPage(response.pagination.page)
      setHasMorePosts(response.pagination.page < response.pagination.totalPages)
      return null
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load more posts right now.'
      setPostsError(message)
      return message
    } finally {
      feedRequestPending.current = false
      setPostsLoading(false)
    }
  }, [feedPage, hasMorePosts, user])
  const fetchUserPostsPage = useCallback(async (userId: string, page: number, replace: boolean): Promise<string | null> => {
    if (!mongoIdPattern.test(userId)) return null
    const requestKey = `${userId}:${page}`
    const existing = profileRequests.current.get(requestKey)
    if (existing) return existing
    const request = (async (): Promise<string | null> => {
      const token = getStoredAuthToken()
      if (!token) return 'Your session has expired. Please log in again.'
      setUserPostPagination((current) => ({
        ...current,
        [userId]: {
          page: current[userId]?.page ?? 1,
          hasMore: current[userId]?.hasMore ?? false,
          loading: true,
        },
      }))
      try {
        const response = await apiRequest<PostsResponse>(`posts/user/${encodeURIComponent(userId)}?page=${page}&limit=12`, { token })
        const mapped = response.posts.map(apiPostToPost)
        setPosts((current) => (replace
          ? mergePosts(current.filter((post) => post.user.id !== userId), mapped)
          : mergePosts(current, mapped)))
        setUserPostCounts((current) => ({ ...current, [userId]: response.pagination.total }))
        setUserPostPagination((current) => ({
          ...current,
          [userId]: {
            page: response.pagination.page,
            hasMore: response.pagination.page < response.pagination.totalPages,
            loading: false,
          },
        }))
        return null
      } catch (error) {
        setUserPostPagination((current) => ({
          ...current,
          [userId]: {
            page: current[userId]?.page ?? 1,
            hasMore: current[userId]?.hasMore ?? false,
            loading: false,
          },
        }))
        return error instanceof Error ? error.message : 'Unable to load this profile’s posts right now.'
      }
    })()
    profileRequests.current.set(requestKey, request)
    void request.finally(() => { profileRequests.current.delete(requestKey) })
    return request
  }, [])
  const loadUserPosts = useCallback((userId: string) => fetchUserPostsPage(userId, 1, true), [fetchUserPostsPage])
  const loadMoreUserPosts = useCallback((userId: string) => {
    const info = userPostPagination[userId]
    if (!info?.hasMore || info.loading) return Promise.resolve(null)
    return fetchUserPostsPage(userId, info.page + 1, false)
  }, [fetchUserPostsPage, userPostPagination])
  const hasMoreUserPosts = useCallback((userId: string) => Boolean(userPostPagination[userId]?.hasMore), [userPostPagination])
  const isUserPostsLoading = useCallback((userId: string) => Boolean(userPostPagination[userId]?.loading), [userPostPagination])
  const fetchExplorePage = useCallback(async (page: number, replace: boolean): Promise<string | null> => {
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    if (exploreRequestPending.current) return null
    exploreRequestPending.current = true
    setExploreLoading(true)
    setExploreError('')
    try {
      const response = await apiRequest<PostsResponse>(`posts/explore?page=${page}&limit=10`, { token })
      const mapped = response.posts.map(apiPostToPost)
      setPosts((current) => mergePosts(current, mapped))
      setExplorePostIds((current) => {
        const incomingIds = mapped.map((post) => post.id)
        return replace ? [...new Set(incomingIds)] : [...new Set([...current, ...incomingIds])]
      })
      setExplorePage(response.pagination.page)
      setHasMoreExplorePosts(response.pagination.page < response.pagination.totalPages)
      return null
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load Explore posts right now.'
      setExploreError(message)
      return message
    } finally {
      exploreRequestPending.current = false
      setExploreLoading(false)
    }
  }, [])
  const loadExplorePosts = useCallback(() => fetchExplorePage(1, true), [fetchExplorePage])
  const loadMoreExplorePosts = useCallback(() => (
    hasMoreExplorePosts ? fetchExplorePage(explorePage + 1, false) : Promise.resolve(null)
  ), [explorePage, fetchExplorePage, hasMoreExplorePosts])
  const loadUserProfile = useCallback((userId: string): Promise<string | null> => {
    if (!mongoIdPattern.test(userId)) return Promise.resolve(null)
    const existing = profileDetailsRequests.current.get(userId)
    if (existing) return existing
    const request = (async (): Promise<string | null> => {
      const token = getStoredAuthToken()
      if (!token) return 'Your session has expired. Please log in again.'
      try {
        const response = await apiRequest<UserProfileResponse>(`users/${encodeURIComponent(userId)}`, { token })
        const detail: RemoteUserProfile = {
          id: response.user.id,
          username: response.user.username,
          fullName: response.user.fullName,
          bio: response.user.bio,
          profilePicture: response.user.profilePicture,
          isPrivate: response.user.isPrivate,
          followerCount: response.user.followerCount,
          followingCount: response.user.followingCount,
          isFollowing: response.user.isFollowing,
          hasPendingFollowRequest: response.user.hasPendingFollowRequest === true,
          canViewPosts: response.user.canViewPosts,
          followers: response.user.followers?.map(apiConnectionToPerson),
          following: response.user.following?.map(apiConnectionToPerson),
        }
        setProfileDetailsById((current) => {
          const prev = current[userId]
          return {
            ...current,
            [userId]: {
              ...detail,
              followers: detail.followers ?? prev?.followers,
              following: detail.following ?? prev?.following,
            },
          }
        })
        setOutgoingRequestIds((current) => (
          detail.hasPendingFollowRequest
            ? [...new Set([...current, userId])]
            : current.filter((id) => id !== userId)
        ))
        return null
      } catch (error) {
        return error instanceof Error ? error.message : 'Unable to load this profile right now.'
      }
    })()
    profileDetailsRequests.current.set(userId, request)
    void request.finally(() => { profileDetailsRequests.current.delete(userId) })
    return request
  }, [])
  const loadUserConnections = useCallback(async (userId: string, type: 'followers' | 'following'): Promise<string | null> => {
    if (!mongoIdPattern.test(userId)) return null
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    try {
      const response = await apiRequest<UserConnectionsResponse>(`users/${encodeURIComponent(userId)}/connections?type=${type}`, { token })
      const mapped = response.users.map(apiConnectionToPerson)
      setProfileDetailsById((current) => {
        const existing = current[userId]
        const fallback = byId.get(userId)
        const base: RemoteUserProfile = existing ?? {
          id: userId,
          username: fallback?.username ?? 'user',
          fullName: fallback?.name ?? 'Socialy user',
          bio: fallback?.bio ?? '',
          profilePicture: fallback?.avatar ?? '',
          isPrivate: Boolean(fallback?.isPrivate),
          followerCount: type === 'followers' ? mapped.length : 0,
          followingCount: type === 'following' ? mapped.length : 0,
          isFollowing: false,
          hasPendingFollowRequest: false,
          canViewPosts: true,
        }
        return {
          ...current,
          [userId]: {
            ...base,
            [type]: mapped,
            ...(type === 'followers' ? { followerCount: mapped.length } : { followingCount: mapped.length }),
          },
        }
      })
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to load connections right now.'
    }
  }, [byId])
  const updatePosts = useCallback((updater: (current: Post[]) => Post[]) => setPosts((current) => uniquePosts(updater(current))), [])
  const addPost = useCallback(async (details: { caption: string; imageUrl: string }): Promise<string | null> => {
    if (!user) return 'You need to be logged in to create a post.'
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    if (pendingPostActions.current.has('create-post')) return 'Your post is still being created.'
    pendingPostActions.current.add('create-post')
    try {
      const response = await apiRequest<PostMutationResponse>('posts', {
        method: 'POST',
        token,
        body: { caption: details.caption.trim(), imageUrl: details.imageUrl.trim() },
      })
      const post = apiPostToPost(response.post)
      setPosts((current) => mergePosts([post], current))
      setUserPostCounts((current) => ({ ...current, [user.id]: (current[user.id] ?? 0) + 1 }))
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to create this post right now.'
    } finally {
      pendingPostActions.current.delete('create-post')
    }
  }, [user])
  const canManagePost = useCallback((postId: string) => Boolean(user && posts.some((post) => post.id === postId && post.user.id === user.id)), [posts, user])
  const editPost = useCallback(async (postId: string, details: { caption: string; imageUrl: string }): Promise<string | null> => {
    if (!user) return 'You need to be logged in to edit posts.'
    if (!postsRef.current.some((post) => post.id === postId && post.user.id === user.id)) return 'You can edit only your own posts.'
    if (!mongoIdPattern.test(postId)) return 'This post is not available on the backend.'
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    const actionKey = `edit:${postId}`
    if (pendingPostActions.current.has(actionKey)) return 'Your changes are already being saved.'
    pendingPostActions.current.add(actionKey)
    try {
      const response = await apiRequest<PostMutationResponse>(`posts/${encodeURIComponent(postId)}`, {
        method: 'PATCH',
        token,
        body: { caption: details.caption.trim(), imageUrl: details.imageUrl.trim() },
      })
      const updated = apiPostToPost(response.post)
      setPosts((current) => mergePosts(current.filter((post) => post.id !== postId), [updated]))
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to update this post right now.'
    } finally {
      pendingPostActions.current.delete(actionKey)
    }
  }, [user])
  const deletePost = useCallback(async (postId: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to delete posts.'
    if (!postsRef.current.some((post) => post.id === postId && post.user.id === user.id)) return 'You can delete only your own posts.'
    if (!mongoIdPattern.test(postId)) return 'This post is not available on the backend.'
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    const actionKey = `delete:${postId}`
    if (pendingPostActions.current.has(actionKey)) return null
    pendingPostActions.current.add(actionKey)
    try {
      await apiRequest<{ success: true }>(`posts/${encodeURIComponent(postId)}`, { method: 'DELETE', token })
      setPosts((current) => current.filter((post) => post.id !== postId))
      setExplorePostIds((current) => current.filter((id) => id !== postId))
      setUserPostCounts((current) => ({ ...current, [user.id]: Math.max(0, (current[user.id] ?? 1) - 1) }))
      setSavedPostIds((current) => current.filter((id) => id !== postId))
      setNotifications((current) => current.filter((notification) => notification.postId !== postId))
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to delete this post right now.'
    } finally {
      pendingPostActions.current.delete(actionKey)
    }
  }, [user])
  const fetchSavedPostsPage = useCallback(async (page: number, replace: boolean): Promise<string | null> => {
    const token = getStoredAuthToken()
    if (!activityAccountId || !token) return null
    if (savedRequestPending.current) return null
    savedRequestPending.current = true
    setSavedPostsLoading(true)
    setSavedPostsError('')
    try {
      const response = await apiRequest<PostsResponse>(`posts/saved?page=${page}&limit=20`, { token })
      const mapped = response.posts.map(apiPostToPost)
      setPosts((current) => mergePosts(current, mapped))
      setSavedPostIds((current) => {
        const incoming = mapped.map((post) => post.id)
        return replace ? [...new Set(incoming)] : [...new Set([...current, ...incoming])]
      })
      setSavedPostsPage(response.pagination.page)
      setHasMoreSavedPosts(response.pagination.page < response.pagination.totalPages)
      savedFetchedAtRef.current = Date.now()
      return null
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load saved posts right now.'
      setSavedPostsError(message)
      return message
    } finally {
      savedRequestPending.current = false
      setSavedPostsLoading(false)
    }
  }, [activityAccountId])

  const refreshSavedPosts = useCallback((force = false) => {
    if (!force && Date.now() - savedFetchedAtRef.current < 60_000) return Promise.resolve(null)
    return fetchSavedPostsPage(1, true)
  }, [fetchSavedPostsPage])
  const loadMoreSavedPosts = useCallback(() => (
    hasMoreSavedPosts ? fetchSavedPostsPage(savedPostsPage + 1, false) : Promise.resolve(null)
  ), [fetchSavedPostsPage, hasMoreSavedPosts, savedPostsPage])

  const isPostSaved = useCallback((postId: string) => Boolean(user && savedPostIds.includes(postId)), [savedPostIds, user])
  const toggleSavedPost = useCallback(async (postId: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to save posts.'
    if (!mongoIdPattern.test(postId)) return 'This post is not available on the backend.'
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    const actionKey = `save:${postId}`
    if (pendingPostActions.current.has(actionKey)) return null
    const alreadySaved = savedPostIdsRef.current.includes(postId)
    pendingPostActions.current.add(actionKey)
    try {
      const response = await apiRequest<SaveMutationResponse>(`posts/${encodeURIComponent(postId)}/save`, {
        method: alreadySaved ? 'DELETE' : 'POST',
        token,
      })
      setSavedPostIds((current) => (
        response.saved
          ? [...new Set([postId, ...current])]
          : current.filter((id) => id !== postId)
      ))
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to update saved post right now.'
    } finally {
      pendingPostActions.current.delete(actionKey)
    }
  }, [user])
  const isPostLiked = useCallback((postId: string) => Boolean(user && posts.find((post) => post.id === postId)?.likedBy?.includes(user.id)), [posts, user])
  const loadUserStories = useCallback(async (userId: string): Promise<string | null> => {
    if (!mongoIdPattern.test(userId)) return null
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    try {
      const response = await apiRequest<StoriesResponse>(`stories/user/${encodeURIComponent(userId)}`, { token })
      const now = Date.now()
      const mapped = response.stories.map(apiStoryToStory).filter((story) => Date.parse(story.expiresAt) > now)
      setStories((current) => {
        const merged = [...current.filter((story) => story.userId !== userId), ...mapped]
        return [...new Map(merged.map((story) => [story.id, story])).values()]
      })
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to load stories for this user right now.'
    }
  }, [])

  const addStory = useCallback(async (imageUrl: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to create a story.'
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    if (pendingPostActions.current.has('create-story')) return 'Your story is still being uploaded.'
    pendingPostActions.current.add('create-story')
    try {
      const response = await apiRequest<StoryMutationResponse>('stories', {
        method: 'POST',
        token,
        body: { imageUrl: imageUrl.trim() },
      })
      const created = apiStoryToStory(response.story)
      setStories((current) => [created, ...current.filter((story) => story.id !== created.id)])
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to create story right now.'
    } finally {
      pendingPostActions.current.delete('create-story')
    }
  }, [user])

  const deleteStory = useCallback(async (storyId: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to delete a story.'
    if (!mongoIdPattern.test(storyId)) return 'This story is not available on the backend.'
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    const actionKey = `delete-story:${storyId}`
    if (pendingPostActions.current.has(actionKey)) return null
    pendingPostActions.current.add(actionKey)
    try {
      await apiRequest<{ success: true }>(`stories/${encodeURIComponent(storyId)}`, { method: 'DELETE', token })
      setStories((current) => current.filter((story) => story.id !== storyId))
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to delete story right now.'
    } finally {
      pendingPostActions.current.delete(actionKey)
    }
  }, [user])

  const markStoryViewed = useCallback(async (storyId: string): Promise<void> => {
    if (!user || !mongoIdPattern.test(storyId)) return
    const token = getStoredAuthToken()
    if (!token) return
    const actionKey = `view-story:${storyId}`
    if (pendingPostActions.current.has(actionKey)) return
    const existing = stories.find((story) => story.id === storyId)
    if (existing?.viewedByMe) return

    pendingPostActions.current.add(actionKey)
    setStories((current) => current.map((story) => (
      story.id === storyId && !story.viewedByMe
        ? { ...story, viewedByMe: true, viewerCount: story.viewerCount + 1 }
        : story
    )))
    try {
      const response = await apiRequest<StoryViewResponse>(`stories/${encodeURIComponent(storyId)}/view`, {
        method: 'POST',
        token,
      })
      setStories((current) => current.map((story) => (
        story.id === storyId
          ? { ...story, viewedByMe: response.viewed, viewerCount: response.viewerCount }
          : story
      )))
    } catch {
      // If story expired (404), prune it on next refresh or let expiry timer handle it.
    } finally {
      pendingPostActions.current.delete(actionKey)
    }
  }, [stories, user])

  const isStoryViewed = useCallback((storyId: string) => Boolean(stories.find((story) => story.id === storyId)?.viewedByMe), [stories])
  const visibleStories = useMemo(() => stories.filter((story) => !blockedUserIds.includes(story.userId)), [blockedUserIds, stories])
  const displayPosts = useMemo(() => posts.filter((post) => !blockedUserIds.includes(post.user.id)).map((post) => ({
    ...post,
    user: byId.get(post.user.id) ?? post.user,
    comments: post.comments.filter((comment) => !blockedUsernames.has((comment.authorId ? byId.get(comment.authorId)?.username : comment.username)?.toLowerCase() ?? '')).map((comment) => {
      if (!comment.authorId) return comment
      const author = byId.get(comment.authorId)
      return author ? { ...comment, username: author.username, authorAvatar: author.avatar } : comment
    }),
  })), [posts, blockedUserIds, blockedUsernames, byId])
  const explorePosts = useMemo(() => {
    const postById = new Map(displayPosts.map((post) => [post.id, post]))
    return explorePostIds.map((id) => postById.get(id)).filter((post): post is Post => Boolean(post))
  }, [displayPosts, explorePostIds])
  const savedPosts = useMemo(() => {
    if (!user) return []
    const byPostId = new Map(displayPosts.map((post) => [post.id, post]))
    return savedPostIds.map((id) => byPostId.get(id)).filter((post): post is Post => Boolean(post))
  }, [displayPosts, savedPostIds, user])
  const blockUser = useCallback(async (profileId: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to block users.'
    if (profileId === user.id) return 'You cannot block yourself.'
    if (!mongoIdPattern.test(profileId)) return 'This profile cannot be blocked through the backend.'
    const error = await changeBlock(profileId, true)
    if (error) return error
    setProfileDetailsById((current) => {
      const next = { ...current }
      delete next[profileId]
      return next
    })
    void refreshStories()
    return null
  }, [changeBlock, refreshStories, user])
  const unblockUser = useCallback(async (profileId: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to unblock users.'
    if (profileId === user.id) return 'You cannot unblock yourself.'
    if (!mongoIdPattern.test(profileId)) return 'This profile cannot be unblocked through the backend.'
    const error = await changeBlock(profileId, false)
    if (error) return error
    void loadUserProfile(profileId)
    void refreshStories()
    return null
  }, [changeBlock, loadUserProfile, refreshStories, user])
  const reportUser = useCallback(async (profileId: string, reason = 'Inappropriate behavior', description = ''): Promise<string | null> => {
    if (!user) return 'You need to be logged in to report users.'
    if (profileId === user.id) return 'You cannot report yourself.'
    if (!mongoIdPattern.test(profileId)) return 'This user cannot be reported through the backend.'
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    try {
      await apiRequest<{ success: true; message: string }>(`users/${encodeURIComponent(profileId)}/report`, {
        method: 'POST',
        token,
        body: { reason, description },
      })
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to submit report right now.'
    }
  }, [user])
  const hasPendingFollowRequest = useCallback((profileId: string) => Boolean(
    user && (outgoingRequestIds.includes(profileId) || profileDetailsById[profileId]?.hasPendingFollowRequest),
  ), [outgoingRequestIds, profileDetailsById, user])

  const sendFollowRequest = useCallback(async (profileId: string): Promise<string | null> => {
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    try {
      await apiRequest<FollowRequestMutationResponse>(`users/${encodeURIComponent(profileId)}/follow-request`, {
        method: 'POST',
        token,
      })
      setOutgoingRequestIds((current) => [...new Set([...current, profileId])])
      setProfileDetailsById((current) => current[profileId]
        ? { ...current, [profileId]: { ...current[profileId], hasPendingFollowRequest: true } }
        : current)
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to send follow request right now.'
    }
  }, [])

  const cancelFollowRequest = useCallback(async (profileId: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to cancel follow requests.'
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    try {
      await apiRequest<FollowRequestMutationResponse>(`users/${encodeURIComponent(profileId)}/follow-request`, {
        method: 'DELETE',
        token,
      })
      setOutgoingRequestIds((current) => current.filter((id) => id !== profileId))
      setProfileDetailsById((current) => current[profileId]
        ? { ...current, [profileId]: { ...current[profileId], hasPendingFollowRequest: false } }
        : current)
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to cancel follow request right now.'
    }
  }, [user])

  const clearFollowRequestNotification = useCallback((recipientId: string, requesterId: string) => {
    const eventKey = `follow_request:${recipientId}:${requesterId}`
    const hadUnread = notificationsRef.current.some(
      (notification) => notification.eventKey === eventKey && !notification.read,
    )
    setNotifications((current) => current.filter(
      (notification) => notification.eventKey !== eventKey,
    ))
    if (hadUnread) {
      setUnreadNotificationCount((count) => Math.max(0, count - 1))
    }
  }, [])

  const acceptFollowRequest = useCallback(async (requestId: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to accept follow requests.'
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    try {
      await apiRequest<{ success: true }>(`users/follow-requests/${encodeURIComponent(requestId)}/accept`, {
        method: 'PATCH',
        token,
      })
      const accepted = incomingFollowRequestsState.find((item) => item.id === requestId)
      setIncomingFollowRequestsState((current) => current.filter((item) => item.id !== requestId))
      if (accepted) {
        clearFollowRequestNotification(user.id, accepted.requesterId)
      }
      await refreshMe()
      void refreshNotifications(true)
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to accept follow request right now.'
    }
  }, [clearFollowRequestNotification, incomingFollowRequestsState, refreshMe, refreshNotifications, user])

  const rejectFollowRequest = useCallback(async (requestId: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to reject follow requests.'
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    try {
      await apiRequest<{ success: true }>(`users/follow-requests/${encodeURIComponent(requestId)}/reject`, {
        method: 'PATCH',
        token,
      })
      const rejected = incomingFollowRequestsState.find((item) => item.id === requestId)
      setIncomingFollowRequestsState((current) => current.filter((item) => item.id !== requestId))
      if (rejected) {
        clearFollowRequestNotification(user.id, rejected.requesterId)
      }
      void refreshNotifications(true)
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to reject follow request right now.'
    }
  }, [clearFollowRequestNotification, incomingFollowRequestsState, refreshNotifications, user])
  const toggleLike = useCallback(async (postId: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to like posts.'
    if (!mongoIdPattern.test(postId)) return 'This post is not available on the backend.'
    const post = postsRef.current.find((item) => item.id === postId)
    if (!post) return 'This post is no longer available.'
    const actionKey = `like:${postId}`
    if (pendingPostActions.current.has(actionKey)) return null
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    const alreadyLiked = Boolean(post.likedBy?.includes(user.id))
    pendingPostActions.current.add(actionKey)
    try {
      const response = await apiRequest<LikeMutationResponse>(`posts/${encodeURIComponent(postId)}/like`, { method: alreadyLiked ? 'DELETE' : 'POST', token })
      if (response.liked !== !alreadyLiked) return 'The like status could not be confirmed. Please refresh and try again.'
      setPosts((current) => current.map((item) => item.id === postId ? {
        ...item,
        likes: response.likeCount,
        likedBy: response.liked ? [...new Set([...(item.likedBy ?? []), user.id])] : (item.likedBy ?? []).filter((id) => id !== user.id),
      } : item))
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to update this like right now.'
    } finally {
      pendingPostActions.current.delete(actionKey)
    }
  }, [user])
  const addComment = useCallback(async (postId: string, text: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to comment.'
    if (!text.trim()) return 'Comment cannot be empty.'
    if (text.trim().length > 1000) return 'Comment cannot exceed 1000 characters.'
    if (!mongoIdPattern.test(postId)) return 'This post is not available on the backend.'
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    const actionKey = `comment:${postId}`
    if (pendingPostActions.current.has(actionKey)) return 'Please wait for the current comment to finish.'
    pendingPostActions.current.add(actionKey)
    try {
      const response = await apiRequest<CommentMutationResponse>(`posts/${encodeURIComponent(postId)}/comments`, { method: 'POST', token, body: { text: text.trim() } })
      const comment = apiCommentToComment(response.comment)
      setPosts((current) => current.map((item) => item.id === postId && !item.comments.some((existing) => existing.id === comment.id)
        ? { ...item, comments: [...item.comments, comment], commentCount: (item.commentCount ?? item.comments.length) + 1 }
        : item))
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to add this comment right now.'
    } finally {
      pendingPostActions.current.delete(actionKey)
    }
  }, [user])
  const deleteComment = useCallback(async (postId: string, commentId: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to delete comments.'
    const post = postsRef.current.find((item) => item.id === postId)
    const comment = post?.comments.find((item) => item.id === commentId)
    if (!comment) return 'This comment is no longer available.'
    if (comment.authorId !== user.id) return 'You can delete only your own comments.'
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    const actionKey = `delete-comment:${postId}:${commentId}`
    if (pendingPostActions.current.has(actionKey)) return null
    pendingPostActions.current.add(actionKey)
    try {
      await apiRequest<{ success: true }>(`posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE', token })
      setPosts((current) => current.map((item) => item.id === postId ? { ...item, comments: item.comments.filter((entry) => entry.id !== commentId), commentCount: Math.max(0, (item.commentCount ?? item.comments.length) - 1) } : item))
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to delete this comment right now.'
    } finally {
      pendingPostActions.current.delete(actionKey)
    }
  }, [user])
  const visibleNotifications = useMemo(
    () => notifications.filter((notification) => !blockedUserIds.includes(notification.actorId)),
    [notifications, blockedUserIds],
  )
  const incomingFollowRequests = useMemo(
    () => incomingFollowRequestsState.filter((request) => !blockedUserIds.includes(request.requesterId)),
    [blockedUserIds, incomingFollowRequestsState],
  )
  const updatePreferences = useCallback(async (updates: Partial<UserPreferences>): Promise<string | null> => {
    if (!user) return 'You need to be logged in to update preferences.'
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    try {
      await apiRequest<{ success: true }>('users/me/preferences', {
        method: 'PATCH',
        token,
        body: updates,
      })
      await refreshMe()
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to update preferences right now.'
    }
  }, [refreshMe, user])
  const canMessage = useCallback((profileId: string) => {
    if (!user || profileId === user.id) return false
    if (blockedUserIds.includes(profileId)) return false
    return true
  }, [blockedUserIds, user])
  const canViewProfilePosts = useCallback((profileId: string) => {
    if (!user || profileId === user.id || profileId === 'you') return true
    if (isBlocked(profileId)) return false
    const detail = profileDetailsById[profileId]
    if (detail) return detail.canViewPosts
    if (!isPrivateAccount(profileId)) return true
    return user.following.includes(profileId)
  }, [isBlocked, isPrivateAccount, profileDetailsById, user])
  const markNotificationRead = useCallback(async (notificationId: string): Promise<void> => {
    if (!user || !mongoIdPattern.test(notificationId)) return
    const target = notificationsRef.current.find((item) => item.id === notificationId)
    if (!target || target.read) return
    const token = getStoredAuthToken()
    if (!token) return
    const actionKey = `read-notif:${notificationId}`
    if (pendingPostActions.current.has(actionKey)) return
    pendingPostActions.current.add(actionKey)
    setNotifications((current) => current.map((item) => item.id === notificationId ? { ...item, read: true } : item))
    setUnreadNotificationCount((count) => Math.max(0, count - 1))
    try {
      await apiRequest<NotificationReadResponse>(`notifications/${encodeURIComponent(notificationId)}/read`, {
        method: 'PATCH',
        token,
      })
    } catch {
      void refreshNotifications()
    } finally {
      pendingPostActions.current.delete(actionKey)
    }
  }, [refreshNotifications, user])
  const markAllNotificationsRead = useCallback(async (): Promise<void> => {
    if (!user || unreadNotificationCount === 0) return
    const token = getStoredAuthToken()
    if (!token) return
    if (pendingPostActions.current.has('read-all-notifs')) return
    pendingPostActions.current.add('read-all-notifs')
    setNotifications((current) => current.map((item) => ({ ...item, read: true })))
    setUnreadNotificationCount(0)
    try {
      await apiRequest<MarkAllReadResponse>('notifications/read-all', { method: 'PATCH', token })
    } catch {
      void refreshNotifications()
    } finally {
      pendingPostActions.current.delete('read-all-notifs')
    }
  }, [refreshNotifications, unreadNotificationCount, user])
  const visibleConversations = useMemo(
    () => conversations.filter((conversation) => !blockedUserIds.includes(conversation.participantId)),
    [conversations, blockedUserIds],
  )
  const unreadMessageCount = conversationsLoaded
    ? visibleConversations.reduce((total, conversation) => total + conversation.unreadCount, 0)
    : serverUnreadMessageCount

  const startConversation = useCallback(async (participantId: string): Promise<string | null> => {
    if (!user || !canMessage(participantId) || !mongoIdPattern.test(participantId)) return null
    const token = getStoredAuthToken()
    if (!token) {
      setMessagesError('Your session has expired. Please log in again.')
      return null
    }
    setMessagesError('')
    try {
      const response = await apiRequest<ConversationMutationResponse>('conversations', {
        method: 'POST',
        token,
        body: { participantId },
      })
      const mapped = apiConversationToConversation(response.conversation, user.id)
      setConversations((current) => {
        const existing = current.find((item) => item.id === mapped.id)
        if (existing) return current
        return [mapped, ...current].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      })
      return mapped.id
    } catch (error) {
      setMessagesError(error instanceof Error ? error.message : 'Unable to start conversation right now.')
      return null
    }
  }, [canMessage, user])

  const loadConversationMessages = useCallback(async (conversationId: string, page = 1): Promise<string | null> => {
    if (!user || !mongoIdPattern.test(conversationId)) return null
    const token = getStoredAuthToken()
    if (!token) return 'Your session has expired. Please log in again.'
    const actionKey = `load-messages:${conversationId}:${page}`
    if (pendingPostActions.current.has(actionKey)) return null
    pendingPostActions.current.add(actionKey)
    try {
      const response = await apiRequest<MessagesResponse>(`conversations/${encodeURIComponent(conversationId)}/messages?page=${page}&limit=30`, { token })
      const mapped = response.messages.map(apiMessageToMessage)
      setConversations((current) => current.map((item) => {
        if (item.id !== conversationId) return item
        return {
          ...item,
          messages: page === 1 && !item.messagesLoaded ? mergeMessages([], mapped) : mergeMessages(item.messages, mapped),
          messagesLoaded: true,
          messagesPage: response.pagination.page,
          hasMoreMessages: response.pagination.page < response.pagination.totalPages,
        }
      }))
      setMessagesError('')
      return null
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load messages right now.'
      setMessagesError(message)
      return message
    } finally {
      pendingPostActions.current.delete(actionKey)
    }
  }, [user])

  const joinConversation = useCallback((conversationId: string) => {
    activeConversationIdRef.current = conversationId
    if (socketRef.current?.connected && mongoIdPattern.test(conversationId)) {
      socketRef.current.emit('conversation:join', { conversationId })
    }
  }, [])

  const leaveConversation = useCallback((conversationId: string) => {
    if (activeConversationIdRef.current === conversationId) {
      activeConversationIdRef.current = null
    }
    if (socketRef.current?.connected && mongoIdPattern.test(conversationId)) {
      socketRef.current.emit('conversation:leave', { conversationId })
    }
  }, [])

  const sendMessage = useCallback(async (conversationId: string, text: string): Promise<string | null> => {
    if (!user || !text.trim()) return null
    const conversation = visibleConversations.find((item) => item.id === conversationId)
    if (!conversation || !canMessage(conversation.participantId)) {
      return 'You cannot send messages to this user.'
    }
    const socket = socketRef.current
    if (!socket || !socket.connected) {
      return 'Real-time connection is unavailable. Reconnecting…'
    }

    const clientMessageId = crypto.randomUUID()
    return new Promise<string | null>((resolve) => {
      socket.emit(
        'message:send',
        { conversationId, text: text.trim(), clientMessageId },
        (ack?: { success?: boolean; message?: ApiMessage | string }) => {
          if (!ack?.success || !ack.message || typeof ack.message === 'string') {
            resolve(typeof ack?.message === 'string' ? ack.message : 'Unable to send message right now.')
            return
          }
          const created = apiMessageToMessage(ack.message)
          setConversations((current) => current
            .map((item) => (
              item.id === conversationId
                ? { ...item, messages: mergeMessages(item.messages, [created]), lastMessage: created, updatedAt: created.createdAt }
                : item
            ))
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
          resolve(null)
        },
      )
    })
  }, [canMessage, user, visibleConversations])

  const markMessageRead = useCallback(async (messageId: string): Promise<void> => {
    if (!user || !mongoIdPattern.test(messageId)) return
    const token = getStoredAuthToken()
    if (!token) return
    const socket = socketRef.current
    if (socket?.connected) {
      socket.emit('message:read', { messageId })
      return
    }
    try {
      await apiRequest<MessageReadResponse>(`messages/${encodeURIComponent(messageId)}/read`, { method: 'PATCH', token })
    } catch {
      /* Best effort. */
    }
  }, [user])

  const markConversationRead = useCallback(async (conversationId: string): Promise<void> => {
    if (!user || !mongoIdPattern.test(conversationId)) return
    const target = conversations.find((item) => item.id === conversationId)
    if (!target) return
    const unreadIncoming = target.messages.filter((message) => message.senderId !== user.id && !message.isRead)
    if (target.unreadCount === 0 && unreadIncoming.length === 0) return

    setConversations((current) => current.map((item) => {
      if (item.id !== conversationId) return item
      return {
        ...item,
        unreadCount: 0,
        messages: item.messages.map((message) => (
          message.senderId !== user.id && !message.isRead
            ? { ...message, isRead: true, readBy: [...new Set([...message.readBy, user.id])] }
            : message
        )),
      }
    }))

    const socket = socketRef.current
    if (socket?.connected) {
      socket.emit('conversation:read', { conversationId })
      return
    }

    const token = getStoredAuthToken()
    if (!token) return
    await Promise.all(
      unreadIncoming.map((message) => apiRequest<MessageReadResponse>(`messages/${encodeURIComponent(message.id)}/read`, { method: 'PATCH', token }).catch(() => null)),
    )
  }, [conversations, user])
  const isFollowActionPending = useCallback((profileId: string) => pendingFollowList.includes(profileId), [pendingFollowList])
  const toggleFollow = useCallback(async (profileId: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to follow users.'
    if (profileId === user.id) return 'You cannot follow yourself.'
    if (isBlocked(profileId)) return 'This follow action is unavailable while this account is blocked.'
    if (!mongoIdPattern.test(profileId)) return 'This profile is a local demo account and cannot be followed through the backend.'
    if (pendingFollowIds.current.has(profileId)) return null

    const isFollowingNow = user.following.includes(profileId)
    const isPendingNow = hasPendingFollowRequest(profileId)
    pendingFollowIds.current.add(profileId)
    setPendingFollowList((current) => [...new Set([...current, profileId])])
    try {
      if (isPendingNow) {
        return await cancelFollowRequest(profileId)
      }
      if (!isFollowingNow && isPrivateAccount(profileId)) {
        return await sendFollowRequest(profileId)
      }
      const error = await changeFollow(profileId, !isFollowingNow)
      if (error && !isFollowingNow && error.includes('private')) {
        return await sendFollowRequest(profileId)
      }
      if (error) return error
      void loadUserProfile(profileId)
      void refreshStories()
      return null
    } finally {
      pendingFollowIds.current.delete(profileId)
      setPendingFollowList((current) => current.filter((id) => id !== profileId))
    }
  }, [cancelFollowRequest, changeFollow, hasPendingFollowRequest, isBlocked, isPrivateAccount, loadUserProfile, refreshStories, sendFollowRequest, user])
  const followersOf = useCallback((profileId: string) => {
    const loaded = profileDetailsById[profileId]?.followers
    if (loaded) return loaded.filter((person) => !blockedUserIds.includes(person.id))
    if (profileId === user?.id) {
      return [...new Set(user.followers)]
        .filter((followerId) => !blockedUserIds.includes(followerId))
        .map((followerId) => byId.get(followerId))
        .filter((profile): profile is Person => Boolean(profile))
    }
    return []
  }, [blockedUserIds, byId, profileDetailsById, user])
  const followingFor = useCallback((profileId: string) => {
    const loaded = profileDetailsById[profileId]?.following
    if (loaded) return loaded.filter((person) => !blockedUserIds.includes(person.id))
    if (profileId === user?.id) {
      return [...new Set(user.following)]
        .filter((followingId) => !blockedUserIds.includes(followingId))
        .map((followingId) => byId.get(followingId))
        .filter((profile): profile is Person => Boolean(profile))
    }
    return []
  }, [blockedUserIds, byId, profileDetailsById, user])
  const followerCount = useCallback((profileId: string) => (
    user && profileId === user.id
      ? user.followers.length
      : profileDetailsById[profileId]?.followerCount ?? 0
  ), [profileDetailsById, user])
  const followingCount = useCallback((profileId: string) => (
    user && profileId === user.id
      ? user.following.length
      : profileDetailsById[profileId]?.followingCount ?? 0
  ), [profileDetailsById, user])
  const value: SocialContextValue = useMemo(() => ({
    posts: displayPosts,
    postsLoading,
    postsError,
    hasMorePosts,
    loadMorePosts,
    loadUserPosts,
    loadMoreUserPosts,
    hasMoreUserPosts,
    isUserPostsLoading,
    explorePosts,
    exploreLoading,
    exploreError,
    hasMoreExplorePosts,
    loadExplorePosts,
    loadMoreExplorePosts,
    userPostCounts,
    addPost,
    updatePosts,
    canManagePost,
    editPost,
    deletePost,
    toggleSavedPost,
    isPostSaved,
    savedPosts,
    savedPostsLoading,
    savedPostsError,
    hasMoreSavedPosts,
    refreshSavedPosts,
    loadMoreSavedPosts,
    toggleLike,
    isPostLiked,
    addComment,
    deleteComment,
    profiles,
    loadUserProfile,
    loadUserConnections,
    followingByUser,
    isFollowing,
    toggleFollow,
    isFollowActionPending,
    followersOf,
    followingFor,
    followerCount,
    followingCount,
    notifications: visibleNotifications,
    unreadNotificationCount,
    notificationsLoading,
    notificationsError,
    hasMoreNotifications,
    refreshNotifications,
    loadMoreNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    conversations: visibleConversations,
    conversationsLoading,
    messagesError,
    socketConnected,
    unreadMessageCount,
    refreshConversations,
    startConversation,
    loadConversationMessages,
    joinConversation,
    leaveConversation,
    sendMessage,
    markMessageRead,
    markConversationRead,
    preferences,
    updatePreferences,
    canMessage,
    canViewProfilePosts,
    stories: visibleStories,
    storiesLoading,
    storiesError,
    refreshStories,
    loadUserStories,
    addStory,
    deleteStory,
    markStoryViewed,
    isStoryViewed,
    blockedUserIds,
    isBlocked,
    blockUser,
    unblockUser,
    reportUser,
    incomingFollowRequests,
    refreshFollowRequests,
    hasPendingFollowRequest,
    cancelFollowRequest,
    acceptFollowRequest,
    rejectFollowRequest,
    isActivityVisible,
  }), [
    acceptFollowRequest,
    addComment,
    addPost,
    addStory,
    blockUser,
    blockedUserIds,
    canManagePost,
    canMessage,
    canViewProfilePosts,
    cancelFollowRequest,
    conversationsLoading,
    deleteComment,
    deletePost,
    deleteStory,
    displayPosts,
    editPost,
    exploreError,
    exploreLoading,
    explorePosts,
    followerCount,
    followersOf,
    followingByUser,
    followingCount,
    followingFor,
    hasMoreExplorePosts,
    hasMoreNotifications,
    hasMorePosts,
    hasMoreSavedPosts,
    hasMoreUserPosts,
    hasPendingFollowRequest,
    incomingFollowRequests,
    isActivityVisible,
    isBlocked,
    isFollowActionPending,
    isFollowing,
    isPostLiked,
    isPostSaved,
    isStoryViewed,
    isUserPostsLoading,
    joinConversation,
    leaveConversation,
    loadConversationMessages,
    loadExplorePosts,
    loadMoreExplorePosts,
    loadMoreNotifications,
    loadMorePosts,
    loadMoreSavedPosts,
    loadMoreUserPosts,
    loadUserConnections,
    loadUserPosts,
    loadUserProfile,
    loadUserStories,
    markAllNotificationsRead,
    markConversationRead,
    markMessageRead,
    markNotificationRead,
    markStoryViewed,
    messagesError,
    notificationsError,
    notificationsLoading,
    postsError,
    postsLoading,
    preferences,
    profiles,
    refreshConversations,
    refreshFollowRequests,
    refreshNotifications,
    refreshSavedPosts,
    refreshStories,
    rejectFollowRequest,
    reportUser,
    savedPosts,
    savedPostsError,
    savedPostsLoading,
    sendMessage,
    socketConnected,
    startConversation,
    storiesError,
    storiesLoading,
    toggleFollow,
    toggleLike,
    toggleSavedPost,
    unblockUser,
    unreadMessageCount,
    unreadNotificationCount,
    updatePosts,
    updatePreferences,
    userPostCounts,
    visibleConversations,
    visibleNotifications,
    visibleStories,
  ])
  return <SocialContext.Provider value={value}>{children}</SocialContext.Provider>
}

// eslint-disable-next-line react/only-export-components
export function useSocial() {
  const context = useContext(SocialContext)
  if (!context) throw new Error('useSocial must be used within a SocialProvider')
  return context
}
