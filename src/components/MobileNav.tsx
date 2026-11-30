import { Bell, Compass, House, SquarePlus, User } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useSocial } from '../context/SocialContext'
import type { Person } from '../types'

interface MobileNavProps {
  profile: Person
  onCreate: () => void
}

export default function MobileNav({ profile, onCreate }: MobileNavProps) {
  const location = useLocation()
  const social = useSocial()
  const path = location.pathname

  return (
    <nav className="mobile-nav" aria-label="Mobile navigation">
      <Link to="/" aria-label="Home" className={`mobile-nav-item${path === '/' ? ' mobile-active' : ''}`}>
        <House size={24} strokeWidth={path === '/' ? 2.4 : 1.9} fill={path === '/' ? 'currentColor' : 'none'} />
      </Link>
      <Link to="/explore" aria-label="Explore" className={`mobile-nav-item${path === '/explore' ? ' mobile-active' : ''}`}>
        <Compass size={24} strokeWidth={path === '/explore' ? 2.4 : 1.9} />
      </Link>
      <button type="button" aria-label="Create post" className="mobile-nav-item" onClick={onCreate}>
        <SquarePlus size={24} strokeWidth={1.9} />
      </button>
      <Link
        to="/notifications"
        aria-label={`Notifications${social.unreadNotificationCount ? `, ${social.unreadNotificationCount} unread` : ''}`}
        className={`mobile-nav-item mobile-notification-link${path === '/notifications' ? ' mobile-active' : ''}`}
      >
        <Bell size={24} strokeWidth={path === '/notifications' ? 2.4 : 1.9} fill={path === '/notifications' ? 'currentColor' : 'none'} />
        {social.unreadNotificationCount > 0 && (
          <span className="notification-badge">{social.unreadNotificationCount > 99 ? '99+' : social.unreadNotificationCount}</span>
        )}
      </Link>
      <Link
        aria-label="Profile"
        className={`mobile-nav-item mobile-profile${path.startsWith('/profile/') ? ' mobile-active' : ''}`}
        to={`/profile/${encodeURIComponent(profile.username)}`}
      >
        {profile.avatar ? (
          <img className="mobile-avatar" src={profile.avatar} alt="" />
        ) : (
          <User size={24} strokeWidth={path.startsWith('/profile/') ? 2.4 : 1.9} />
        )}
      </Link>
    </nav>
  )
}
