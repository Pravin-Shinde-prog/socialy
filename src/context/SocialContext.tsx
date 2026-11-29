import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { initialPosts, people } from '../data'
import { useAuth } from './AuthContext'
import { accountToPerson } from '../profileUtils'
import { readStored, writeStored } from '../storage'
import type { Person, Post, Story } from '../types'

const GRAPH_KEY = 'socialy-demo-follow-graph'
const POSTS_KEY = 'socialy-demo-posts'
const NOTIFICATIONS_KEY = 'socialy-demo-notifications'
const CONVERSATIONS_KEY = 'socialy-demo-conversations'
const SAVED_POSTS_KEY = 'socialy-demo-saved-posts'
const LIKES_KEY = 'socialy-demo-post-likes'
const STORIES_KEY = 'socialy-demo-stories'
const STORY_VIEWS_KEY = 'socialy-demo-story-views'
const BLOCKS_KEY = 'socialy-demo-blocked-users'
const REPORTS_KEY = 'socialy-demo-user-reports'
const FOLLOW_REQUESTS_KEY = 'socialy-demo-follow-requests'
const LAST_ACTIVE_KEY = 'socialy-demo-last-active'
type FollowGraph = Record<string, string[]>
type LikesByPost = Record<string, string[]>
interface LikeStore {
  byPost: LikesByPost
  legacyCounts: Record<string, number>
}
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

function uniquePosts(posts: Post[]) {
  return [...new Map(posts.map((post) => [post.id, post])).values()]
}

function readPosts(): Post[] {
  try {
    const parsed = readStored<Array<Post & { saved?: boolean; liked?: boolean }>>(POSTS_KEY, [])
    const byUsername = new Map<string, Person[]>()
    // Built-in demo identities are reserved and cannot be registered by an account.
    // User account usernames may have been reused after deletion, so they are not
    // sufficient evidence for assigning legacy ownership or comment authorship.
    for (const person of people) byUsername.set(person.username.toLowerCase(), [person])
    return uniquePosts([...initialPosts, ...parsed].map((post) => {
      const normalized = { ...post } as Post & { saved?: boolean; liked?: boolean }
      delete normalized.saved
      delete normalized.liked
      // Migrate only identities that resolve uniquely. `you` is not an identity
      // and must never be attributed to whichever account happens to be signed in.
      if (normalized.user?.id === 'you') {
        normalized.user = { ...normalized.user, id: 'legacy-unattributed' }
      }
      normalized.comments = (normalized.comments ?? []).map((comment) => {
        if (comment.authorId) return comment
        const matches = byUsername.get(comment.username?.toLowerCase() ?? '') ?? []
        return matches.length === 1 ? { ...comment, authorId: matches[0].id } : comment
      })
      return normalized
    }))
  } catch { return initialPosts }
}

