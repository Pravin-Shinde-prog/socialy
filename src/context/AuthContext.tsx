import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ApiError, apiRequest } from '../api/client'

export interface AuthUser {
  id: string
  fullName: string
  username: string
  email: string
  profilePicture: string
  bio: string
  followers: string[]
  following: string[]
  isPrivate: boolean
  whoCanMessage: 'everyone' | 'following' | 'nobody'
  activityVisibility: 'everyone' | 'following' | 'nobody'
  notifyLikes: boolean
  notifyComments: boolean
  notifyFollows: boolean
  theme: 'light' | 'dark'
  blockedUsers: string[]
  /** Kept as a presentation alias for existing profile and social components. */
  avatar?: string
}

interface UserSearchResponse {
  success: true
  users: ApiUser[]
}

interface FollowResponse {
  success: true
  isFollowing: boolean
}

export interface RegisterDetails {
  fullName: string
  username: string
  email: string
  password: string
}

export interface ProfileUpdate {
  fullName: string
  username: string
  bio: string
  avatar: string
  isPrivate?: boolean
  whoCanMessage?: 'everyone' | 'following' | 'nobody'
  activityVisibility?: 'everyone' | 'following' | 'nobody'
  notifyLikes?: boolean
  notifyComments?: boolean
  notifyFollows?: boolean
  theme?: 'light' | 'dark'
}

interface AuthContextValue {
  user: AuthUser | null
  accounts: AuthUser[]
  loading: boolean
  sessionError: string
  login: (email: string, password: string, remember: boolean) => Promise<string | null>
  register: (details: RegisterDetails) => Promise<string | null>
  updateProfile: (details: ProfileUpdate) => Promise<string | null>
  searchUsers: (query: string) => Promise<string | null>
  changeFollow: (targetId: string, follow: boolean) => Promise<string | null>
  changeBlock: (targetId: string, block: boolean) => Promise<string | null>
  refreshMe: () => Promise<void>
  changePassword: (currentPassword: string, newPassword: string) => Promise<string | null>
  deleteAccount: (password: string) => Promise<string | null>
  logout: () => void
}

interface ApiUser {
  id: string
  fullName: string
  username: string
  email?: string
  profilePicture?: string
  bio?: string
  followers?: string[]
  following?: string[]
  isPrivate?: boolean
  whoCanMessage?: 'everyone' | 'following' | 'nobody'
  activityVisibility?: 'everyone' | 'following' | 'nobody'
  notifyLikes?: boolean
  notifyComments?: boolean
  notifyFollows?: boolean
  theme?: 'light' | 'dark'
  blockedUsers?: string[]
}

interface BlockResponse {
  success: true
  blocked: boolean
  blockedUsers: string[]
  following?: string[]
  followers?: string[]
}

interface AuthResponse {
  success: true
  message: string
  token: string
  user: ApiUser
}

interface MeResponse {
  success: true
  user: ApiUser
}

interface ProfileResponse {
  success: true
  user: ApiUser
}

const LEGACY_ACCOUNTS_KEY = 'socialy-demo-accounts'
const PERSISTENT_TOKEN_KEY = 'socialy-auth-token'
const SESSION_TOKEN_KEY = 'socialy-session-token'
const LEGACY_PERSISTENT_SESSION_KEY = 'socialy-demo-auth-user'
const LEGACY_SESSION_KEY = 'socialy-demo-session-user'
const AuthContext = createContext<AuthContextValue | null>(null)

function normalizeUser(user: ApiUser): AuthUser {
  const profilePicture = typeof user.profilePicture === 'string' ? user.profilePicture : ''
  return {
    id: user.id,
    fullName: user.fullName,
    username: user.username,
    email: user.email ?? '',
    profilePicture,
    avatar: profilePicture,
    bio: typeof user.bio === 'string' ? user.bio : '',
    followers: Array.isArray(user.followers) ? user.followers : [],
    following: Array.isArray(user.following) ? user.following : [],
    isPrivate: user.isPrivate === true,
    whoCanMessage: user.whoCanMessage === 'following' || user.whoCanMessage === 'nobody' ? user.whoCanMessage : 'everyone',
    activityVisibility: user.activityVisibility === 'following' || user.activityVisibility === 'nobody' ? user.activityVisibility : 'everyone',
    notifyLikes: user.notifyLikes !== false,
    notifyComments: user.notifyComments !== false,
    notifyFollows: user.notifyFollows !== false,
    theme: user.theme === 'dark' ? 'dark' : 'light',
    blockedUsers: Array.isArray(user.blockedUsers) ? user.blockedUsers : [],
  }
}

