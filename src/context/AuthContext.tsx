import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { people } from '../data'
import { readStored, writeStored } from '../storage'

export interface AuthUser {
  id: string
  fullName: string
  username: string
  email: string
  password: string
  bio?: string
  avatar?: string
}

export interface ProfileUpdate {
  fullName: string
  username: string
  bio: string
  avatar: string
}

interface AuthContextValue {
  user: AuthUser | null
  accounts: AuthUser[]
  login: (identity: string, password: string, remember: boolean) => string | null
  register: (details: Omit<AuthUser, 'id'>) => string | null
  updateProfile: (details: ProfileUpdate) => string | null
  changePassword: (currentPassword: string, newPassword: string) => string | null
  deleteAccount: () => string | null
  logout: () => void
}

const ACCOUNTS_KEY = 'socialy-demo-accounts'
const PERSISTENT_SESSION_KEY = 'socialy-demo-auth-user'
const SESSION_KEY = 'socialy-demo-session-user'
const USER_DATA_KEYS = ['socialy-demo-follow-graph', 'socialy-demo-saved-posts', 'socialy-demo-notifications', 'socialy-demo-conversations', 'socialy-demo-preferences', 'socialy-demo-post-likes', 'socialy-demo-story-views', 'socialy-demo-blocked-users', 'socialy-demo-user-reports', 'socialy-demo-follow-requests', 'socialy-demo-last-active']
const AuthContext = createContext<AuthContextValue | null>(null)

function readAccounts(): AuthUser[] {
  try {
    const value: unknown = readStored(ACCOUNTS_KEY, [])
    return Array.isArray(value) ? value as AuthUser[] : []
  } catch { return [] }
}

function readUser(): AuthUser | null {
  try {
    const id = localStorage.getItem(PERSISTENT_SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY)
    return id ? readAccounts().find((account) => account.id === id) ?? null : null
  } catch { return null }
}