function readLikeStore(userId?: string): LikeStore {
  try {
    const stored = readStored<Partial<LikeStore> | null>(LIKES_KEY, null)
    if (stored && typeof stored === 'object' && stored.byPost && stored.legacyCounts) {
      const byPost = Object.fromEntries(Object.entries(stored.byPost).map(([postId, ids]) => [postId, Array.isArray(ids) ? [...new Set(ids.filter((id): id is string => typeof id === 'string'))] : []]))
      const legacyCounts = Object.fromEntries(Object.entries(stored.legacyCounts).map(([postId, count]) => [postId, Number.isFinite(count) && typeof count === 'number' ? Math.max(0, Math.floor(count)) : 0]))
      return { byPost, legacyCounts }
    }
    // One-time migration: retain the old aggregate count, and associate its old
    // `liked` flag with the signed-in account when that identity is available.
    const legacyPosts = uniquePosts([...initialPosts, ...(JSON.parse(localStorage.getItem(POSTS_KEY) ?? '[]') as Array<Post & { liked?: boolean }>)] as Post[])
    const byPost: LikesByPost = {}
    const legacyCounts: Record<string, number> = {}
    for (const post of legacyPosts as Array<Post & { liked?: boolean }>) {
      const hadLegacyLike = Boolean(post.liked && userId)
      if (hadLegacyLike && userId) byPost[post.id] = [userId]
      legacyCounts[post.id] = Math.max(0, post.likes - (hadLegacyLike ? 1 : 0))
    }
    return { byPost, legacyCounts }
  } catch {
    return { byPost: {}, legacyCounts: Object.fromEntries(initialPosts.map((post) => [post.id, post.likes])) }
  }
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
  addPost: (post: Post) => void
  updatePosts: (updater: (posts: Post[]) => Post[]) => void
  canManagePost: (postId: string) => boolean
  editPost: (postId: string, details: { caption: string; image: string }) => boolean
  deletePost: (postId: string) => boolean
  toggleSavedPost: (postId: string) => void
  isPostSaved: (postId: string) => boolean
  savedPosts: Post[]
  toggleLike: (postId: string) => void
  isPostLiked: (postId: string) => boolean
  addComment: (postId: string, text: string) => void
  profiles: Person[]
  followingByUser: FollowGraph
  isFollowing: (profileId: string) => boolean
  toggleFollow: (profileId: string) => void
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
  const { user, accounts } = useAuth()
  const [followingByUser, setFollowingByUser] = useState<FollowGraph>(readGraph)
  const [posts, setPosts] = useState<Post[]>(readPosts)
  const [likeStore, setLikeStore] = useState<LikeStore>(() => readLikeStore(user?.id))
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
  useEffect(() => { writeStored(POSTS_KEY, uniquePosts(posts)) }, [posts])
  useEffect(() => { writeStored(LIKES_KEY, likeStore) }, [likeStore])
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
  const profiles = useMemo(() => [...accounts.map(accountToPerson), ...people], [accounts])
  const byId = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile])), [profiles])
  const accountId = user?.id
  const blockedUserIds = useMemo(() => accountId ? blocksByUser[accountId] ?? [] : [], [blocksByUser, accountId])
  const isBlocked = (profileId: string) => Boolean(user && blockedUserIds.includes(profileId))
  const blockedUsernames = useMemo(() => new Set(profiles.filter((profile) => blockedUserIds.includes(profile.id)).map((profile) => profile.username.toLowerCase())), [profiles, blockedUserIds])
  const preferences = user ? { ...DEFAULT_PREFERENCES, ...preferencesByUser[user.id] } : DEFAULT_PREFERENCES
  useEffect(() => { document.documentElement.dataset.theme = preferences.theme }, [preferences.theme])
  const isFollowing = (profileId: string) => Boolean(user && followingByUser[user.id]?.includes(profileId))
  const isActivityVisible = (profileId: string) => {
    if (!user || profileId === user.id || !byId.has(profileId)) return false
    const visibility = (preferencesByUser[profileId] ?? DEFAULT_PREFERENCES).activityVisibility
    if (visibility === 'nobody' || Date.now() - (lastActiveByUser[profileId] ?? 0) > 5 * 60_000) return false
    return visibility === 'everyone' || (followingByUser[user.id] ?? []).includes(profileId)
  }
  const updatePosts = (updater: (current: Post[]) => Post[]) => setPosts((current) => uniquePosts(updater(current)))
  const addPost = (post: Post) => updatePosts((current) => current.some((item) => item.id === post.id) ? current : [post, ...current])
  const canManagePost = (postId: string) => Boolean(user && posts.some((post) => post.id === postId && post.user.id === user.id))
  const editPost = (postId: string, details: { caption: string; image: string }) => {
    if (!canManagePost(postId)) return false
    setPosts((current) => uniquePosts(current.map((post) => post.id === postId ? { ...post, caption: details.caption, image: details.image } : post)))
    return true
  }
  const deletePost = (postId: string) => {
    if (!canManagePost(postId)) return false
    setPosts((current) => current.filter((post) => post.id !== postId))
    setLikeStore((current) => {
      const byPost = { ...current.byPost }
      const legacyCounts = { ...current.legacyCounts }
      delete byPost[postId]
      delete legacyCounts[postId]
      return { ...current, byPost, legacyCounts }
    })
    setSavedPostsByUser((saved) => Object.fromEntries(Object.entries(saved).map(([accountId, ids]) => [accountId, ids.filter((id) => id !== postId)])))
    setNotificationStore((store) => Object.fromEntries(Object.entries(store).map(([accountId, items]) => [accountId, items.filter((notification) => notification.postId !== postId)])))
    return true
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
  const isPostLiked = (postId: string) => Boolean(user && likeStore.byPost[postId]?.includes(user.id))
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
  const visibleStories = stories.filter((story) => !blockedUserIds.includes(story.userId) && (!preferencesByUser[story.userId]?.privateAccount || story.userId === user?.id || Boolean(user && followingByUser[user.id]?.includes(story.userId))))
  const displayPosts = useMemo(() => posts.filter((post) => !blockedUserIds.includes(post.user.id)).map((post) => ({
    ...post,
    user: byId.get(post.user.id) ?? post.user,
    likes: (likeStore.legacyCounts[post.id] ?? 0) + (likeStore.byPost[post.id]?.length ?? 0),
    comments: post.comments.filter((comment) => !blockedUsernames.has((comment.authorId ? byId.get(comment.authorId)?.username : comment.username)?.toLowerCase() ?? '')).map((comment) => {
      if (!comment.authorId) return comment
      const author = byId.get(comment.authorId)
      return author ? { ...comment, username: author.username, authorAvatar: author.avatar } : { ...comment, username: 'Deleted user', authorAvatar: undefined }
    }),
  })), [posts, likeStore, blockedUserIds, blockedUsernames, byId])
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
    setFollowingByUser(nextGraph)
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
    setFollowingByUser(nextGraph)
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
  const toggleLike = (postId: string) => {
    if (!user) return
    const post = posts.find((item) => item.id === postId)
    if (!post) return
    const currentLikes = likeStore.byPost[postId] ?? []
    const alreadyLiked = currentLikes.includes(user.id)
    setLikeStore((current) => {
      const accounts = current.byPost[postId] ?? []
      const nextAccounts = accounts.includes(user.id) ? accounts.filter((id) => id !== user.id) : [...new Set([...accounts, user.id])]
      return { ...current, byPost: { ...current.byPost, [postId]: nextAccounts } }
    })
    const actor = accountToPerson(user)
    if (!alreadyLiked && post.user.id !== user.id && post.user.id !== 'you' && post.user.id !== 'legacy-unattributed') addNotification(post.user.id, actor, 'like', `like:${post.id}:${user.id}`, post.id)
  }
  const addComment = (postId: string, text: string) => {
    if (!user || !text.trim()) return
    const post = posts.find((item) => item.id === postId)
    if (!post) return
    const actor = accountToPerson(user)
    const commentId = crypto.randomUUID()
    setPosts((current) => current.map((item) => item.id === postId ? { ...item, comments: [...item.comments, { id: commentId, authorId: actor.id, username: actor.username, text: text.trim() }] } : item))
    if (post.user.id !== user.id && post.user.id !== 'you' && post.user.id !== 'legacy-unattributed') addNotification(post.user.id, actor, 'comment', `comment:${commentId}`, post.id, text.trim())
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
    if (!preferencesByUser[profileId]?.privateAccount) return true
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
  const toggleFollow = (profileId: string) => {
    if (!user || profileId === user.id || isBlocked(profileId) || (blocksByUser[profileId] ?? []).includes(user.id)) return
    const current = followingByUser[user.id] ?? []
    const isFollowingNow = current.includes(profileId)
    const target = byId.get(profileId)
    if (!isFollowingNow && preferencesByUser[profileId]?.privateAccount) {
      if (hasPendingFollowRequest(profileId)) {
        cancelFollowRequest(profileId)
        return
      }
      if (!target) return
      const request: FollowRequest = { id: crypto.randomUUID(), requesterId: user.id, targetId: profileId, createdAt: new Date().toISOString() }
      setFollowRequestsByAccount((store) => {
        const requests = store[profileId] ?? []
        return requests.some((item) => item.requesterId === user.id) ? store : { ...store, [profileId]: [...requests, request] }
      })
      addNotification(profileId, accountToPerson(user), 'follow_request', `follow_request:${profileId}:${user.id}`)
      return
    }
    if (!isFollowingNow && hasPendingFollowRequest(profileId)) {
      cancelFollowRequest(profileId)
      return
    }
    const next = isFollowingNow ? current.filter((id) => id !== profileId) : [...current, profileId]
    const updated = { ...followingByUser, [user.id]: next }
    writeStored(GRAPH_KEY, updated)
    setFollowingByUser(updated)
    if (!isFollowingNow && target) addNotification(profileId, accountToPerson(user), 'follow', `follow:${profileId}:${user.id}`)
  }
  const followersOf = (profileId: string) => Object.entries(followingByUser)
    .filter(([followerId, following]) => following.includes(profileId) && !blockedUserIds.includes(followerId))
    .map(([followerId]) => byId.get(followerId))
    .filter((profile): profile is Person => Boolean(profile))
  const followingFor = (profileId: string) => (followingByUser[profileId] ?? [])
    .filter((followingId) => !blockedUserIds.includes(followingId))
    .map((followingId) => byId.get(followingId))
    .filter((profile): profile is Person => Boolean(profile))
  const value: SocialContextValue = {
    posts: displayPosts,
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
    profiles,
    followingByUser,
    isFollowing,
    toggleFollow,
    followersOf,
    followingFor,
    followerCount: (profileId) => followersOf(profileId).length,
    followingCount: (profileId) => followingFor(profileId).length,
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
