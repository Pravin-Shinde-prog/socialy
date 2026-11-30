import { Bell, Bookmark, Compass, House, LogOut, MessageCircle, Plus, Settings } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useSocial } from '../context/SocialContext'
import type { Person } from '../types'

interface MobileNavProps {
  profile: Person
  onCreate: () => void
  onLogout: () => void
}

export default function MobileNav({ profile, onCreate, onLogout }: MobileNavProps) {
  const location = useLocation()
  const social = useSocial()
  const path = location.pathname

  return (
    <nav className="mobile-nav" aria-label="Mobile navigation">
      <Link to="/" aria-label="Home" className={path === '/' ? 'mobile-active' : undefined}>
        <House size={22} fill={path === '/' ? 'currentColor' : 'none'} />
      </Link>
      <Link to="/explore" aria-label="Explore" className={path === '/explore' ? 'mobile-active' : undefined}>
        <Compass size={22} />
      </Link>
      <button type="button" aria-label="Create" onClick={onCreate}>
        <Plus size={23} />
      </button>
      <Link
        to="/messages"
        aria-label={`Messages${social.unreadMessageCount ? `, ${social.unreadMessageCount} unread` : ''}`}
        className={`mobile-message-link${path === '/messages' ? ' mobile-active' : ''}`}
      >
        <MessageCircle size={22} />
        {social.unreadMessageCount > 0 && (
          <span className="notification-badge">{social.unreadMessageCount > 99 ? '99+' : social.unreadMessageCount}</span>
        )}
      </Link>
      <Link to="/saved" aria-label="Saved posts" className={path === '/saved' ? 'mobile-active' : undefined}>
        <Bookmark size={22} />
      </Link>
      <Link
        to="/notifications"
        aria-label={`Notifications${social.unreadNotificationCount ? `, ${social.unreadNotificationCount} unread` : ''}`}
        className={`mobile-notification-link${path === '/notifications' ? ' mobile-active' : ''}`}
      >
        <Bell size={22} />
        {social.unreadNotificationCount > 0 && (
          <span className="notification-badge">{social.unreadNotificationCount > 99 ? '99+' : social.unreadNotificationCount}</span>
        )}
      </Link>
      <Link to="/settings" aria-label="Settings" className={path === '/settings' ? 'mobile-active' : undefined}>
        <Settings size={22} />
      </Link>
      <Link
        aria-label="Profile"
        className={`mobile-profile${path.startsWith('/profile/') ? ' mobile-active' : ''}`}
        to={`/profile/${encodeURIComponent(profile.username)}`}
      >
        <img className="mobile-avatar" src={profile.avatar} alt="" />
      </Link>
      <button type="button" className="mobile-logout" aria-label="Log out" onClick={onLogout}>
        <LogOut size={20} />
      </button>
    </nav>
  )
}
