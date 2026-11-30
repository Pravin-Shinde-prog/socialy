import { useEffect, useState } from 'react'
import { Bell, Bookmark, Check, Compass, House, LogOut, MessageCircle, Plus, Search, Settings, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import CreatePostModal from '../components/CreatePostModal'
import { useAuth } from '../context/AuthContext'
import { useSocial } from '../context/SocialContext'
import { accountToPerson } from '../profileUtils'

function timeAgo(value: string) {
  const timestamp = new Date(value).getTime()
  if (!Number.isFinite(timestamp)) return ''
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (seconds < 60) return 'just now'
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`
  return new Date(value).toLocaleDateString()
}

export default function NotificationsPage() {
  const { user, logout } = useAuth()
  const social = useSocial()
  const profile = accountToPerson(user!)
  const [createOpen, setCreateOpen] = useState(false)
  const refreshNotifications = social.refreshNotifications
  const refreshFollowRequests = social.refreshFollowRequests
  useEffect(() => {
    void refreshNotifications()
    void refreshFollowRequests()
  }, [refreshFollowRequests, refreshNotifications])
  const regularNotifications = social.notifications.filter((notification) => notification.type !== 'follow_request')

  return <div className="app-shell notification-shell">
    <Sidebar onCreate={() => setCreateOpen(true)} user={profile} onLogout={logout} />
    <main className="notifications-page">
      <header className="notifications-heading"><div><h1>Notifications</h1><p>{social.unreadNotificationCount ? `${social.unreadNotificationCount} unread` : 'You’re all caught up'}</p></div>{social.unreadNotificationCount > 0 && <button className="mark-all-read" onClick={() => { void social.markAllNotificationsRead() }}>Mark all as read</button>}</header>
      {social.notificationsError && <p className="feed-error" role="alert">{social.notificationsError}</p>}
      {social.incomingFollowRequests.length > 0 && <section className="follow-requests-section" aria-label="Follow requests"><h2>Follow requests</h2>{social.incomingFollowRequests.map((request) => {
        const requestNotification = social.notifications.find((notification) => notification.eventKey === `follow_request:${request.targetId}:${request.requesterId}`)
        return <article key={request.id} className={`follow-request-item${requestNotification && !requestNotification.read ? ' notification-unread' : ''}`}>
          <Link to={`/profile/${encodeURIComponent(request.requester.username)}`} className="notification-link" onClick={() => requestNotification && void social.markNotificationRead(requestNotification.id)}><img src={request.requester.avatar} alt="" /><span className="notification-message"><strong>{request.requester.username}</strong> requested to follow you<time>{timeAgo(request.createdAt)}</time></span></Link>
          <button className="follow-request-accept" aria-label={`Accept ${request.requester.username}'s follow request`} onClick={() => { void social.acceptFollowRequest(request.id) }}><Check size={16} /> Accept</button>
          <button className="follow-request-reject" aria-label={`Reject ${request.requester.username}'s follow request`} onClick={() => { void social.rejectFollowRequest(request.id) }}><X size={16} /> Reject</button>
        </article>
      })}</section>}
      {social.notificationsLoading && regularNotifications.length === 0 ? <div className="notifications-empty" role="status"><p>Loading notifications…</p></div> : regularNotifications.length ? <section className="notification-list" aria-label="Your notifications">{regularNotifications.map((notification) => {
        const actor = social.profiles.find((person) => person.id === notification.actorId)
        const destination = notification.type === 'follow' || notification.type === 'follow_request_accepted' ? `/profile/${encodeURIComponent(actor?.username ?? notification.actorUsername)}` : `/explore?post=${encodeURIComponent(notification.postId ?? '')}`
        const message = notification.type === 'follow' ? 'started following you' : notification.type === 'follow_request_accepted' ? 'accepted your follow request' : notification.type === 'like' ? 'liked your post' : `commented${notification.commentText ? `: “${notification.commentText}”` : ' on your post'}`
        return <article key={notification.id} className={`notification-item ${notification.read ? '' : 'notification-unread'}`}>
          <Link to={destination} className="notification-link" onClick={() => { void social.markNotificationRead(notification.id) }}><img src={actor?.avatar ?? notification.actorAvatar} alt="" /><span className="notification-message"><strong>{actor?.username ?? notification.actorUsername}</strong> {message}<time>{timeAgo(notification.createdAt)}</time></span>{notification.postImageUrl && <img className="notification-post-thumb" src={notification.postImageUrl} alt="" style={{ width: 40, height: 40, borderRadius: 6, objectFit: 'cover', marginLeft: 'auto' }} />}</Link>
          {!notification.read && <button className="notification-read-button" onClick={() => { void social.markNotificationRead(notification.id) }}>Mark as read</button>}
          {!notification.read && <span className="notification-unread-dot" aria-label="Unread" />}
        </article>
      })}{social.hasMoreNotifications && <button className="load-more-posts" disabled={social.notificationsLoading} onClick={() => { void social.loadMoreNotifications() }}>{social.notificationsLoading ? 'Loading…' : 'Load more notifications'}</button>}</section> : social.incomingFollowRequests.length === 0 && <div className="notifications-empty"><span><Bell size={26} /></span><h2>No notifications yet</h2><p>When someone follows you, requests to follow, or interacts with your posts, you’ll see it here.</p></div>}
    </main>
    <nav className="mobile-nav" aria-label="Mobile navigation"><Link to="/"><House size={23} /></Link><Link to="/explore" aria-label="Explore"><Compass size={23} /></Link><Link to="/explore" aria-label="Search"><Search size={23} /></Link><button aria-label="Create" onClick={() => setCreateOpen(true)}><Plus size={24} /></button><Link to="/messages" aria-label={`Messages${social.unreadMessageCount ? `, ${social.unreadMessageCount} unread` : ''}`} className="mobile-message-link"><MessageCircle size={23} />{social.unreadMessageCount > 0 && <span className="notification-badge">{social.unreadMessageCount > 99 ? '99+' : social.unreadMessageCount}</span>}</Link><Link to="/saved" aria-label="Saved posts"><Bookmark size={23} /></Link><Link to="/notifications" aria-label="Notifications" className="mobile-active mobile-notification-link"><Bell size={23} />{social.unreadNotificationCount > 0 && <span className="notification-badge">{social.unreadNotificationCount}</span>}</Link><Link to="/settings" aria-label="Settings"><Settings size={23} /></Link><Link aria-label="Profile" className="mobile-profile" to={`/profile/${encodeURIComponent(profile.username)}`}><img className="mobile-avatar" src={profile.avatar} alt="" /></Link><button className="mobile-logout" aria-label="Log out" onClick={logout}><LogOut size={20} /></button></nav>
    {createOpen && <CreatePostModal user={profile} onClose={() => setCreateOpen(false)} onCreate={social.addPost} />}
  </div>
}
