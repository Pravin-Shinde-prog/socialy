import { useState } from 'react'
import { Bell, Bookmark, Camera, Compass, House, LogOut, Menu, MessageCircle, Search, Settings, SquarePlus } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useSocial } from '../context/SocialContext'
import type { Person } from '../types'

interface SidebarProps { onCreate: () => void; user: Person; onLogout: () => void }

const navItems = [
  { label: 'Home', Icon: House }, { label: 'Search', Icon: Search }, { label: 'Explore', Icon: Compass }, { label: 'Saved', Icon: Bookmark },
  { label: 'Messages', Icon: MessageCircle }, { label: 'Notifications', Icon: Bell }, { label: 'Settings', Icon: Settings },
]

export default function Sidebar({ onCreate, user, onLogout }: SidebarProps) {
  const location = useLocation()
  const social = useSocial()
  const [active, setActive] = useState('Home')
  const [moreOpen, setMoreOpen] = useState(false)
  const currentActive = location.pathname === '/explore' ? 'Explore' : location.pathname === '/saved' ? 'Saved' : location.pathname === '/messages' ? 'Messages' : location.pathname === '/notifications' ? 'Notifications' : location.pathname === '/settings' ? 'Settings' : location.pathname.startsWith('/profile/') ? 'Profile' : active
  return <aside className="sidebar">
    <a className="brand" href="#home" aria-label="Socialy home"><span className="brand-mark"><Camera size={23} /></span><span className="brand-word">socialy</span></a>
    <nav className="nav-list" aria-label="Main navigation">
      {navItems.map(({ label, Icon }) => label === 'Explore' || label === 'Search' || label === 'Home' || label === 'Notifications' || label === 'Messages' || label === 'Saved' || label === 'Settings' ? <Link key={label} to={label === 'Home' ? '/' : label === 'Notifications' ? '/notifications' : label === 'Messages' ? '/messages' : label === 'Saved' ? '/saved' : label === 'Settings' ? '/settings' : '/explore'} className={`nav-item ${currentActive === label ? 'nav-active' : ''}`} onClick={() => setActive(label)}><Icon size={23} strokeWidth={currentActive === label ? 2.5 : 1.8} /><span>{label}</span>{label === 'Notifications' && social.unreadNotificationCount > 0 && <span className="notification-badge">{social.unreadNotificationCount}</span>}{label === 'Messages' && social.unreadMessageCount > 0 && <span className="notification-badge">{social.unreadMessageCount > 99 ? '99+' : social.unreadMessageCount}</span>}</Link> : <button key={label} className={`nav-item ${currentActive === label ? 'nav-active' : ''}`} onClick={() => setActive(label)}><Icon size={23} strokeWidth={currentActive === label ? 2.5 : 1.8} /><span>{label}</span></button>)}
      <button className="nav-item" onClick={onCreate}><SquarePlus size={23} strokeWidth={1.8} /><span>Create</span></button>
    </nav>
    <div className="sidebar-bottom"><Link className={`nav-item profile-nav ${active === 'Profile' ? 'nav-active' : ''}`} to={`/profile/${encodeURIComponent(user.username)}`} onClick={() => setActive('Profile')}><img src={user.avatar} alt="" /><span>{user.username}</span></Link><div className="sidebar-more-wrap"><button className="nav-item" aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)}><Menu size={23} strokeWidth={1.8} /><span>More</span></button>{moreOpen && <div className="sidebar-more-menu"><Link to="/settings" onClick={() => setMoreOpen(false)}><Settings size={18} /> Settings</Link><button onClick={onLogout}><LogOut size={18} /> Log out</button></div>}</div></div>
  </aside>
}
