import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getStoredAuthToken, useAuth } from './AuthContext'
import { apiRequest } from '../api/client'
import { accountToPerson } from '../profileUtils'
import { readStored, writeStored } from '../storage'
import type { Person, Post, Story } from '../types'

const GRAPH_KEY = 'socialy-demo-follow-graph'
const POSTS_KEY = 'socialy-demo-posts'
const NOTIFICATIONS_KEY = 'socialy-demo-notifications'
const CONVERSATIONS_KEY = 'socialy-demo-conversations'
const SAVED_POSTS_KEY = 'socialy-demo-saved-posts'
const STORIES_KEY = 'socialy-demo-stories'
const STORY_VIEWS_KEY = 'socialy-demo-story-views'
const BLOCKS_KEY = 'socialy-demo-blocked-users'
const REPORTS_KEY = 'socialy-demo-user-reports'
const FOLLOW_REQUESTS_KEY = 'socialy-demo-follow-requests'
const LAST_ACTIVE_KEY = 'socialy-demo-last-active'
type FollowGraph = Record<string, string[]>
export interface DirectMessage {
  id: string
  senderId: string
  text: string
  createdAt: string
  readBy: string[]
}
export interface Conversation {
  id: string
  participantId: string
  messages: DirectMessage[]
  updatedAt: string
}
type ConversationStore = Record<string, Conversation[]>
export interface SocialNotification {
  id: string
  eventKey: string
  recipientId: string
  actorId: string
  actorUsername: string
  actorAvatar: string
  type: 'like' | 'comment' | 'follow' | 'follow_request' | 'follow_request_accepted'
  postId?: string
  commentText?: string
  createdAt: string
  read: boolean
}
type NotificationStore = Record<string, SocialNotification[]>
type SavedPostsStore = Record<string, string[]>
const PREFERENCES_KEY = 'socialy-demo-preferences'
export interface UserPreferences {
  privateAccount: boolean
  whoCanMessage: 'everyone' | 'following' | 'nobody'
  activityVisibility: 'everyone' | 'following' | 'nobody'
  notifyLikes: boolean
  notifyComments: boolean
  notifyFollows: boolean
  theme: 'light' | 'dark'
}
type PreferencesStore = Record<string, UserPreferences>
type StoryViewsStore = Record<string, string[]>
type BlockStore = Record<string, string[]>
interface UserReport { targetId: string; createdAt: string }
type ReportStore = Record<string, UserReport[]>
export interface FollowRequest {
  id: string
  requesterId: string
  targetId: string
  createdAt: string
}
export interface IncomingFollowRequest extends FollowRequest { requester: Person }
type FollowRequestStore = Record<string, FollowRequest[]>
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

function readSavedPosts(userId?: string): SavedPostsStore {
  try {
    const savedStore = readStored<SavedPostsStore | null>(SAVED_POSTS_KEY, null)
    if (savedStore && typeof savedStore === 'object' && !Array.isArray(savedStore)) return savedStore
    if (!userId) return {}
    const oldPosts = readStored<Array<{ id?: string; saved?: boolean }>>(POSTS_KEY, [])
    const legacyIds = oldPosts.filter((post) => post.saved && post.id).map((post) => post.id as string)
    return legacyIds.length ? { [userId]: [...new Set(legacyIds)] } : {}
  } catch { return {} }
}

function readNotifications(): NotificationStore {
  try {
    const value: unknown = readStored(NOTIFICATIONS_KEY, {})
    return value && typeof value === 'object' && !Array.isArray(value) ? value as NotificationStore : {}
  } catch { return {} }
}

function readConversations(): ConversationStore {
  try {
    const value: unknown = readStored(CONVERSATIONS_KEY, {})
    return value && typeof value === 'object' && !Array.isArray(value) ? value as ConversationStore : {}
  } catch { return {} }
}

function readPreferences(): PreferencesStore {
  try {
    const value: unknown = readStored(PREFERENCES_KEY, {})
    return value && typeof value === 'object' && !Array.isArray(value) ? value as PreferencesStore : {}
  } catch { return {} }
}

