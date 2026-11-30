import { useEffect, useState } from 'react'
import { Bookmark } from 'lucide-react'
import { Link } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import MobileHeader from '../components/MobileHeader'
import MobileNav from '../components/MobileNav'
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
  const visibleSavedPosts = social.savedPosts.filter((post) => social.canViewProfilePosts(post.user.id))

  return <div className="app-shell saved-shell">
    <Sidebar onCreate={() => setCreateOpen(true)} user={profile} onLogout={logout} />
    <MobileHeader />
    <main className="saved-page">
      <header className="saved-heading"><span><Bookmark size={22} /><h1>Saved</h1></span><p>Posts only you can see.</p></header>
      {social.savedPostsError && <p className="feed-error" role="alert">{social.savedPostsError}</p>}
      {social.savedPostsLoading && visibleSavedPosts.length === 0 ? <div className="saved-empty" role="status"><p>Loading saved posts…</p></div> : visibleSavedPosts.length ? <div className="saved-posts-list">{visibleSavedPosts.map((post) => {
        return <PostCard key={post.id} post={post} currentUserId={user!.id} isLiked={social.isPostLiked(post.id)} isSaved={social.isPostSaved(post.id)} isOwner={social.canManagePost(post.id)} onLike={social.toggleLike} onSave={social.toggleSavedPost} onComment={social.addComment} onDeleteComment={social.deleteComment} onEdit={social.editPost} onDelete={social.deletePost} />
      })}{social.hasMoreSavedPosts && <button className="load-more-posts" disabled={social.savedPostsLoading} onClick={() => { void social.loadMoreSavedPosts() }}>{social.savedPostsLoading ? 'Loading…' : 'Load more saved posts'}</button>}</div> : <div className="saved-empty"><span><Bookmark size={28} /></span><h2>Save posts you like</h2><p>Posts you save will appear here.</p><Link to="/explore">Explore posts</Link></div>}
    </main>
    <MobileNav profile={profile} onCreate={() => setCreateOpen(true)} />
    {createOpen && <CreatePostModal user={profile} onClose={() => setCreateOpen(false)} onCreate={social.addPost} />}
  </div>
}
