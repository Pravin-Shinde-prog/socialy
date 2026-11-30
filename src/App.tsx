import { useEffect, useState } from 'react'
import { Bell, Bookmark, House, LogOut, MessageCircle, Plus, Search, Settings, Sparkles } from 'lucide-react'
import { Link, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import Sidebar from './components/Sidebar'
import Stories from './components/Stories'
import PostCard from './components/PostCard'
import RightSidebar from './components/RightSidebar'
import CreatePostModal from './components/CreatePostModal'
import { GuestRoute, ProtectedRoute } from './routes/ProtectedRoute'
import { useAuth } from './context/AuthContext'
import { SocialProvider, useSocial } from './context/SocialContext'
import { accountToPerson } from './profileUtils'
import Login from './pages/Login'
import Register from './pages/Register'
import ForgotPassword from './pages/ForgotPassword'
import ProfilePage from './pages/ProfilePage'
import ExplorePage from './pages/ExplorePage'
import NotificationsPage from './pages/NotificationsPage'
import MessagesPage from './pages/MessagesPage'
import SavedPage from './pages/SavedPage'
import SettingsPage from './pages/SettingsPage'
import { getStorageError, STORAGE_ERROR_EVENT } from './storage'

function StorageErrorNotice() {
  const [message, setMessage] = useState(getStorageError)
  useEffect(() => {
    const onError = (event: Event) => setMessage((event as CustomEvent<string>).detail)
    window.addEventListener(STORAGE_ERROR_EVENT, onError)
    return () => window.removeEventListener(STORAGE_ERROR_EVENT, onError)
  }, [])
  return message ? <div className="storage-error-notice" role="alert"><span>{message}</span><button aria-label="Dismiss storage warning" onClick={() => setMessage('')}>×</button></div> : null
}

function HomeFeed() {
  const { user, logout } = useAuth()
  const social = useSocial()
  const profile = accountToPerson(user!)
  const [createOpen, setCreateOpen] = useState(false)
  const [feedTab, setFeedTab] = useState<'all' | 'following'>('all')
  const followedIds = social.followingByUser[user!.id] ?? []
  const posts = social.posts
    .filter((post) => social.canViewProfilePosts(post.user.id))
    .filter((post) => feedTab === 'all' || post.user.id === user!.id || followedIds.includes(post.user.id))
  const toggleLike = (id: string) => social.toggleLike(id)
  const toggleSave = (id: string) => social.toggleSavedPost(id)
  const addComment = (id: string, text: string) => social.addComment(id, text)
  return <div className="app-shell" id="home">
    <Sidebar onCreate={() => setCreateOpen(true)} user={profile} onLogout={logout} />
    <header className="mobile-header"><a className="brand" href="#home"><span className="brand-mark"><Sparkles size={21} /></span><span className="brand-word">socialy</span></a><button className="icon-button" aria-label="Create post" onClick={() => setCreateOpen(true)}><Plus size={24} /></button></header>
    <main className="feed-column"><Stories user={profile} /><button className="composer-trigger" onClick={() => setCreateOpen(true)}><img className="composer-avatar" src={profile.avatar} alt="" /><span>Share a moment, {profile.name.split(' ')[0]}…</span><span className="composer-action"><Plus size={17} /> Create post</span></button><div className="feed-heading" role="tablist" aria-label="Feed posts"><button role="tab" aria-selected={feedTab === 'all'} className={feedTab === 'all' ? 'feed-tab-active' : ''} onClick={() => setFeedTab('all')}>All</button><button role="tab" aria-selected={feedTab === 'following'} className={feedTab === 'following' ? 'feed-tab-active' : ''} onClick={() => setFeedTab('following')}>Following</button></div>{social.postsError && <p className="feed-error" role="alert">{social.postsError}</p>}{social.postsLoading && posts.length === 0 ? <div className="feed-empty" role="status">Loading posts…</div> : posts.length ? <div className="posts-list">{posts.map((post) => <PostCard key={post.id} post={post} currentUserId={user!.id} isLiked={social.isPostLiked(post.id)} isSaved={social.isPostSaved(post.id)} isOwner={social.canManagePost(post.id)} onLike={toggleLike} onSave={toggleSave} onComment={addComment} onDeleteComment={social.deleteComment} onEdit={social.editPost} onDelete={social.deletePost} />)}{social.hasMorePosts && <button className="load-more-posts" disabled={social.postsLoading} onClick={() => { void social.loadMorePosts() }}>{social.postsLoading ? 'Loading…' : 'Load more posts'}</button>}</div> : <div className="feed-empty"><strong>{feedTab === 'following' && followedIds.length === 0 ? 'Your Following feed is ready' : 'No posts to show yet'}</strong><p>{feedTab === 'following' && followedIds.length === 0 ? 'Follow people to see their posts here. Your own posts will appear here too.' : 'Posts shared by registered users will appear here.'}</p><Link to="/explore">Explore people and posts</Link></div>}</main>
    <RightSidebar user={profile} onLogout={logout} />
    <nav className="mobile-nav" aria-label="Mobile navigation"><Link to="/" aria-label="Home" className="mobile-active"><House size={23} fill="currentColor" /></Link><Link to="/explore" aria-label="Search"><Search size={23} /></Link><button aria-label="Create" onClick={() => setCreateOpen(true)}><Plus size={24} /></button><Link to="/messages" aria-label={`Messages${social.unreadMessageCount ? `, ${social.unreadMessageCount} unread` : ''}`} className="mobile-message-link"><MessageCircle size={23} />{social.unreadMessageCount > 0 && <span className="notification-badge">{social.unreadMessageCount > 99 ? '99+' : social.unreadMessageCount}</span>}</Link><Link to="/saved" aria-label="Saved posts"><Bookmark size={23} /></Link><Link to="/notifications" aria-label={`Notifications${social.unreadNotificationCount ? `, ${social.unreadNotificationCount} unread` : ''}`} className="mobile-notification-link"><Bell size={23} />{social.unreadNotificationCount > 0 && <span className="notification-badge">{social.unreadNotificationCount}</span>}</Link><Link to="/settings" aria-label="Settings"><Settings size={23} /></Link><Link aria-label="Profile" className="mobile-profile" to={`/profile/${encodeURIComponent(profile.username)}`}><img className="mobile-avatar" src={profile.avatar} alt="" /></Link><button className="mobile-logout" aria-label="Log out" onClick={logout}><LogOut size={20} /></button></nav>
    {createOpen && <CreatePostModal user={profile} onClose={() => setCreateOpen(false)} onCreate={social.addPost} />}
  </div>
}

function ProtectedSocialLayout() {
  return <SocialProvider><Outlet /></SocialProvider>
}

export default function App() {
  return <><StorageErrorNotice /><Routes>
    <Route element={<ProtectedRoute />}><Route element={<ProtectedSocialLayout />}><Route path="/" element={<HomeFeed />} /><Route path="/explore" element={<ExplorePage />} /><Route path="/messages" element={<MessagesPage />} /><Route path="/notifications" element={<NotificationsPage />} /><Route path="/saved" element={<SavedPage />} /><Route path="/settings" element={<SettingsPage />} /><Route path="/profile/:username" element={<ProfilePage />} /></Route></Route>
    <Route element={<GuestRoute />}><Route path="/login" element={<Login />} /><Route path="/register" element={<Register />} /></Route>
    <Route path="/forgot-password" element={<ForgotPassword />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></>
}
