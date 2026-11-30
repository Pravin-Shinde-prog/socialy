import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Bookmark, Flag, Grid3X3, Heart, MessageCircle, MoreHorizontal, Settings, ShieldBan, X } from 'lucide-react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import Avatar from '../components/Avatar'
import Sidebar from '../components/Sidebar'
import MobileHeader from '../components/MobileHeader'
import MobileNav from '../components/MobileNav'
import CreatePostModal from '../components/CreatePostModal'
import PostCard from '../components/PostCard'
import EditProfileModal from '../components/EditProfileModal'
import ProfileConnectionsModal from '../components/ProfileConnectionsModal'
import { useAuth } from '../context/AuthContext'
import { useSocial } from '../context/SocialContext'
import { accountToPerson } from '../profileUtils'
type ConnectionMode = 'followers' | 'following'

export default function ProfilePage() {
  const { username = '' } = useParams()
  const navigate = useNavigate()
  const { user, logout, updateProfile, searchUsers } = useAuth()
  const social = useSocial()
  const currentUser = accountToPerson(user!)
  const [editing, setEditing] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null)
  const [connections, setConnections] = useState<ConnectionMode | null>(null)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [profileNotice, setProfileNotice] = useState('')
  const [profilePostsError, setProfilePostsError] = useState('')
  const [lookedUpUsername, setLookedUpUsername] = useState('')
  const requestedUsername = decodeURIComponent(username).toLowerCase()
  const profile = (user?.username.toLowerCase() === requestedUsername ? social.profiles.find((item) => item.id === user.id) : undefined)
    ?? social.profiles.find((item) => item.username.toLowerCase() === requestedUsername)
  const foundProfileId = profile?.id
  useEffect(() => {
    if (foundProfileId || !username) return
    let active = true
    const query = decodeURIComponent(username)
    void searchUsers(query).then((error) => {
      if (!active) return
      if (error) setProfileNotice(error)
      setLookedUpUsername(query.toLowerCase())
    })
    return () => { active = false }
  }, [foundProfileId, searchUsers, username])
  const ownProfile = profile?.id === user?.id
  const blocked = profile ? social.isBlocked(profile.id) : false
  const requested = profile ? social.hasPendingFollowRequest(profile.id) : false
  const canSeePosts = profile ? social.canViewProfilePosts(profile.id) : false
  const profilePosts = useMemo(() => social.posts.filter((post) => post.user.id === profile?.id), [social.posts, profile?.id])
  const loadUserProfile = social.loadUserProfile
  const loadUserPosts = social.loadUserPosts
  const loadUserConnections = social.loadUserConnections
  useEffect(() => {
    if (!foundProfileId) return
    void loadUserProfile(foundProfileId)
  }, [foundProfileId, loadUserProfile])
  useEffect(() => {
    if (!foundProfileId || !canSeePosts) return
    void loadUserPosts(foundProfileId).then((error) => setProfilePostsError(error ?? ''))
  }, [canSeePosts, foundProfileId, loadUserPosts])
  useEffect(() => {
    if (!foundProfileId || !connections) return
    void loadUserConnections(foundProfileId, connections)
  }, [connections, foundProfileId, loadUserConnections])
  if (!profile) return lookedUpUsername === requestedUsername ? <Navigate to="/" replace /> : <main className="profile-page" role="status">Loading profile…</main>

  const handleBlock = async () => {
    const error = await social.blockUser(profile.id)
    setProfileMenuOpen(false)
    setProfileNotice(error ?? `@${profile.username} blocked`)
  }
  const handleUnblock = async () => {
    const error = await social.unblockUser(profile.id)
    setProfileMenuOpen(false)
    setProfileNotice(error ?? `@${profile.username} unblocked`)
  }

  const handleReport = async () => {
    const error = await social.reportUser(profile.id)
    setProfileMenuOpen(false)
    setProfileNotice(error ?? 'Report submitted.')
  }

  const profileMenu = !ownProfile && <div className="profile-more-wrap"><button className="profile-more" aria-label="More profile options" aria-expanded={profileMenuOpen} onClick={() => setProfileMenuOpen((open) => !open)}><MoreHorizontal size={23} /></button>{profileMenuOpen && <div className="profile-options-menu">{blocked ? <button onClick={() => { void handleUnblock() }}><ShieldBan size={15} /> Unblock user</button> : <><button onClick={() => { void handleReport() }}><Flag size={15} /> Report user</button><button className="profile-block-option" onClick={() => { if (window.confirm(`Block @${profile.username}? Their posts and comments will be hidden from your account.`)) void handleBlock() }}><ShieldBan size={15} /> Block user</button></>}</div>}</div>

  const followers = social.followersOf(profile.id)
  const following = social.followingFor(profile.id)
  const relationship = social.isFollowing(profile.id)
  const selectedPost = selectedPostId ? profilePosts.find((post) => post.id === selectedPostId) : undefined

  return <div className="app-shell profile-shell">
    <Sidebar onCreate={() => setCreateOpen(true)} user={currentUser} onLogout={logout} />
    <MobileHeader />
    <main className="profile-page">
      <header className="profile-page-header"><Link to="/" className="profile-back" aria-label="Back to feed"><ArrowLeft size={21} /></Link><strong>{profile.username}</strong>{ownProfile ? <div className="profile-header-shortcuts"><Link to="/saved" className="profile-icon-link" aria-label="Saved posts" title="Saved posts"><Bookmark size={18} /></Link><Link to="/settings" className="profile-icon-link" aria-label="Settings" title="Settings"><Settings size={18} /></Link></div> : <span />}</header>
      {profileNotice && <p className="profile-action-notice" role="status">{profileNotice}</p>}
      <section className="profile-summary">
        <div className="profile-cover" aria-hidden="true" />
        <div className="profile-summary-body">
          <div className="profile-avatar-column"><Avatar src={profile.avatar} alt={`${profile.name}'s profile`} size="large" /></div>
          <div className="profile-details">
            <div className="profile-title-row"><h1>{profile.username}</h1>{ownProfile ? <><button className="profile-edit-button" onClick={() => setEditing(true)}>Edit profile</button><Link to="/saved" className="profile-icon-link profile-desktop-shortcut" aria-label="Saved posts" title="Saved posts"><Bookmark size={17} /></Link><Link to="/settings" className="profile-icon-link profile-desktop-shortcut" aria-label="Settings" title="Settings"><Settings size={17} /></Link></> : <><button className={`profile-follow-button ${relationship ? 'is-following' : requested ? 'is-requested' : ''}`} disabled={blocked || social.isFollowActionPending(profile.id)} aria-label={requested ? 'Cancel follow request' : undefined} onClick={() => { void social.toggleFollow(profile.id).then((error) => setProfileNotice(error ?? '')) }}>{social.isFollowActionPending(profile.id) ? 'Please wait…' : blocked ? 'Blocked' : relationship ? 'Following' : requested ? 'Requested' : 'Follow'}</button>{profileMenu}</>}</div>
            <div className="profile-stats"><span className="profile-stat-item"><strong>{canSeePosts ? social.userPostCounts[profile.id] ?? profilePosts.length : '—'}</strong> posts</span><button onClick={() => setConnections('followers')}><strong>{social.followerCount(profile.id)}</strong> followers</button><button onClick={() => setConnections('following')}><strong>{social.followingCount(profile.id)}</strong> following</button></div>
            <div className="profile-bio"><strong>{profile.name}</strong>{!ownProfile && social.isActivityVisible(profile.id) && <span className="profile-activity-indicator">Active recently</span>}{profile.bio && <p>{profile.bio}</p>}</div>
          </div>
        </div>
      </section>
      <section className="profile-post-section"><div className="profile-post-tab"><Grid3X3 size={15} /><span>POSTS</span></div>{profilePostsError && <p className="profile-action-notice" role="alert">{profilePostsError}</p>}{blocked ? <div className="profile-empty"><span className="profile-empty-icon"><ShieldBan size={26} /></span><h2>You blocked this account</h2><p>Their posts and comments are hidden from your account.</p><button className="profile-follow-button" onClick={() => { void handleUnblock() }}>Unblock</button></div> : !canSeePosts ? <div className="profile-empty"><span className="profile-empty-icon"><Grid3X3 size={26} /></span><h2>This account is private</h2><p>Follow this account to see their posts.</p></div> : profilePosts.length ? <><div className="profile-post-grid">{profilePosts.map((post) => <button type="button" className="profile-grid-post" key={post.id} onClick={() => setSelectedPostId(post.id)} aria-label={`Open post by ${profile.username}`}><img src={post.image} alt={post.caption || `Post by ${profile.username}`} /><span className="profile-grid-post-overlay"><b><Heart size={15} fill="currentColor" /> {post.likes}</b><b><MessageCircle size={15} fill="currentColor" /> {post.commentCount ?? post.comments.length}</b></span></button>)}</div>{social.hasMoreUserPosts(profile.id) && <button className="load-more-posts" disabled={social.isUserPostsLoading(profile.id)} onClick={() => { void social.loadMoreUserPosts(profile.id) }}>{social.isUserPostsLoading(profile.id) ? 'Loading…' : 'Load more posts'}</button>}</> : <div className="profile-empty"><span className="profile-empty-icon"><Grid3X3 size={26} /></span><h2>{profilePostsError ? 'Posts are unavailable' : 'No posts yet'}</h2>{ownProfile && <p>When you share a photo, it will appear on your profile.</p>}</div>}</section>
      {editing && <EditProfileModal profile={profile} onClose={() => setEditing(false)} onSave={async (details) => { const error = await updateProfile(details); if (!error) { const updatedProfile = { ...profile, name: details.fullName, username: details.username, bio: details.bio, avatar: details.avatar, isPrivate: details.isPrivate }; social.updatePreferences({ privateAccount: details.isPrivate }); social.updatePosts((posts) => posts.map((post) => post.user.id === profile.id ? { ...post, user: updatedProfile } : post)); setProfileNotice('Profile updated successfully.'); if (profile.username !== details.username) navigate(`/profile/${encodeURIComponent(details.username)}`, { replace: true }); } return error }} />}
      {connections && <ProfileConnectionsModal title={connections} profiles={connections === 'followers' ? followers : following} onClose={() => setConnections(null)} />}
      {selectedPost && <div className="explore-post-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedPostId(null) }}><section className="explore-post-dialog" role="dialog" aria-modal="true" aria-label="Post details"><button className="explore-dialog-close" aria-label="Close post" onClick={() => setSelectedPostId(null)}><X size={20} /></button><div className="explore-dialog-card"><PostCard post={selectedPost} currentUserId={user!.id} isLiked={social.isPostLiked(selectedPost.id)} isSaved={social.isPostSaved(selectedPost.id)} isOwner={social.canManagePost(selectedPost.id)} onLike={social.toggleLike} onSave={social.toggleSavedPost} onComment={social.addComment} onDeleteComment={social.deleteComment} onEdit={social.editPost} onDelete={social.deletePost} /></div></section></div>}
    </main>
    <MobileNav profile={currentUser} onCreate={() => setCreateOpen(true)} />
    {createOpen && <CreatePostModal user={currentUser} onClose={() => setCreateOpen(false)} onCreate={social.addPost} />}
  </div>
}
