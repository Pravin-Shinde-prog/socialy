import { useState } from 'react'
import { Bell, Bookmark, Camera, Compass, House, LogOut, Menu, MessageCircle, Settings, SquarePlus } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useSocial } from '../context/SocialContext'
import type { Person } from '../types'

interface SidebarProps { onCreate: () => void; user: Person; onLogout: () => void }

const navItems = [
  { label: 'Home', to: '/', Icon: House },
  { label: 'Explore', to: '/explore', Icon: Compass },
  { label: 'Saved', to: '/saved', Icon: Bookmark },
  { label: 'Messages', to: '/messages', Icon: MessageCircle },
  { label: 'Notifications', to: '/notifications', Icon: Bell },
  { label: 'Settings', to: '/settings', Icon: Settings },
]

export default function Sidebar({ onCreate, user, onLogout }: SidebarProps) {
  const location = useLocation()
  const social = useSocial()
  const [moreOpen, setMoreOpen] = useState(false)
  const path = location.pathname
  const currentActive = path === '/explore'
    ? 'Explore'
    : path === '/saved'
      ? 'Saved'
      : path === '/messages'
        ? 'Messages'
        : path === '/notifications'
          ? 'Notifications'
          : path === '/settings'
            ? 'Settings'
            : path.startsWith('/profile/')
              ? 'Profile'
              : 'Home'

  return <aside className="sidebar">
    <Link className="brand" to="/" aria-label="Socialy home"><span className="brand-mark"><Camera size={23} /></span><span className="brand-word">socialy</span></Link>
    <nav className="nav-list" aria-label="Main navigation">
      {navItems.map(({ label, to, Icon }) => (
        <Link key={label} to={to} className={`nav-item ${currentActive === label ? 'nav-active' : ''}`}>
          <Icon size={22} strokeWidth={currentActive === label ? 2.4 : 1.8} />
          <span>{label}</span>
          {label === 'Notifications' && social.unreadNotificationCount > 0 && <span className="notification-badge">{social.unreadNotificationCount > 99 ? '99+' : social.unreadNotificationCount}</span>}
          {label === 'Messages' && social.unreadMessageCount > 0 && <span className="notification-badge">{social.unreadMessageCount > 99 ? '99+' : social.unreadMessageCount}</span>}
        </Link>
      ))}
      <button type="button" className="nav-item" onClick={onCreate}><SquarePlus size={22} strokeWidth={1.8} /><span>Create</span></button>
    </nav>
    <div className="sidebar-bottom"><Link className={`nav-item profile-nav ${currentActive === 'Profile' ? 'nav-active' : ''}`} to={`/profile/${encodeURIComponent(user.username)}`}><img src={user.avatar} alt="" /><span>{user.username}</span></Link><div className="sidebar-more-wrap"><button type="button" className="nav-item" aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)}><Menu size={22} strokeWidth={1.8} /><span>More</span></button>{moreOpen && <div className="sidebar-more-menu"><Link to="/settings" onClick={() => setMoreOpen(false)}><Settings size={18} /> Settings</Link><button type="button" onClick={onLogout}><LogOut size={18} /> Log out</button></div>}</div></div>
  </aside>
}
