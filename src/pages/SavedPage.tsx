import { useEffect, useState } from 'react'
import { Bell, Bookmark, Compass, House, LogOut, MessageCircle, Plus, Search, Settings } from 'lucide-react'
import { Link } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import CreatePostModal from '../components/CreatePostModal'
import PostCard from '../components/PostCard'
import { useAuth } from '../context/AuthContext'
import { useSocial } from '../context/SocialContext'
import { accountToPerson } from '../profileUtils'

export default function SavedPage() {
  const { user, logout } = useAuth()
  const social = useSocial()
  const profile = accountToPerson(user!)
  const [createOpen, setCreateOpen] = useState(false)
  const refreshSavedPosts = social.refreshSavedPosts
  useEffect(() => {
    void refreshSavedPosts()
  }, [refreshSavedPosts])
  const toggleLike = (id: string) => social.toggleLike(id)
  const toggleSave = (id: string) => social.toggleSavedPost(id)
  const addComment = (id: string, text: string) => social.addComment(id, text)
  const visibleSavedPosts = social.savedPosts.filter((post) => social.canViewProfilePosts(post.user.id))

  return <div className="app-shell saved-shell">
    <Sidebar onCreate={() => setCreateOpen(true)} user={profile} onLogout={logout} />
    <main className="saved-page">
      <header className="saved-heading"><span><Bookmark size={22} /><h1>Saved</h1></span><p>Posts only you can see.</p></header>
      {social.savedPostsError && <p className="feed-error" role="alert">{social.savedPostsError}</p>}
      {social.savedPostsLoading && visibleSavedPosts.length === 0 ? <div className="saved-empty" role="status"><p>Loading saved posts…</p></div> : visibleSavedPosts.length ? <div className="saved-posts-list">{visibleSavedPosts.map((post) => {
        return <PostCard key={post.id} post={post} currentUserId={user!.id} isLiked={social.isPostLiked(post.id)} isSaved={social.isPostSaved(post.id)} isOwner={social.canManagePost(post.id)} onLike={toggleLike} onSave={toggleSave} onComment={addComment} onDeleteComment={social.deleteComment} onEdit={social.editPost} onDelete={social.deletePost} />
      })}{social.hasMoreSavedPosts && <button className="load-more-posts" disabled={social.savedPostsLoading} onClick={() => { void social.loadMoreSavedPosts() }}>{social.savedPostsLoading ? 'Loading…' : 'Load more saved posts'}</button>}</div> : <div className="saved-empty"><span><Bookmark size={28} /></span><h2>Save posts you like</h2><p>Posts you save will appear here.</p><Link to="/explore">Explore posts</Link></div>}
    </main>
    <nav className="mobile-nav" aria-label="Mobile navigation"><Link to="/"><House size={23} /></Link><Link to="/explore" aria-label="Explore"><Compass size={23} /></Link><Link to="/explore" aria-label="Search"><Search size={23} /></Link><button aria-label="Create" onClick={() => setCreateOpen(true)}><Plus size={24} /></button><Link to="/messages" aria-label={`Messages${social.unreadMessageCount ? `, ${social.unreadMessageCount} unread` : ''}`} className="mobile-message-link"><MessageCircle size={23} />{social.unreadMessageCount > 0 && <span className="notification-badge">{social.unreadMessageCount > 99 ? '99+' : social.unreadMessageCount}</span>}</Link><Link to="/saved" aria-label="Saved posts" className="mobile-active"><Bookmark size={23} /></Link><Link to="/notifications" aria-label={`Notifications${social.unreadNotificationCount ? `, ${social.unreadNotificationCount} unread` : ''}`} className="mobile-notification-link"><Bell size={23} />{social.unreadNotificationCount > 0 && <span className="notification-badge">{social.unreadNotificationCount}</span>}</Link><Link to="/settings" aria-label="Settings"><Settings size={23} /></Link><Link aria-label="Profile" className="mobile-profile" to={`/profile/${encodeURIComponent(profile.username)}`}><img className="mobile-avatar" src={profile.avatar} alt="" /></Link><button className="mobile-logout" aria-label="Log out" onClick={logout}><LogOut size={20} /></button></nav>
    {createOpen && <CreatePostModal user={profile} onClose={() => setCreateOpen(false)} onCreate={social.addPost} />}
  </div>
}
