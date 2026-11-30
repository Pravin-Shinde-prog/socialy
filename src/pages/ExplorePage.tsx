import { useEffect, useState } from 'react'
import { Compass, Heart, MessageCircle, Plus, Search, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import MobileNav from '../components/MobileNav'
import Avatar from '../components/Avatar'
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
  const suggestedUsers = social.profiles
    .filter((person) => /^[a-f\d]{24}$/i.test(person.id) && person.id !== profile.id && !social.isBlocked(person.id))
    .slice(0, 8)
  const selectedPost = posts.find((post) => post.id === selectedPostId) ?? social.posts.find((post) => post.id === selectedPostId && social.canViewProfilePosts(post.user.id))
  const openPost = (id: string) => { setSelectedPostId(id); setSearchParams({ post: id }) }
  const closePost = () => { setSelectedPostId(null); setSearchParams({}) }

  return <div className="app-shell explore-shell">
    <Sidebar onCreate={() => setCreateOpen(true)} user={profile} onLogout={logout} />
    <header className="mobile-header"><Link className="brand" to="/"><span className="brand-mark"><Compass size={21} /></span><span className="brand-word">Explore</span></Link><button className="icon-button" aria-label="Create post" onClick={() => setCreateOpen(true)}><Plus size={24} /></button></header>
    <main className="explore-column">
      <header className="explore-heading"><div><h1>Explore</h1><p>Search people and discover posts across Socialy.</p></div></header>
      <label className="explore-search"><Search size={18} /><input value={query} onChange={(event) => { setQuery(event.target.value); setUserSearchError('') }} placeholder="Search people by name or username, or filter posts…" aria-label="Search users and posts" />{query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(''); setUserSearchError('') }}><X size={17} /></button>}</label>
      {social.exploreError && <p className="explore-empty" role="alert">{social.exploreError}</p>}
      {normalizedQuery ? <div className="explore-results">
        {userSearchError && <p className="explore-empty" role="status">{userSearchError}</p>}
        {matchingUsers.length > 0 && <section className="explore-user-results"><h2>People</h2><div className="explore-user-list">{matchingUsers.map((person) => <Link className="explore-user-row" to={`/profile/${encodeURIComponent(person.username)}`} key={person.id}><Avatar src={person.avatar} alt="" size="medium" /><span><strong>{person.username}</strong><small>{person.name}</small></span></Link>)}</div></section>}
        {matchingPosts.length > 0 && <section className="explore-post-results"><h2>Posts</h2><div className="explore-grid">{matchingPosts.map((post) => <button className="explore-tile" key={post.id} onClick={() => openPost(post.id)} aria-label={`Open post by ${post.user.username}`}><img src={post.image} alt={post.caption || `Post by ${post.user.username}`} /><span className="explore-tile-overlay"><b><Heart size={15} fill="currentColor" /> {post.likes}</b><b><MessageCircle size={15} fill="currentColor" /> {post.commentCount ?? post.comments.length}</b></span></button>)}</div></section>}
        {matchingUsers.length === 0 && matchingPosts.length === 0 && <div className="explore-empty-card"><Search size={26} /><h2>No results found</h2><p>No people or posts matched “{query.trim()}”.</p></div>}
      </div> : <>
        {suggestedUsers.length > 0 && <section className="explore-suggestions" aria-label="Suggested people">
          <div className="explore-section-header"><h2>Suggested for you</h2><span>People on Socialy</span></div>
          <div className="explore-suggestion-grid">{suggestedUsers.map((person) => {
            const following = social.isFollowing(person.id)
            const requested = social.hasPendingFollowRequest(person.id)
            const pending = social.isFollowActionPending(person.id)
            return <div className="explore-suggestion-card" key={person.id}>
              <Link className="explore-suggestion-link" to={`/profile/${encodeURIComponent(person.username)}`}>
                <Avatar src={person.avatar} alt="" size="large" />
                <strong>{person.username}</strong>
                <small>{person.name}</small>
              </Link>
              <button type="button" disabled={pending} className={`explore-follow-btn ${following ? 'is-following' : requested ? 'is-requested' : ''}`} onClick={() => { void social.toggleFollow(person.id) }}>{pending ? 'Wait…' : following ? 'Following' : requested ? 'Requested' : 'Follow'}</button>
            </div>
          })}</div>
        </section>}
        <section className="explore-discovery">
          <div className="explore-section-header"><h2>Discover posts</h2><span>Recent moments from the community</span></div>
          {social.exploreLoading && posts.length === 0 ? <p className="explore-empty" role="status">Loading posts…</p> : posts.length ? <div className="explore-grid">{posts.map((post) => <button className="explore-tile" key={post.id} onClick={() => openPost(post.id)} aria-label={`Open post by ${post.user.username}`}><img src={post.image} alt={post.caption || `Post by ${post.user.username}`} /><span className="explore-tile-overlay"><b><Heart size={15} fill="currentColor" /> {post.likes}</b><b><MessageCircle size={15} fill="currentColor" /> {post.commentCount ?? post.comments.length}</b></span></button>)}</div> : <div className="explore-empty-card"><Compass size={26} /><h2>Nothing to explore yet</h2><p>Posts shared by public accounts and people you follow will appear here.</p></div>}
          {social.hasMoreExplorePosts && <button className="load-more-posts" disabled={social.exploreLoading} onClick={() => { void social.loadMoreExplorePosts() }}>{social.exploreLoading ? 'Loading…' : 'Load more posts'}</button>}
        </section>
      </>}
    </main>
    <MobileNav profile={profile} onCreate={() => setCreateOpen(true)} onLogout={logout} />
    {selectedPost && <div className="explore-post-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closePost() }}><section className="explore-post-dialog" role="dialog" aria-modal="true" aria-label="Post details"><button className="explore-dialog-close" aria-label="Close post" onClick={closePost}><X size={22} /></button><div className="explore-dialog-card"><PostCard post={selectedPost} currentUserId={user!.id} isLiked={social.isPostLiked(selectedPost.id)} isSaved={social.isPostSaved(selectedPost.id)} isOwner={social.canManagePost(selectedPost.id)} onLike={social.toggleLike} onSave={social.toggleSavedPost} onComment={social.addComment} onDeleteComment={social.deleteComment} onEdit={social.editPost} onDelete={social.deletePost} /></div></section></div>}
    {selectedPostId && !selectedPost && <div className="explore-post-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closePost() }}><section className="deleted-post-notice" role="status"><p>This post is no longer available.</p><button onClick={closePost}>Close</button></section></div>}
    {createOpen && <CreatePostModal user={profile} onClose={() => setCreateOpen(false)} onCreate={social.addPost} />}
  </div>
}