function readStories(): Story[] {
  try {
    const value: unknown = readStored(STORIES_KEY, [])
    if (!Array.isArray(value)) return []
    const now = Date.now()
    return value.filter((item): item is Story => Boolean(item && typeof item === 'object' && typeof item.id === 'string' && typeof item.userId === 'string' && typeof item.image === 'string' && typeof item.createdAt === 'string' && typeof item.expiresAt === 'string' && Date.parse(item.expiresAt) > now))
  } catch { return [] }
}

function readStoryViews(): StoryViewsStore {
  try {
    const value: unknown = readStored(STORY_VIEWS_KEY, {})
    return value && typeof value === 'object' && !Array.isArray(value) ? value as StoryViewsStore : {}
  } catch { return {} }
}

function readAccountLists(key: string): BlockStore {
  try {
    const value: unknown = readStored(key, {})
    return value && typeof value === 'object' && !Array.isArray(value) ? value as BlockStore : {}
  } catch { return {} }
}

function readReports(): ReportStore {
  try {
    const value: unknown = readStored(REPORTS_KEY, {})
    return value && typeof value === 'object' && !Array.isArray(value) ? value as ReportStore : {}
  } catch { return {} }
}

function readFollowRequests(): FollowRequestStore {
  try {
    const value: unknown = readStored(FOLLOW_REQUESTS_KEY, {})
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    return Object.fromEntries(Object.entries(value).map(([targetId, requests]) => [targetId, Array.isArray(requests) ? requests.filter((request): request is FollowRequest => Boolean(request && typeof request === 'object' && typeof request.id === 'string' && typeof request.requesterId === 'string' && typeof request.targetId === 'string' && request.targetId === targetId && typeof request.createdAt === 'string')) : []]))
  } catch { return {} }
}

interface SocialContextValue {
  posts: Post[]
  postsLoading: boolean
  postsError: string
  hasMorePosts: boolean
  loadMorePosts: () => Promise<string | null>
  loadUserPosts: (userId: string) => Promise<string | null>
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
  toggleSavedPost: (postId: string) => void
  isPostSaved: (postId: string) => boolean
  savedPosts: Post[]
  toggleLike: (postId: string) => Promise<string | null>
  isPostLiked: (postId: string) => boolean
  addComment: (postId: string, text: string) => Promise<string | null>
  deleteComment: (postId: string, commentId: string) => Promise<string | null>
  profiles: Person[]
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
  markNotificationRead: (notificationId: string) => void
  markAllNotificationsRead: () => void
  conversations: Conversation[]
  unreadMessageCount: number
  startConversation: (participantId: string) => string | null
  sendMessage: (conversationId: string, text: string) => void
  markConversationRead: (conversationId: string) => void
  preferences: UserPreferences
  updatePreferences: (updates: Partial<UserPreferences>) => void
  canMessage: (profileId: string) => boolean
  canViewProfilePosts: (profileId: string) => boolean
  stories: Story[]
  addStory: (image: string) => void
  deleteStory: (storyId: string) => void
  markStoryViewed: (storyId: string) => void
  isStoryViewed: (storyId: string) => boolean
  blockedUserIds: string[]
  isBlocked: (profileId: string) => boolean
  blockUser: (profileId: string) => boolean
  unblockUser: (profileId: string) => void
  reportUser: (profileId: string) => boolean
  incomingFollowRequests: IncomingFollowRequest[]
  hasPendingFollowRequest: (profileId: string) => boolean
  cancelFollowRequest: (profileId: string) => void
  acceptFollowRequest: (requestId: string) => boolean
  rejectFollowRequest: (requestId: string) => boolean
  isActivityVisible: (profileId: string) => boolean
}

const SocialContext = createContext<SocialContextValue | null>(null)

function readGraph(): FollowGraph {
  try {
    const stored = readStored<FollowGraph | null>(GRAPH_KEY, null)
    if (stored) return stored
    // Carry forward follow choices made by the original home feed.
    const oldFollows = readStored<Record<string, boolean>>('socialy-demo-follows', {})
    const oldIds = Object.keys(oldFollows).filter((id) => oldFollows[id])
    if (oldIds.length) return { [localStorage.getItem('socialy-demo-auth-user') ?? localStorage.getItem('socialy-demo-session-user') ?? '']: oldIds }
    return {}
  } catch { return {} }
}