function readLegacyProfiles(): AuthUser[] {
  let raw: string | null
  try { raw = localStorage.getItem(LEGACY_ACCOUNTS_KEY) } catch { return [] }
  if (!raw) return []

  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { return [] }
  if (!Array.isArray(parsed)) return []

  const accounts = parsed.flatMap((item): AuthUser[] => {
    if (!item || typeof item !== 'object') return []
    const value = item as Record<string, unknown>
    if (typeof value.id !== 'string' || typeof value.fullName !== 'string' || typeof value.username !== 'string') return []
    const picture = typeof value.profilePicture === 'string'
      ? value.profilePicture
      : typeof value.avatar === 'string' ? value.avatar : ''
    return [{
      id: value.id,
      fullName: value.fullName,
      username: value.username,
      email: typeof value.email === 'string' ? value.email : '',
      profilePicture: picture,
      avatar: picture,
      bio: typeof value.bio === 'string' ? value.bio : '',
      followers: Array.isArray(value.followers) ? value.followers.filter((id): id is string => typeof id === 'string') : [],
      following: Array.isArray(value.following) ? value.following.filter((id): id is string => typeof id === 'string') : [],
      isPrivate: value.isPrivate === true,
      whoCanMessage: value.whoCanMessage === 'following' || value.whoCanMessage === 'nobody' ? value.whoCanMessage : 'everyone',
      activityVisibility: value.activityVisibility === 'following' || value.activityVisibility === 'nobody' ? value.activityVisibility : 'everyone',
      notifyLikes: value.notifyLikes !== false,
      notifyComments: value.notifyComments !== false,
      notifyFollows: value.notifyFollows !== false,
      theme: value.theme === 'dark' ? 'dark' : 'light',
      blockedUsers: Array.isArray(value.blockedUsers) ? value.blockedUsers.filter((id): id is string => typeof id === 'string') : [],
    }]
  })

  // Keep legacy demo profiles available to local social data, but remove their
  // old plaintext passwords because they are no longer authentication records.
  if (parsed.some((item) => Boolean(item && typeof item === 'object' && 'password' in item))) {
    try { localStorage.setItem(LEGACY_ACCOUNTS_KEY, JSON.stringify(accounts)) } catch { /* The app never uses legacy passwords for auth. */ }
  }
  return accounts
}

function readToken(): string | null {
  try {
    const persistentToken = localStorage.getItem(PERSISTENT_TOKEN_KEY)
    if (persistentToken) return persistentToken
  } catch { /* Try the tab-scoped session below. */ }
  try { return sessionStorage.getItem(SESSION_TOKEN_KEY) } catch { return null }
}

// eslint-disable-next-line react/only-export-components
export function getStoredAuthToken(): string | null {
  return readToken()
}

function persistToken(token: string, remember: boolean): boolean {
  try {
    localStorage.removeItem(PERSISTENT_TOKEN_KEY)
    sessionStorage.removeItem(SESSION_TOKEN_KEY)
    localStorage.removeItem(LEGACY_PERSISTENT_SESSION_KEY)
    sessionStorage.removeItem(LEGACY_SESSION_KEY)
    if (remember) localStorage.setItem(PERSISTENT_TOKEN_KEY, token)
    else sessionStorage.setItem(SESSION_TOKEN_KEY, token)
    return true
  } catch { return false }
}

function clearToken() {
  try { localStorage.removeItem(PERSISTENT_TOKEN_KEY) } catch { /* Best effort. */ }
  try { sessionStorage.removeItem(SESSION_TOKEN_KEY) } catch { /* Best effort. */ }
  try { localStorage.removeItem(LEGACY_PERSISTENT_SESSION_KEY) } catch { /* Best effort. */ }
  try { sessionStorage.removeItem(LEGACY_SESSION_KEY) } catch { /* Best effort. */ }
}

