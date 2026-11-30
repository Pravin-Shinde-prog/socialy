import { useEffect, useState } from 'react'
import { Bell, Bookmark, Compass, House, LogOut, MessageCircle, Plus, Search, Settings, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import CreatePostModal from '../components/CreatePostModal'
import PostCard from '../components/PostCard'
import { useAuth } from '../context/AuthContext'
import { useSocial } from '../context/SocialContext'
import { accountToPerson } from '../profileUtils'

export default function ExplorePage() {
  const { user, logout, searchUsers } = useAuth()
  const social = useSocial()
  const profile = accountToPerson(user!)
  const [query, setQuery] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()
  const [selectedPostId, setSelectedPostId] = useState<string | null>(() => searchParams.get('post'))
  const [createOpen, setCreateOpen] = useState(false)
  const [userSearchError, setUserSearchError] = useState('')
  const loadExplorePosts = social.loadExplorePosts
  useEffect(() => {
    void loadExplorePosts()
  }, [loadExplorePosts])
  const posts = social.explorePosts.filter((post) => social.canViewProfilePosts(post.user.id))
  const normalizedQuery = query.trim().toLocaleLowerCase()
  useEffect(() => {
    if (!normalizedQuery) return
    let active = true
    const timer = window.setTimeout(() => {
      void searchUsers(normalizedQuery).then((error) => {
        if (active) setUserSearchError(error ?? '')
      })
    }, 250)
    return () => { active = false; window.clearTimeout(timer) }
  }, [normalizedQuery, searchUsers])
  const matchingUsers = normalizedQuery ? social.profiles.filter((person) => /^[a-f\d]{24}$/i.test(person.id) && !social.isBlocked(person.id) && `${person.name} ${person.username}`.toLocaleLowerCase().includes(normalizedQuery)) : []
  const matchingPosts = normalizedQuery ? posts.filter((post) => post.caption.toLocaleLowerCase().includes(normalizedQuery)) : []
  const selectedPost = posts.find((post) => post.id === selectedPostId) ?? social.posts.find((post) => post.id === selectedPostId && social.canViewProfilePosts(post.user.id))
  const openPost = (id: string) => { setSelectedPostId(id); setSearchParams({ post: id }) }
  const closePost = () => { setSelectedPostId(null); setSearchParams({}) }
  const toggleLike = (id: string) => social.toggleLike(id)
  const toggleSave = (id: string) => social.toggleSavedPost(id)
  const addComment = (id: string, text: string) => social.addComment(id, text)

  return <div className="app-shell explore-shell">
    <Sidebar onCreate={() => setCreateOpen(true)} user={profile} onLogout={logout} />
    <header className="mobile-header"><Link className="brand" to="/"><span className="brand-mark"><Compass size={21} /></span><span className="brand-word">Explore</span></Link><button className="icon-button" aria-label="Create post" onClick={() => setCreateOpen(true)}><Plus size={24} /></button></header>
    <main className="explore-column">
      <header className="explore-heading"><h1>Explore</h1><p>Discover posts and people on Socialy.</p></header>
      <label className="explore-search"><Search size={19} /><input value={query} onChange={(event) => { setQuery(event.target.value); setUserSearchError('') }} placeholder="Search people or captions" aria-label="Search users and posts" />{query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(''); setUserSearchError('') }}><X size={18} /></button>}</label>
      {social.exploreError && <p className="explore-empty" role="alert">{social.exploreError}</p>}
      {normalizedQuery ? <div className="explore-results">
        {userSearchError && <p className="explore-empty" role="status">{userSearchError}</p>}
        {matchingUsers.length > 0 && <section className="explore-user-results"><h2>People</h2>{matchingUsers.map((person) => <Link className="explore-user-row" to={`/profile/${encodeURIComponent(person.username)}`} key={person.id}><img src={person.avatar} alt="" /><span><strong>{person.username}</strong><small>{person.name}</small></span></Link>)}</section>}
        {matchingPosts.length > 0 && <section className="explore-post-results"><h2>Posts</h2><div className="explore-grid">{matchingPosts.map((post) => <button className="explore-tile" key={post.id} onClick={() => openPost(post.id)} aria-label={`Open post by ${post.user.username}`}><img src={post.image} alt={post.caption || `Post by ${post.user.username}`} /><span>{post.caption}</span></button>)}</div></section>}
        {matchingUsers.length === 0 && matchingPosts.length === 0 && <p className="explore-empty">No people or posts found for “{query.trim()}”.</p>}
      </div> : <>{social.exploreLoading && posts.length === 0 ? <p className="explore-empty" role="status">Loading posts…</p> : posts.length ? <div className="explore-grid">{posts.map((post) => <button className="explore-tile" key={post.id} onClick={() => openPost(post.id)} aria-label={`Open post by ${post.user.username}`}><img src={post.image} alt={post.caption || `Post by ${post.user.username}`} /><span>{post.caption}</span></button>)}</div> : <p className="explore-empty">No Explore posts to show yet.</p>}{social.hasMoreExplorePosts && <button className="load-more-posts" disabled={social.exploreLoading} onClick={() => { void social.loadMoreExplorePosts() }}>{social.exploreLoading ? 'Loading…' : 'Load more posts'}</button>}</>}
    </main>
    <nav className="mobile-nav" aria-label="Mobile navigation"><Link to="/" aria-label="Home"><House size={23} /></Link><Link to="/explore" aria-label="Explore" className="mobile-active"><Compass size={23} /></Link><button aria-label="Create" onClick={() => setCreateOpen(true)}><Plus size={24} /></button><Link to="/messages" aria-label={`Messages${social.unreadMessageCount ? `, ${social.unreadMessageCount} unread` : ''}`} className="mobile-message-link"><MessageCircle size={23} />{social.unreadMessageCount > 0 && <span className="notification-badge">{social.unreadMessageCount > 99 ? '99+' : social.unreadMessageCount}</span>}</Link><Link to="/saved" aria-label="Saved posts"><Bookmark size={23} /></Link><Link to="/notifications" aria-label={`Notifications${social.unreadNotificationCount ? `, ${social.unreadNotificationCount} unread` : ''}`} className="mobile-notification-link"><Bell size={23} />{social.unreadNotificationCount > 0 && <span className="notification-badge">{social.unreadNotificationCount}</span>}</Link><Link to="/settings" aria-label="Settings"><Settings size={23} /></Link><Link aria-label="Profile" className="mobile-profile" to={`/profile/${encodeURIComponent(profile.username)}`}><img className="mobile-avatar" src={profile.avatar} alt="" /></Link><button className="mobile-logout" aria-label="Log out" onClick={logout}><LogOut size={20} /></button></nav>
    {selectedPost && <div className="explore-post-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closePost() }}><section className="explore-post-dialog" role="dialog" aria-modal="true" aria-label="Post details"><button className="explore-dialog-close" aria-label="Close post" onClick={closePost}><X size={22} /></button><div className="explore-dialog-card"><PostCard post={selectedPost} currentUserId={user!.id} isLiked={social.isPostLiked(selectedPost.id)} isSaved={social.isPostSaved(selectedPost.id)} isOwner={social.canManagePost(selectedPost.id)} onLike={toggleLike} onSave={toggleSave} onComment={addComment} onDeleteComment={social.deleteComment} onEdit={social.editPost} onDelete={social.deletePost} /></div></section></div>}
    {selectedPostId && !selectedPost && <div className="explore-post-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closePost() }}><section className="deleted-post-notice" role="status"><p>This post is no longer available.</p><button onClick={closePost}>Close</button></section></div>}
    {createOpen && <CreatePostModal user={profile} onClose={() => setCreateOpen(false)} onCreate={social.addPost} />}
  </div>
}