function readObjectStore(key: string): Record<string, unknown> {
  try {
    const value: unknown = readStored(key, {})
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  } catch { return {} }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(readUser)
  const [accounts, setAccounts] = useState<AuthUser[]>(readAccounts)

  const value = useMemo<AuthContextValue>(() => ({
    user,
    accounts,
    login(identity, password, remember) {
      const storedAccounts = readAccounts()
      const account = storedAccounts.find((item) => item.email.toLowerCase() === identity.trim().toLowerCase() || item.username.toLowerCase() === identity.trim().toLowerCase())
      if (!account || account.password !== password) return 'We couldn’t find an account with those details. Check your username/email and password.'
      setAccounts(storedAccounts)
      localStorage.removeItem(PERSISTENT_SESSION_KEY)
      sessionStorage.removeItem(SESSION_KEY)
      if (remember && !writeStored(PERSISTENT_SESSION_KEY, account.id)) return 'Browser storage is unavailable. Could not preserve this login.'
      else sessionStorage.setItem(SESSION_KEY, account.id)
      setUser(account)
      return null
    },
    register(details) {
      const accounts = readAccounts()
      if (accounts.some((item) => item.email.toLowerCase() === details.email.trim().toLowerCase())) return 'An account with this email already exists.'
      if (accounts.some((item) => item.username.toLowerCase() === details.username.trim().toLowerCase()) || people.some((item) => item.username.toLowerCase() === details.username.trim().toLowerCase())) return 'That username is already taken.'
      const account = { ...details, id: `user-${crypto.randomUUID()}` }
      const nextAccounts = [...accounts, account]
      if (!writeStored(ACCOUNTS_KEY, nextAccounts)) return 'Could not save this account. Check browser storage availability and try again.'
      setAccounts(nextAccounts)
      if (!writeStored(PERSISTENT_SESSION_KEY, account.id)) return 'Account created, but the login could not be preserved. Please sign in again.'
      sessionStorage.removeItem(SESSION_KEY)
      setUser(account)
      return null
    },
    updateProfile(details) {
      if (!user) return 'You need to be logged in to edit your profile.'
      const normalizedUsername = details.username.trim().toLowerCase()
      if (people.some((item) => item.username.toLowerCase() === normalizedUsername) || accounts.some((item) => item.id !== user.id && item.username.toLowerCase() === normalizedUsername)) return 'That username is already taken.'
      const nextUser = { ...user, ...details, fullName: details.fullName.trim(), username: details.username.trim(), bio: details.bio.trim() }
      const nextAccounts = accounts.map((item) => item.id === user.id ? nextUser : item)
      if (!writeStored(ACCOUNTS_KEY, nextAccounts)) return 'Could not save your profile changes. Check browser storage availability and try again.'
      setAccounts(nextAccounts)
      setUser(nextUser)
      return null
    },
    changePassword(currentPassword, newPassword) {
      if (!user) return 'You need to be logged in to change your password.'
      if (user.password !== currentPassword) return 'Your current password is incorrect.'
      const nextUser = { ...user, password: newPassword }
      const nextAccounts = accounts.map((item) => item.id === user.id ? nextUser : item)
      if (!writeStored(ACCOUNTS_KEY, nextAccounts)) return 'Could not save your password change. Check browser storage availability and try again.'
      setAccounts(nextAccounts)
      setUser(nextUser)
      return null
    },
    deleteAccount() {
      if (!user) return 'No account is currently signed in.'
      const snapshot: Record<string, string | null> = {}
      try {
        for (let index = 0; index < localStorage.length; index++) {
          const key = localStorage.key(index)
          if (key && !key.endsWith('.recovery')) snapshot[key] = localStorage.getItem(key)
        }
        // Fail before mutating anything if a primary data record is malformed.
        for (const key of [ACCOUNTS_KEY, 'socialy-demo-posts', ...USER_DATA_KEYS, 'socialy-demo-stories']) {
          const raw = localStorage.getItem(key)
          if (raw !== null) JSON.parse(raw)
        }
      } catch {
        return 'Account deletion was stopped because some saved data could not be read. Your account and data were left unchanged.'
      }
      try {
      const accountId = user.id
      const nextAccounts = accounts.filter((item) => item.id !== accountId)
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(nextAccounts))

      const postsKey = 'socialy-demo-posts'
      const removedPostIds = new Set<string>()
        const posts = JSON.parse(localStorage.getItem(postsKey) ?? '[]') as Array<{ id: string; user?: { id?: string }; comments?: Array<{ authorId?: string }> }>
        for (const post of posts) if (post.user?.id === accountId) removedPostIds.add(post.id)
        const keptPosts = posts.filter((post) => !removedPostIds.has(post.id))
        localStorage.setItem(postsKey, JSON.stringify(keptPosts))
        const saved = readObjectStore('socialy-demo-saved-posts')
        for (const [id, postIds] of Object.entries(saved)) saved[id] = Array.isArray(postIds) ? postIds.filter((postId) => typeof postId === 'string' && !removedPostIds.has(postId)) : []
        delete saved[accountId]
        localStorage.setItem('socialy-demo-saved-posts', JSON.stringify(saved))

        const likes = JSON.parse(localStorage.getItem('socialy-demo-post-likes') ?? 'null') as { byPost?: Record<string, unknown>; legacyCounts?: Record<string, unknown> } | null
        if (likes?.byPost && typeof likes.byPost === 'object') {
          for (const [postId, accountIds] of Object.entries(likes.byPost)) {
            if (removedPostIds.has(postId)) delete likes.byPost[postId]
            else likes.byPost[postId] = Array.isArray(accountIds) ? accountIds.filter((id) => id !== accountId) : []
          }
          for (const postId of removedPostIds) if (likes.legacyCounts) delete likes.legacyCounts[postId]
          localStorage.setItem('socialy-demo-post-likes', JSON.stringify(likes))
        }

        const stories = JSON.parse(localStorage.getItem('socialy-demo-stories') ?? '[]') as Array<{ id?: string; userId?: string }>
        const removedStoryIds = new Set(stories.filter((story) => story.userId === accountId && typeof story.id === 'string').map((story) => story.id as string))
        localStorage.setItem('socialy-demo-stories', JSON.stringify(stories.filter((story) => story.userId !== accountId)))
        const views = readObjectStore('socialy-demo-story-views')
        for (const [id, storyIds] of Object.entries(views)) views[id] = Array.isArray(storyIds) ? storyIds.filter((storyId) => !removedStoryIds.has(String(storyId))) : []
        delete views[accountId]
        localStorage.setItem('socialy-demo-story-views', JSON.stringify(views))

      const follows = readObjectStore('socialy-demo-follow-graph')
      delete follows[accountId]
      for (const [id, followedIds] of Object.entries(follows)) follows[id] = Array.isArray(followedIds) ? followedIds.filter((followedId) => followedId !== accountId) : []
      localStorage.setItem('socialy-demo-follow-graph', JSON.stringify(follows))
      if (localStorage.getItem('socialy-demo-auth-user') === accountId || sessionStorage.getItem('socialy-demo-session-user') === accountId) localStorage.removeItem('socialy-demo-follows')

      const followRequests = readObjectStore('socialy-demo-follow-requests')
      delete followRequests[accountId]
      for (const [targetId, requests] of Object.entries(followRequests)) followRequests[targetId] = Array.isArray(requests) ? requests.filter((request) => !request || typeof request !== 'object' || (request as { requesterId?: string }).requesterId !== accountId) : []
      localStorage.setItem('socialy-demo-follow-requests', JSON.stringify(followRequests))

      const blocks = readObjectStore('socialy-demo-blocked-users')
      delete blocks[accountId]
      for (const [id, blockedIds] of Object.entries(blocks)) blocks[id] = Array.isArray(blockedIds) ? blockedIds.filter((blockedId) => blockedId !== accountId) : []
      localStorage.setItem('socialy-demo-blocked-users', JSON.stringify(blocks))
      const reports = readObjectStore('socialy-demo-user-reports')
      delete reports[accountId]
      for (const [id, values] of Object.entries(reports)) reports[id] = Array.isArray(values) ? values.filter((report) => !report || typeof report !== 'object' || (report as { targetId?: string }).targetId !== accountId) : []
      localStorage.setItem('socialy-demo-user-reports', JSON.stringify(reports))

      const notifications = readObjectStore('socialy-demo-notifications')
      delete notifications[accountId]
      for (const [id, values] of Object.entries(notifications)) notifications[id] = Array.isArray(values) ? values.filter((item) => !item || typeof item !== 'object' || ((item as { actorId?: string; postId?: string }).actorId !== accountId && !removedPostIds.has((item as { postId?: string }).postId ?? ''))) : []
      localStorage.setItem('socialy-demo-notifications', JSON.stringify(notifications))

      const conversations = readObjectStore('socialy-demo-conversations')
      delete conversations[accountId]
      for (const [id, values] of Object.entries(conversations)) conversations[id] = Array.isArray(values) ? values.filter((item) => !item || typeof item !== 'object' || (item as { participantId?: string }).participantId !== accountId) : []
      localStorage.setItem('socialy-demo-conversations', JSON.stringify(conversations))

      for (const key of USER_DATA_KEYS) {
        if (key === 'socialy-demo-follow-graph' || key === 'socialy-demo-saved-posts' || key === 'socialy-demo-notifications' || key === 'socialy-demo-conversations' || key === 'socialy-demo-post-likes' || key === 'socialy-demo-blocked-users' || key === 'socialy-demo-user-reports' || key === 'socialy-demo-follow-requests') continue
        const store = readObjectStore(key)
        delete store[accountId]
        localStorage.setItem(key, JSON.stringify(store))
      }
      localStorage.removeItem(PERSISTENT_SESSION_KEY)
      sessionStorage.removeItem(SESSION_KEY)
      document.documentElement.dataset.theme = 'light'
      setAccounts(nextAccounts)
      setUser(null)
      return null
      } catch {
        // Restore every existing localStorage entry if cleanup could not finish.
        try {
          for (let index = localStorage.length - 1; index >= 0; index--) {
            const key = localStorage.key(index)
            if (key && !(key in snapshot) && !key.endsWith('.recovery')) localStorage.removeItem(key)
          }
          for (const [key, value] of Object.entries(snapshot)) if (value !== null) localStorage.setItem(key, value)
        } catch { /* A storage failure may also prevent rollback; report below. */ }
        return 'Account cleanup could not be completed. Socialy restored saved data where browser storage allowed; try again after freeing storage space.'
      }
    },
    logout() {
      localStorage.removeItem(PERSISTENT_SESSION_KEY)
      sessionStorage.removeItem(SESSION_KEY)
      setUser(null)
    },
  }), [accounts, user])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react/only-export-components
export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within an AuthProvider')
  return context
}