function mergeAccount(accounts: AuthUser[], user: AuthUser): AuthUser[] {
  return [...accounts.filter((account) => account.id !== user.id && account.username.toLowerCase() !== user.username.toLowerCase()), user]
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed. Please try again.'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [accounts, setAccounts] = useState<AuthUser[]>(readLegacyProfiles)
  const [loading, setLoading] = useState(() => Boolean(readToken()))
  const [sessionError, setSessionError] = useState('')

  useEffect(() => {
    const token = readToken()
    if (!token) return
    let active = true

    void apiRequest<MeResponse>('auth/me', { token })
      .then((response) => {
        if (!active) return
        const restoredUser = normalizeUser(response.user)
        setUser(restoredUser)
        setAccounts((current) => mergeAccount(current, restoredUser))
      })
      .catch((error: unknown) => {
        if (!active) return
        if (error instanceof ApiError && error.status === 401) clearToken()
        setUser(null)
        setSessionError(errorMessage(error))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [])

  const searchUsers = useCallback(async (query: string): Promise<string | null> => {
    const token = readToken()
    if (!token) return 'Your session has expired. Please log in again.'
    try {
      const response = await apiRequest<UserSearchResponse>(`users/search?q=${encodeURIComponent(query)}&limit=100`, { token })
      const foundUsers = response.users.map(normalizeUser)
      setAccounts((current) => foundUsers.reduce<AuthUser[]>(mergeAccount, current))
      return null
    } catch (error) {
      return errorMessage(error)
    }
  }, [])

  const value = useMemo<AuthContextValue>(() => ({
    user,
    accounts,
    loading,
    sessionError,
    async login(email, password, remember) {
      try {
        const response = await apiRequest<AuthResponse>('auth/login', {
          method: 'POST',
          body: { email: email.trim(), password },
        })
        if (!persistToken(response.token, remember)) return 'Browser storage is unavailable. Could not preserve this login.'
        const profile = await apiRequest<MeResponse>('auth/me', { token: response.token }).catch(() => null)
        const authenticatedUser = normalizeUser(profile?.user ?? response.user)
        setAccounts((current) => mergeAccount(current, authenticatedUser))
        setUser(authenticatedUser)
        setSessionError('')
        return null
      } catch (error) {
        return errorMessage(error)
      }
    },
    async register(details) {
      const normalizedDetails = {
        fullName: details.fullName.trim(),
        username: details.username.trim(),
        email: details.email.trim().toLowerCase(),
        password: details.password,
      }

      try {
        const response = await apiRequest<AuthResponse>('auth/register', { method: 'POST', body: normalizedDetails })
        if (!persistToken(response.token, true)) return 'Your account was created, but this browser could not save the session. Please log in.'
        const profile = await apiRequest<MeResponse>('auth/me', { token: response.token }).catch(() => null)
        const authenticatedUser = normalizeUser(profile?.user ?? response.user)
        setAccounts((current) => mergeAccount(current, authenticatedUser))
        setUser(authenticatedUser)
        setSessionError('')
        return null
      } catch (error) {
        return errorMessage(error)
      }
    },
    async updateProfile(details) {
      if (!user) return 'You need to be logged in to edit your profile.'
      const token = readToken()
      if (!token) return 'Your session has expired. Please log in again.'

      try {
        const response = await apiRequest<ProfileResponse>('users/me', {
          method: 'PATCH',
          token,
          body: {
            fullName: details.fullName.trim(),
            username: details.username.trim(),
            bio: details.bio.trim(),
            profilePicture: details.avatar,
            isPrivate: details.isPrivate ?? user.isPrivate,
            ...(details.whoCanMessage !== undefined ? { whoCanMessage: details.whoCanMessage } : {}),
            ...(details.activityVisibility !== undefined ? { activityVisibility: details.activityVisibility } : {}),
            ...(details.notifyLikes !== undefined ? { notifyLikes: details.notifyLikes } : {}),
            ...(details.notifyComments !== undefined ? { notifyComments: details.notifyComments } : {}),
            ...(details.notifyFollows !== undefined ? { notifyFollows: details.notifyFollows } : {}),
            ...(details.theme !== undefined ? { theme: details.theme } : {}),
          },
        })
        const updatedUser = normalizeUser(response.user)
        setUser(updatedUser)
        setAccounts((current) => mergeAccount(current, updatedUser))
        return null
      } catch (error) {
        return errorMessage(error)
      }
    },
    searchUsers,
    async changeFollow(targetId, follow) {
      if (!user) return 'You need to be logged in to follow users.'
      if (targetId === user.id) return 'You cannot follow yourself.'
      const token = readToken()
      if (!token) return 'Your session has expired. Please log in again.'
      try {
        const response = await apiRequest<FollowResponse>(`users/${encodeURIComponent(targetId)}/follow`, {
          method: follow ? 'POST' : 'DELETE',
          token,
        })
        if (response.isFollowing !== follow) return 'The follow status could not be confirmed. Please refresh and try again.'
        setUser((current) => current ? {
          ...current,
          following: response.isFollowing
            ? [...new Set([...current.following, targetId])]
            : current.following.filter((id) => id !== targetId),
        } : current)
        setAccounts((current) => current.map((account) => account.id === user.id
          ? { ...account, following: response.isFollowing ? [...new Set([...account.following, targetId])] : account.following.filter((id) => id !== targetId) }
          : account))
        return null
      } catch (error) {
        if (error instanceof ApiError && error.status === 501) {
          return 'This account is private. Follow requests are not supported yet.'
        }
        return errorMessage(error)
      }
    },
    async changeBlock(targetId, block) {
      if (!user) return 'You need to be logged in to manage blocked users.'
      if (targetId === user.id) return 'You cannot block yourself.'
      const token = readToken()
      if (!token) return 'Your session has expired. Please log in again.'
      try {
        const response = await apiRequest<BlockResponse>(`users/${encodeURIComponent(targetId)}/block`, {
          method: block ? 'POST' : 'DELETE',
          token,
        })
        setUser((current) => current ? {
          ...current,
          blockedUsers: response.blockedUsers,
          ...(response.following ? { following: response.following } : {}),
          ...(response.followers ? { followers: response.followers } : {}),
        } : current)
        setAccounts((current) => current.map((account) => account.id === user.id ? {
          ...account,
          blockedUsers: response.blockedUsers,
          ...(response.following ? { following: response.following } : {}),
          ...(response.followers ? { followers: response.followers } : {}),
        } : account))
        return null
      } catch (error) {
        return errorMessage(error)
      }
    },
    async refreshMe() {
      const token = readToken()
      if (!token) return
      try {
        const response = await apiRequest<MeResponse>('auth/me', { token })
        const refreshed = normalizeUser(response.user)
        setUser(refreshed)
        setAccounts((current) => mergeAccount(current, refreshed))
      } catch {
        /* Best effort refresh. */
      }
    },
    async changePassword(currentPassword, newPassword) {
      if (!user) return 'You need to be logged in to change your password.'
      const token = readToken()
      if (!token) return 'Your session has expired. Please log in again.'
      try {
        await apiRequest<{ success: true; message: string }>('users/me/password', {
          method: 'PATCH',
          token,
          body: { currentPassword, newPassword },
        })
        return null
      } catch (error) {
        return errorMessage(error)
      }
    },
    async deleteAccount(password) {
      if (!user) return 'You need to be logged in to delete your account.'
      const token = readToken()
      if (!token) return 'Your session has expired. Please log in again.'
      try {
        await apiRequest<{ success: true; message: string }>('users/me', {
          method: 'DELETE',
          token,
          body: { password },
        })
        clearToken()
        setSessionError('')
        setUser(null)
        return null
      } catch (error) {
        return errorMessage(error)
      }
    },
    logout() {
      clearToken()
      setSessionError('')
      setUser(null)
    },
  }), [accounts, loading, searchUsers, sessionError, user])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react/only-export-components
export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within an AuthProvider')
  return context
}
