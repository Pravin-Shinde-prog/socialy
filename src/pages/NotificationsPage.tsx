import { useEffect, useMemo, useState } from 'react'
import { Bell, Check, Heart, MessageCircle, UserCheck, UserPlus, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import MobileHeader from '../components/MobileHeader'
import MobileNav from '../components/MobileNav'
import CreatePostModal from '../components/CreatePostModal'
import { useAuth } from '../context/AuthContext'
import { useSocial } from '../context/SocialContext'
import { accountToPerson } from '../profileUtils'

type NotificationFilter = 'all' | 'unread' | 'following' | 'likes' | 'comments'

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

function getDateGroup(value: string): 'Today' | 'Yesterday' | 'Earlier' {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Earlier'
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return 'Today'
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return 'Earlier'
}

function getInitials(label: string) {
  const parts = label.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  return (parts[0]?.slice(0, 2) ?? 'U').toUpperCase()
}

function NotificationAvatar({ src, name }: { src?: string; name: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const showImage = Boolean(src?.trim()) && failedSrc !== src
  if (showImage) {
    return <img className="notification-avatar-img" src={src} alt="" onError={() => setFailedSrc(src ?? null)} />
  }
  return <span className="notification-avatar-fallback" aria-hidden="true">{getInitials(name)}</span>
}

function NotificationTypeBadge({ type }: { type: 'like' | 'comment' | 'follow' | 'follow_request' | 'follow_request_accepted' }) {
  if (type === 'like') {
    return <span className="notification-type-badge is-like" aria-hidden="true"><Heart size={11} fill="currentColor" /></span>
  }
  if (type === 'comment') {
    return <span className="notification-type-badge is-comment" aria-hidden="true"><MessageCircle size={11} fill="currentColor" /></span>
  }
  if (type === 'follow_request_accepted') {
    return <span className="notification-type-badge is-follow" aria-hidden="true"><UserCheck size={11} /></span>
  }
  return <span className="notification-type-badge is-follow" aria-hidden="true"><UserPlus size={11} /></span>
}

const FILTER_TABS: Array<{ id: NotificationFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'following', label: 'Following' },
  { id: 'likes', label: 'Likes' },
  { id: 'comments', label: 'Comments' },
]

export default function NotificationsPage() {
  const { user, logout } = useAuth()
  const social = useSocial()
  const profile = accountToPerson(user!)
  const [createOpen, setCreateOpen] = useState(false)
  const [activeFilter, setActiveFilter] = useState<NotificationFilter>('all')

  const refreshNotifications = social.refreshNotifications
  const refreshFollowRequests = social.refreshFollowRequests
  useEffect(() => {
    void refreshNotifications()
    void refreshFollowRequests()
  }, [refreshFollowRequests, refreshNotifications])

  const regularNotifications = useMemo(
    () => social.notifications.filter((notification) => notification.type !== 'follow_request'),
    [social.notifications],
  )

  const filteredNotifications = useMemo(() => {
    if (activeFilter === 'unread') return regularNotifications.filter((item) => !item.read)
    if (activeFilter === 'following') return regularNotifications.filter((item) => item.type === 'follow' || item.type === 'follow_request_accepted')
    if (activeFilter === 'likes') return regularNotifications.filter((item) => item.type === 'like')
    if (activeFilter === 'comments') return regularNotifications.filter((item) => item.type === 'comment')
    return regularNotifications
  }, [activeFilter, regularNotifications])

  const groupedNotifications = useMemo(() => {
    const groups: Record<'Today' | 'Yesterday' | 'Earlier', typeof filteredNotifications> = {
      Today: [],
      Yesterday: [],
      Earlier: [],
    }
    for (const item of filteredNotifications) {
      groups[getDateGroup(item.createdAt)].push(item)
    }
    return (['Today', 'Yesterday', 'Earlier'] as const)
      .map((label) => ({ label, items: groups[label] }))
      .filter((group) => group.items.length > 0)
  }, [filteredNotifications])

  const showFollowRequests = social.incomingFollowRequests.length > 0
    && (activeFilter === 'all' || activeFilter === 'following' || activeFilter === 'unread')

  return <div className="app-shell notification-shell">
    <Sidebar onCreate={() => setCreateOpen(true)} user={profile} onLogout={logout} />
    <MobileHeader />
    <main className="notifications-page">
      <header className="notifications-heading-card">
        <div className="notifications-heading-main">
          <span className="notifications-header-badge" aria-hidden="true"><Bell size={22} /></span>
          <div>
            <h1>Notifications</h1>
            <p>{social.unreadNotificationCount ? `${social.unreadNotificationCount} unread ${social.unreadNotificationCount === 1 ? 'notification' : 'notifications'}` : 'You’re all caught up'}</p>
          </div>
        </div>
        {social.unreadNotificationCount > 0 && (
          <button type="button" className="mark-all-read" onClick={() => { void social.markAllNotificationsRead() }}>
            <Check size={15} />
            <span>Mark all as read</span>
          </button>
        )}
      </header>

      <div className="notification-filters" role="tablist" aria-label="Filter notifications">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeFilter === tab.id}
            className={`notification-filter-tab${activeFilter === tab.id ? ' is-active' : ''}`}
            onClick={() => setActiveFilter(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {social.notificationsError && <p className="feed-error" role="alert">{social.notificationsError}</p>}

      {showFollowRequests && (
        <section className="follow-requests-section" aria-label="Follow requests">
          <div className="follow-requests-header">
            <h2>Follow requests</h2>
            <span className="follow-requests-count">{social.incomingFollowRequests.length}</span>
          </div>
          <div className="follow-requests-list">
            {social.incomingFollowRequests.map((request) => {
              const requestNotification = social.notifications.find((notification) => notification.eventKey === `follow_request:${request.targetId}:${request.requesterId}`)
              const isUnread = Boolean(requestNotification && !requestNotification.read)
              return <article key={request.id} className={`follow-request-card${isUnread ? ' notification-unread' : ''}`}>
                <Link
                  to={`/profile/${encodeURIComponent(request.requester.username)}`}
                  className="notification-link"
                  onClick={() => requestNotification && void social.markNotificationRead(requestNotification.id)}
                >
                  <span className="notification-avatar-wrap">
                    <NotificationAvatar src={request.requester.avatar} name={request.requester.name || request.requester.username} />
                    <NotificationTypeBadge type="follow_request" />
                  </span>
                  <span className="notification-message">
                    <strong>{request.requester.username}</strong> requested to follow you
                    <time>{timeAgo(request.createdAt)}</time>
                  </span>
                </Link>
                <div className="follow-request-actions">
                  <button type="button" className="follow-request-accept" aria-label={`Accept ${request.requester.username}'s follow request`} onClick={() => { void social.acceptFollowRequest(request.id) }}>
                    <Check size={15} /> Accept
                  </button>
                  <button type="button" className="follow-request-reject" aria-label={`Reject ${request.requester.username}'s follow request`} onClick={() => { void social.rejectFollowRequest(request.id) }}>
                    <X size={15} /> Reject
                  </button>
                </div>
              </article>
            })}
          </div>
        </section>
      )}

      {social.notificationsLoading && regularNotifications.length === 0 ? (
        <div className="notifications-empty" role="status"><p>Loading notifications…</p></div>
      ) : groupedNotifications.length > 0 ? (
        <section className="notification-groups" aria-label="Your notifications">
          {groupedNotifications.map((group) => (
            <div className="notification-group" key={group.label}>
              <h2 className="notification-group-title">{group.label}</h2>
              <div className="notification-cards">
                {group.items.map((notification) => {
                  const actor = social.profiles.find((person) => person.id === notification.actorId)
                  const actorName = actor?.name || actor?.username || notification.actorUsername
                  const actorUsername = actor?.username ?? notification.actorUsername
                  const destination = notification.type === 'follow' || notification.type === 'follow_request_accepted'
                    ? `/profile/${encodeURIComponent(actorUsername)}`
                    : `/explore?post=${encodeURIComponent(notification.postId ?? '')}`
                  const message = notification.type === 'follow'
                    ? 'started following you'
                    : notification.type === 'follow_request_accepted'
                      ? 'accepted your follow request'
                      : notification.type === 'like'
                        ? 'liked your post'
                        : `commented${notification.commentText ? `: “${notification.commentText}”` : ' on your post'}`

                  return <article key={notification.id} className={`notification-card${notification.read ? '' : ' notification-unread'}`}>
                    <Link to={destination} className="notification-link" onClick={() => { void social.markNotificationRead(notification.id) }}>
                      <span className="notification-avatar-wrap">
                        <NotificationAvatar src={actor?.avatar ?? notification.actorAvatar} name={actorName} />
                        <NotificationTypeBadge type={notification.type} />
                      </span>
                      <span className="notification-message">
                        <strong>{actorUsername}</strong> {message}
                        <time>{timeAgo(notification.createdAt)}</time>
                      </span>
                      {notification.postImageUrl && <img className="notification-post-thumb" src={notification.postImageUrl} alt="" />}
                    </Link>
                    {!notification.read && (
                      <div className="notification-card-controls">
                        <button type="button" className="notification-read-button" onClick={() => { void social.markNotificationRead(notification.id) }}>Mark as read</button>
                        <span className="notification-unread-dot" aria-label="Unread" />
                      </div>
                    )}
                  </article>
                })}
              </div>
            </div>
          ))}
          {social.hasMoreNotifications && activeFilter === 'all' && (
            <button type="button" className="load-more-posts" disabled={social.notificationsLoading} onClick={() => { void social.loadMoreNotifications() }}>
              {social.notificationsLoading ? 'Loading…' : 'Load more notifications'}
            </button>
          )}
        </section>
      ) : !showFollowRequests && (
        <div className="notifications-empty">
          <span className="notifications-empty-badge"><Bell size={28} /></span>
          <h2>You're all caught up!</h2>
          <p>{activeFilter === 'all' ? 'When someone interacts with you, you’ll see it here.' : `No ${activeFilter} notifications right now.`}</p>
        </div>
      )}
    </main>
    <MobileNav profile={profile} onCreate={() => setCreateOpen(true)} />
    {createOpen && <CreatePostModal user={profile} onClose={() => setCreateOpen(false)} onCreate={social.addPost} />}
  </div>
}
