import type { AuthUser } from './context/AuthContext'
import type { Person } from './types'

export function avatarForName(name: string) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f09433"/><stop offset=".5" stop-color="#e1306c"/><stop offset="1" stop-color="#833ab4"/></linearGradient></defs><rect width="160" height="160" rx="80" fill="url(#a)"/><text x="80" y="91" dominant-baseline="middle" text-anchor="middle" fill="white" font-family="Arial,sans-serif" font-size="54" font-weight="700">${initials}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

export function accountToPerson(account: AuthUser): Person {
  return {
    id: account.id,
    username: account.username,
    name: account.fullName,
    avatar: account.avatar || avatarForName(account.fullName),
    bio: account.bio ?? '',
    isPrivate: account.isPrivate,
  }
}