export function SocialProvider({ children }: { children: ReactNode }) {
  const { user, accounts, changeFollow } = useAuth()
  const [followingGraphStore, setFollowingGraphStore] = useState<FollowGraph>(readGraph)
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
  const feedRequestPending = useRef(false)
  const exploreRequestPending = useRef(false)
  const profileRequests = useRef(new Map<string, Promise<string | null>>())
  const pendingPostActions = useRef(new Set<string>())
  const [stories, setStories] = useState<Story[]>(readStories)
  const [storyViewsByUser, setStoryViewsByUser] = useState<StoryViewsStore>(readStoryViews)
  const [blocksByUser, setBlocksByUser] = useState<BlockStore>(() => readAccountLists(BLOCKS_KEY))
  const [reportsByUser, setReportsByUser] = useState<ReportStore>(readReports)
  const [followRequestsByAccount, setFollowRequestsByAccount] = useState<FollowRequestStore>(readFollowRequests)
  const [savedPostsByUser, setSavedPostsByUser] = useState<SavedPostsStore>(() => readSavedPosts(user?.id))
  const [notificationStore, setNotificationStore] = useState<NotificationStore>(readNotifications)
  const [conversationStore, setConversationStore] = useState<ConversationStore>(readConversations)
  const [preferencesByUser, setPreferencesByUser] = useState<PreferencesStore>(readPreferences)
  const [lastActiveByUser, setLastActiveByUser] = useState<Record<string, number>>(() => readStored(LAST_ACTIVE_KEY, {}))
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
  useEffect(() => { writeStored(STORIES_KEY, stories) }, [stories])
  useEffect(() => { writeStored(STORY_VIEWS_KEY, storyViewsByUser) }, [storyViewsByUser])
  useEffect(() => { writeStored(BLOCKS_KEY, blocksByUser) }, [blocksByUser])
  useEffect(() => { writeStored(REPORTS_KEY, reportsByUser) }, [reportsByUser])
  useEffect(() => { writeStored(FOLLOW_REQUESTS_KEY, followRequestsByAccount) }, [followRequestsByAccount])
  useEffect(() => {
    const expireStories = () => setStories((current) => {
      const active = current.filter((story) => Date.parse(story.expiresAt) > Date.now())
      return active.length === current.length ? current : active
    })
    const timer = window.setInterval(expireStories, 60_000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => { writeStored(SAVED_POSTS_KEY, savedPostsByUser) }, [savedPostsByUser])
  useEffect(() => { writeStored(NOTIFICATIONS_KEY, notificationStore) }, [notificationStore])
  useEffect(() => { writeStored(CONVERSATIONS_KEY, conversationStore) }, [conversationStore])
  useEffect(() => { writeStored(PREFERENCES_KEY, preferencesByUser) }, [preferencesByUser])
  useEffect(() => {
    if (!activityAccountId) return
    const refresh = () => setLastActiveByUser((current) => {
      const next = { ...current, [activityAccountId]: Date.now() }
      writeStored(LAST_ACTIVE_KEY, next)
      return next
    })
    refresh()
    const timer = window.setInterval(refresh, 60_000)
    return () => window.clearInterval(timer)
  }, [activityAccountId])
  const profiles = useMemo(() => accounts.map(accountToPerson), [accounts])
  const byId = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles])
  const accountId = user?.id
  const followingByUser = user ? { ...followingGraphStore, [user.id]: user.following } : followingGraphStore
  const blockedUserIds = useMemo(() => accountId ? blocksByUser[accountId] ?? [] : [], [blocksByUser, accountId])
  const isBlocked = (profileId: string) => Boolean(user && blockedUserIds.includes(profileId))
  const blockedUsernames = useMemo(() => new Set(profiles.filter((profile) => blockedUserIds.includes(profile.id)).map((profile) => profile.username.toLowerCase())), [profiles, blockedUserIds])
  const preferences = user ? { ...DEFAULT_PREFERENCES, ...preferencesByUser[user.id], privateAccount: user.isPrivate } : DEFAULT_PREFERENCES
  const isPrivateAccount = (profileId: string) => {
    if (user && profileId === user.id) return user.isPrivate
    return byId.get(profileId)?.isPrivate ?? Boolean(preferencesByUser[profileId]?.privateAccount)
  }
  useEffect(() => { document.documentElement.dataset.theme = preferences.theme }, [preferences.theme])
  const isFollowing = (profileId: string) => Boolean(user && followingByUser[user.id]?.includes(profileId))
  const isActivityVisible = (profileId: string) => {
    if (!user || profileId === user.id || !byId.has(profileId)) return false
    const visibility = (preferencesByUser[profileId] ?? DEFAULT_PREFERENCES).activityVisibility
    if (visibility === 'nobody' || Date.now() - (lastActiveByUser[profileId] ?? 0) > 5 * 60_000) return false
    return visibility === 'everyone' || (followingByUser[user.id] ?? []).includes(profileId)
  }
  const loadMorePosts = async (): Promise<string | null> => {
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
  }
  const loadUserPosts = useCallback((userId: string): Promise<string | null> => {
    const existing = profileRequests.current.get(userId)
    if (existing) return existing
    const request = (async (): Promise<string | null> => {
      if (!mongoIdPattern.test(userId)) return null
      const token = getStoredAuthToken()
      if (!token) return 'Your session has expired. Please log in again.'
      try {
        const first = await apiRequest<PostsResponse>(`posts/user/${encodeURIComponent(userId)}?page=1&limit=100`, { token })
        const loaded = [...first.posts]
        for (let page = 2; page <= first.pagination.totalPages; page += 1) {
          const response = await apiRequest<PostsResponse>(`posts/user/${encodeURIComponent(userId)}?page=${page}&limit=100`, { token })
          loaded.push(...response.posts)
        }
        const mapped = loaded.map(apiPostToPost)
        setPosts((current) => mergePosts(current.filter((post) => post.user.id !== userId), mapped))
        setUserPostCounts((current) => ({ ...current, [userId]: first.pagination.total }))
        return null
      } catch (error) {
        return error instanceof Error ? error.message : 'Unable to load this profile’s posts right now.'
      }
    })()
    profileRequests.current.set(userId, request)
    void request.finally(() => { profileRequests.current.delete(userId) })
    return request
  }, [])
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
  const updatePosts = (updater: (current: Post[]) => Post[]) => setPosts((current) => uniquePosts(updater(current)))
  const addPost = async (details: { caption: string; imageUrl: string }): Promise<string | null> => {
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
  }
  const canManagePost = (postId: string) => Boolean(user && posts.some((post) => post.id === postId && post.user.id === user.id))
  const editPost = async (postId: string, details: { caption: string; imageUrl: string }): Promise<string | null> => {
    if (!user) return 'You need to be logged in to edit posts.'
    if (!canManagePost(postId)) return 'You can edit only your own posts.'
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
  }
  const deletePost = async (postId: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to delete posts.'
    if (!canManagePost(postId)) return 'You can delete only your own posts.'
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
      setSavedPostsByUser((saved) => Object.fromEntries(Object.entries(saved).map(([accountId, ids]) => [accountId, ids.filter((id) => id !== postId)])))
      setNotificationStore((store) => Object.fromEntries(Object.entries(store).map(([accountId, items]) => [accountId, items.filter((notification) => notification.postId !== postId)])))
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to delete this post right now.'
    } finally {
      pendingPostActions.current.delete(actionKey)
    }
  }
  const isPostSaved = (postId: string) => Boolean(user && savedPostsByUser[user.id]?.includes(postId))
  const toggleSavedPost = (postId: string) => {
    if (!user || !posts.some((post) => post.id === postId)) return
    setSavedPostsByUser((saved) => {
      const current = saved[user.id] ?? []
      const next = current.includes(postId) ? current.filter((id) => id !== postId) : [...current, postId]
      return { ...saved, [user.id]: [...new Set(next)] }
    })
  }
  const isPostLiked = (postId: string) => Boolean(user && posts.find((post) => post.id === postId)?.likedBy?.includes(user.id))
  const addStory = (image: string) => {
    if (!user || !image.startsWith('data:image/')) return
    const now = Date.now()
    const createdAt = new Date(now).toISOString()
    const story: Story = { id: crypto.randomUUID(), userId: user.id, image, createdAt, expiresAt: new Date(now + 24 * 60 * 60 * 1000).toISOString() }
    setStories((current) => [story, ...current])
  }
  const deleteStory = (storyId: string) => {
    if (!user) return
    setStories((current) => current.filter((story) => story.id !== storyId || story.userId !== user.id))
    setStoryViewsByUser((current) => Object.fromEntries(Object.entries(current).map(([accountId, ids]) => [accountId, ids.filter((id) => id !== storyId)])))
  }
  const markStoryViewed = (storyId: string) => {
    if (!user) return
    setStoryViewsByUser((current) => {
      const viewed = current[user.id] ?? []
      return viewed.includes(storyId) ? current : { ...current, [user.id]: [...viewed, storyId] }
    })
  }
  const isStoryViewed = (storyId: string) => Boolean(user && storyViewsByUser[user.id]?.includes(storyId))
  const visibleStories = stories.filter((story) => !blockedUserIds.includes(story.userId) && (!isPrivateAccount(story.userId) || story.userId === user?.id || Boolean(user && followingByUser[user.id]?.includes(story.userId))))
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
  const savedPosts = user ? displayPosts.filter((post) => savedPostsByUser[user.id]?.includes(post.id)) : []
  const blockUser = (profileId: string) => {
    if (!user || profileId === user.id || !byId.has(profileId)) return false
    setBlocksByUser((current) => ({ ...current, [user.id]: [...new Set([...(current[user.id] ?? []), profileId])] }))
    const removedRequests = Object.values(followRequestsByAccount).flat().filter((request) => (request.requesterId === user.id && request.targetId === profileId) || (request.requesterId === profileId && request.targetId === user.id))
    const removedRequestEvents = new Set(removedRequests.map((request) => `follow_request:${request.targetId}:${request.requesterId}`))
    if (removedRequests.length) {
      setFollowRequestsByAccount((store) => Object.fromEntries(Object.entries(store).map(([targetId, requests]) => [targetId, requests.filter((request) => !removedRequests.some((removed) => removed.id === request.id))])))
      setNotificationStore((store) => Object.fromEntries(Object.entries(store).map(([recipientId, notifications]) => [recipientId, notifications.filter((notification) => !removedRequestEvents.has(notification.eventKey))])))
    }
    const nextGraph = Object.fromEntries(Object.entries(followingByUser).map(([accountId, ids]) => [accountId, ids.filter((id) => !(accountId === user.id && id === profileId) && !(accountId === profileId && id === user.id))]))
    writeStored(GRAPH_KEY, nextGraph)
    setFollowingGraphStore(nextGraph)
    return true
  }
  const unblockUser = (profileId: string) => {
    if (!user || profileId === user.id) return
    setBlocksByUser((current) => ({ ...current, [user.id]: (current[user.id] ?? []).filter((id) => id !== profileId) }))
  }
  const reportUser = (profileId: string) => {
    if (!user || profileId === user.id || !byId.has(profileId)) return false
    if ((reportsByUser[user.id] ?? []).some((report) => report.targetId === profileId)) return false
    setReportsByUser((current) => {
      const existing = current[user.id] ?? []
      return existing.some((report) => report.targetId === profileId) ? current : { ...current, [user.id]: [...existing, { targetId: profileId, createdAt: new Date().toISOString() }] }
    })
    return true
  }
  const addNotification = (recipientId: string, actor: Person, type: SocialNotification['type'], eventKey: string, postId?: string, commentText?: string) => {
    if (!user || recipientId === user.id) return
    const receiverPreferences = preferencesByUser[recipientId] ?? DEFAULT_PREFERENCES
    if (type === 'like' && !receiverPreferences.notifyLikes || type === 'comment' && !receiverPreferences.notifyComments || ['follow', 'follow_request', 'follow_request_accepted'].includes(type) && !receiverPreferences.notifyFollows) return
    const existing = notificationStore[recipientId] ?? []
    if (existing.some((notification) => notification.eventKey === eventKey)) return
    const notification: SocialNotification = { id: crypto.randomUUID(), eventKey, recipientId, actorId: actor.id, actorUsername: actor.username, actorAvatar: actor.avatar, type, postId, commentText, createdAt: new Date().toISOString(), read: false }
    setNotificationStore((store) => {
      const current = store[recipientId] ?? []
      return current.some((item) => item.eventKey === eventKey) ? store : { ...store, [recipientId]: [notification, ...current] }
    })
  }
  const hasPendingFollowRequest = (profileId: string) => Boolean(user && (followRequestsByAccount[profileId] ?? []).some((request) => request.requesterId === user.id))
  const removeFollowRequestNotification = (request: FollowRequest) => {
    const eventKey = `follow_request:${request.targetId}:${request.requesterId}`
    setNotificationStore((store) => ({ ...store, [request.targetId]: (store[request.targetId] ?? []).filter((notification) => notification.eventKey !== eventKey) }))
  }
  const cancelFollowRequest = (profileId: string) => {
    if (!user) return
    const request = (followRequestsByAccount[profileId] ?? []).find((item) => item.requesterId === user.id)
    if (!request) return
    setFollowRequestsByAccount((store) => ({ ...store, [profileId]: (store[profileId] ?? []).filter((item) => item.id !== request.id) }))
    removeFollowRequestNotification(request)
  }
  const acceptFollowRequest = (requestId: string) => {
    if (!user) return false
    const request = (followRequestsByAccount[user.id] ?? []).find((item) => item.id === requestId)
    if (!request || isBlocked(request.requesterId) || (blocksByUser[request.requesterId] ?? []).includes(user.id)) return false
    setFollowRequestsByAccount((store) => ({ ...store, [user.id]: (store[user.id] ?? []).filter((item) => item.id !== request.id) }))
    removeFollowRequestNotification(request)
    const nextGraph = { ...followingByUser, [request.requesterId]: [...new Set([...(followingByUser[request.requesterId] ?? []), user.id])] }
    writeStored(GRAPH_KEY, nextGraph)
    setFollowingGraphStore(nextGraph)
    addNotification(request.requesterId, accountToPerson(user), 'follow_request_accepted', `follow_request_accepted:${request.id}`)
    return true
  }
  const rejectFollowRequest = (requestId: string) => {
    if (!user) return false
    const request = (followRequestsByAccount[user.id] ?? []).find((item) => item.id === requestId)
    if (!request) return false
    setFollowRequestsByAccount((store) => ({ ...store, [user.id]: (store[user.id] ?? []).filter((item) => item.id !== request.id) }))
    removeFollowRequestNotification(request)
    return true
  }
  const toggleLike = async (postId: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to like posts.'
    if (!mongoIdPattern.test(postId)) return 'This post is not available on the backend.'
    const post = posts.find((item) => item.id === postId)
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
  }
  const addComment = async (postId: string, text: string): Promise<string | null> => {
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
  }
  const deleteComment = async (postId: string, commentId: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to delete comments.'
    const post = posts.find((item) => item.id === postId)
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
  }
  const notifications = user ? (notificationStore[user.id] ?? []).filter((notification) => !blockedUserIds.includes(notification.actorId) && (!notification.postId || posts.some((post) => post.id === notification.postId))) : []
  const incomingFollowRequests: IncomingFollowRequest[] = user ? (followRequestsByAccount[user.id] ?? [])
    .filter((request) => !blockedUserIds.includes(request.requesterId))
    .flatMap((request) => {
      const requester = byId.get(request.requesterId)
      return requester ? [{ ...request, requester }] : []
    }) : []
  const updatePreferences = (updates: Partial<UserPreferences>) => {
    if (!user) return
    setPreferencesByUser((store) => ({ ...store, [user.id]: { ...DEFAULT_PREFERENCES, ...store[user.id], ...updates } }))
  }
  const canMessage = (profileId: string) => {
    if (!user || profileId === user.id) return false
    if (isBlocked(profileId) || (blocksByUser[profileId] ?? []).includes(user.id)) return false
    const setting = preferencesByUser[profileId] ?? DEFAULT_PREFERENCES
    if (setting.whoCanMessage === 'nobody') return false
    return setting.whoCanMessage === 'everyone' || (followingByUser[profileId] ?? []).includes(user.id)
  }
  const canViewProfilePosts = (profileId: string) => {
    if (!user || profileId === user.id || profileId === 'you') return true
    if (isBlocked(profileId)) return false
    if (!isPrivateAccount(profileId)) return true
    return (followingByUser[user.id] ?? []).includes(profileId)
  }
  const markNotificationRead = (notificationId: string) => {
    if (!user) return
    setNotificationStore((store) => ({ ...store, [user.id]: (store[user.id] ?? []).map((notification) => notification.id === notificationId ? { ...notification, read: true } : notification) }))
  }
  const markAllNotificationsRead = () => {
    if (!user) return
    setNotificationStore((store) => ({ ...store, [user.id]: (store[user.id] ?? []).map((notification) => ({ ...notification, read: true })) }))
  }
  const conversations = user ? [...(conversationStore[user.id] ?? [])].filter((conversation) => !blockedUserIds.includes(conversation.participantId)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : []
  const unreadMessageCount = conversations.reduce((total, conversation) => total + conversation.messages.filter((message) => message.senderId !== user?.id && !message.readBy.includes(user?.id ?? '')).length, 0)
  const conversationIdFor = (firstId: string, secondId: string) => [firstId, secondId].sort().map(encodeURIComponent).join('__')
  const startConversation = (participantId: string) => {
    if (!user || !canMessage(participantId)) return null
    const id = conversationIdFor(user.id, participantId)
    const participant = byId.get(participantId)
    if (!participant) return null
    setConversationStore((store) => {
      const next = { ...store }
      const currentItems = next[user.id] ?? []
      if (!currentItems.some((conversation) => conversation.id === id)) next[user.id] = [...currentItems, { id, participantId, messages: [], updatedAt: new Date(0).toISOString() }]
      const participantItems = next[participantId] ?? []
      if (!participantItems.some((conversation) => conversation.id === id)) next[participantId] = [...participantItems, { id, participantId: user.id, messages: [], updatedAt: new Date(0).toISOString() }]
      return next
    })
    return id
  }
  const sendMessage = (conversationId: string, text: string) => {
    if (!user || !text.trim()) return
    const conversation = conversations.find((item) => item.id === conversationId)
    if (!conversation || !canMessage(conversation.participantId)) return
    const createdAt = new Date().toISOString()
    const message: DirectMessage = { id: crypto.randomUUID(), senderId: user.id, text: text.trim(), createdAt, readBy: [user.id] }
    setConversationStore((store) => {
      const next = { ...store }
      for (const accountId of [user.id, conversation.participantId]) {
        const items = next[accountId] ?? []
        const existing = items.find((item) => item.id === conversationId)
        const updatedConversation: Conversation = existing
          ? { ...existing, messages: [...existing.messages, message], updatedAt: createdAt }
          : { id: conversationId, participantId: accountId === user.id ? conversation.participantId : user.id, messages: [message], updatedAt: createdAt }
        next[accountId] = [updatedConversation, ...items.filter((item) => item.id !== conversationId)]
      }
      return next
    })
  }
  const markConversationRead = (conversationId: string) => {
    if (!user) return
    setConversationStore((store) => {
      const next = { ...store }
      for (const [accountId, items] of Object.entries(store)) {
        const index = items.findIndex((item) => item.id === conversationId)
        if (index < 0) continue
        const updated = { ...items[index], messages: items[index].messages.map((message) => message.readBy.includes(user.id) ? message : { ...message, readBy: [...message.readBy, user.id] }) }
        next[accountId] = [...items.slice(0, index), updated, ...items.slice(index + 1)]
      }
      return next
    })
  }
  const isFollowActionPending = (profileId: string) => pendingFollowList.includes(profileId)
  const toggleFollow = async (profileId: string): Promise<string | null> => {
    if (!user) return 'You need to be logged in to follow users.'
    if (profileId === user.id) return 'You cannot follow yourself.'
    if (isBlocked(profileId) || (blocksByUser[profileId] ?? []).includes(user.id)) return 'This follow action is unavailable while either account is blocked.'
    if (!mongoIdPattern.test(profileId)) return 'This profile is a local demo account and cannot be followed through the backend.'
    if (pendingFollowIds.current.has(profileId)) return null

    const isFollowingNow = user.following.includes(profileId)
    pendingFollowIds.current.add(profileId)
    setPendingFollowList((current) => [...new Set([...current, profileId])])
    try {
      const error = await changeFollow(profileId, !isFollowingNow)
      if (error) return error
      setFollowingGraphStore((current) => {
        const ownFollowing = current[user.id] ?? user.following
        const nextOwnFollowing = isFollowingNow
          ? ownFollowing.filter((id) => id !== profileId)
          : [...new Set([...ownFollowing, profileId])]
        const next = { ...current, [user.id]: nextOwnFollowing }
        writeStored(GRAPH_KEY, next)
        return next
      })
      return null
    } finally {
      pendingFollowIds.current.delete(profileId)
      setPendingFollowList((current) => current.filter((id) => id !== profileId))
    }
  }
  const followersOf = (profileId: string) => {
    const followerIds = profileId === user?.id
      ? user.followers
      : Object.entries(followingByUser).filter(([, following]) => following.includes(profileId)).map(([followerId]) => followerId)
    return [...new Set(followerIds)]
    .filter((followerId) => !blockedUserIds.includes(followerId))
    .map((followerId) => byId.get(followerId))
    .filter((profile): profile is Person => Boolean(profile))
  }
  const followingFor = (profileId: string) => (profileId === user?.id ? user.following : followingByUser[profileId] ?? [])
    .filter((followingId) => !blockedUserIds.includes(followingId))
    .map((followingId) => byId.get(followingId))
    .filter((profile): profile is Person => Boolean(profile))
  const value: SocialContextValue = {
    posts: displayPosts,
    postsLoading,
    postsError,
    hasMorePosts,
    loadMorePosts,
    loadUserPosts,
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
    toggleLike,
    isPostLiked,
    addComment,
    deleteComment,
    profiles,
    followingByUser,
    isFollowing,
    toggleFollow,
    isFollowActionPending,
    followersOf,
    followingFor,
    followerCount: (profileId) => user && profileId === user.id
      ? user.followers.length
      : Object.entries(followingByUser).filter(([followerId, following]) => following.includes(profileId) && !blockedUserIds.includes(followerId)).length,
    followingCount: (profileId) => user && profileId === user.id
      ? user.following.length
      : (followingByUser[profileId] ?? []).filter((id) => !blockedUserIds.includes(id)).length,
    notifications,
    unreadNotificationCount: notifications.filter((notification) => !notification.read).length,
    markNotificationRead,
    markAllNotificationsRead,
    conversations,
    unreadMessageCount,
    startConversation,
    sendMessage,
    markConversationRead,
    preferences,
    updatePreferences,
    canMessage,
    canViewProfilePosts,
    stories: visibleStories,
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
    hasPendingFollowRequest,
    cancelFollowRequest,
    acceptFollowRequest,
    rejectFollowRequest,
    isActivityVisible,
  }
  return <SocialContext.Provider value={value}>{children}</SocialContext.Provider>
}

// eslint-disable-next-line react/only-export-components
export function useSocial() {
  const context = useContext(SocialContext)
  if (!context) throw new Error('useSocial must be used within a SocialProvider')
  return context
}
