import { Camera, MessageCircle } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useSocial } from '../context/SocialContext'

export default function MobileHeader() {
  const location = useLocation()
  const social = useSocial()
  const isMessages = location.pathname === '/messages'

  return (
    <header className="mobile-header">
      <Link className="brand" to="/" aria-label="Socialy home">
        <span className="brand-mark"><Camera size={22} /></span>
        <span className="brand-word">socialy</span>
      </Link>
      <Link
        to="/messages"
        className={`mobile-dm-link${isMessages ? ' mobile-dm-active' : ''}`}
        aria-label={`Messages${social.unreadMessageCount ? `, ${social.unreadMessageCount} unread` : ''}`}
      >
        <MessageCircle size={23} strokeWidth={isMessages ? 2.4 : 1.9} />
        {social.unreadMessageCount > 0 && (
          <span className="notification-badge">{social.unreadMessageCount > 99 ? '99+' : social.unreadMessageCount}</span>
        )}
      </Link>
    </header>
  )
}
