import { useMemo, useState } from 'react'
import { ArrowLeft, Flag, Grid3X3, MoreHorizontal, ShieldBan } from 'lucide-react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import Avatar from '../components/Avatar'
import EditProfileModal from '../components/EditProfileModal'
import ProfileConnectionsModal from '../components/ProfileConnectionsModal'
import { useAuth } from '../context/AuthContext'
import { useSocial } from '../context/SocialContext'
type ConnectionMode = 'followers' | 'following'

export default function ProfilePage() {
  const { username = '' } = useParams()
  const navigate = useNavigate()
  const { user, updateProfile } = useAuth()
  const social = useSocial()
  const [editing, setEditing] = useState(false)
  const [connections, setConnections] = useState<ConnectionMode | null>(null)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [profileNotice, setProfileNotice] = useState('')
  const profile = social.profiles.find((item) => item.username.toLowerCase() === decodeURIComponent(username).toLowerCase())
  const ownProfile = profile?.id === user?.id
  const blocked = profile ? social.isBlocked(profile.id) : false
  const requested = profile ? social.hasPendingFollowRequest(profile.id) : false
  const canSeePosts = profile ? social.canViewProfilePosts(profile.id) : false
  const profilePosts = useMemo(() => social.posts.filter((post) => post.user.id === profile?.id), [social.posts, profile?.id])
  if (!profile) return <Navigate to="/" replace />

  const profileMenu = !ownProfile && <div className="profile-more-wrap"><button className="profile-more" aria-label="More profile options" aria-expanded={profileMenuOpen} onClick={() => setProfileMenuOpen((open) => !open)}><MoreHorizontal size={23} /></button>{profileMenuOpen && <div className="profile-options-menu">{blocked ? <button onClick={() => { social.unblockUser(profile.id); setProfileMenuOpen(false); setProfileNotice(`@${profile.username} unblocked`) }}><ShieldBan size={15} /> Unblock user</button> : <><button onClick={() => { const added = social.reportUser(profile.id); setProfileNotice(added ? 'Report saved in this browser.' : 'You have already reported this user.'); setProfileMenuOpen(false) }}><Flag size={15} /> Report user</button><button className="profile-block-option" onClick={() => { if (window.confirm(`Block @${profile.username}? Their posts and comments will be hidden from your account.`)) { social.blockUser(profile.id); setProfileNotice(`@${profile.username} blocked`); setProfileMenuOpen(false) } }}><ShieldBan size={15} /> Block user</button></>}</div>}</div>

  const followers = social.followersOf(profile.id)
  const following = social.followingFor(profile.id)
  const relationship = social.isFollowing(profile.id)

  return <main className="profile-page">
    <header className="profile-page-header"><Link to="/" className="profile-back" aria-label="Back to feed"><ArrowLeft size={21} /></Link><strong>{profile.username}</strong><span /></header>
    {profileNotice && <p className="profile-action-notice" role="status">{profileNotice}</p>}
    <section className="profile-summary">
      <div className="profile-avatar-column"><Avatar src={profile.avatar} alt={`${profile.name}'s profile`} size="large" /></div>
      <div className="profile-details">
        <div className="profile-title-row"><h1>{profile.username}</h1>{ownProfile ? <button className="profile-edit-button" onClick={() => setEditing(true)}>Edit profile</button> : <><button className={`profile-follow-button ${relationship ? 'is-following' : requested ? 'is-requested' : ''}`} disabled={blocked} aria-label={requested ? 'Cancel follow request' : undefined} onClick={() => social.toggleFollow(profile.id)}>{blocked ? 'Blocked' : relationship ? 'Following' : requested ? 'Requested' : 'Follow'}</button>{profileMenu}</>}</div>
        <div className="profile-stats"><span><strong>{canSeePosts ? profilePosts.length : '—'}</strong> posts</span><button onClick={() => setConnections('followers')}><strong>{followers.length}</strong> followers</button><button onClick={() => setConnections('following')}><strong>{following.length}</strong> following</button></div>
        <div className="profile-bio"><strong>{profile.name}</strong>{!ownProfile && social.isActivityVisible(profile.id) && <span className="profile-activity-indicator">Active recently</span>}{profile.bio && <p>{profile.bio}</p>}</div>
      </div>
    </section>
    <section className="profile-post-section"><div className="profile-post-tab"><Grid3X3 size={15} /><span>POSTS</span></div>{blocked ? <div className="profile-empty"><span className="profile-empty-icon"><ShieldBan size={28} /></span><h2>You blocked this account</h2><p>Their posts and comments are hidden from your account.</p><button className="profile-follow-button" onClick={() => { social.unblockUser(profile.id); setProfileNotice(`@${profile.username} unblocked`) }}>Unblock</button></div> : !canSeePosts ? <div className="profile-empty"><span className="profile-empty-icon"><Grid3X3 size={28} /></span><h2>This account is private</h2><p>Follow this account to see their posts.</p></div> : profilePosts.length ? <div className="profile-post-grid">{profilePosts.map((post) => <article className="profile-grid-post" key={post.id}><img src={post.image} alt={post.caption || `Post by ${profile.username}`} /><span>{post.caption}</span></article>)}</div> : <div className="profile-empty"><span className="profile-empty-icon"><Grid3X3 size={28} /></span><h2>No posts yet</h2>{ownProfile && <p>When you share a photo, it will appear on your profile.</p>}</div>}</section>
    {editing && <EditProfileModal profile={profile} onClose={() => setEditing(false)} onSave={(details) => { const error = updateProfile(details); if (!error) { const updatedProfile = { ...profile, name: details.fullName, username: details.username, bio: details.bio, avatar: details.avatar }; social.updatePosts((posts) => posts.map((post) => post.user.id === profile.id ? { ...post, user: updatedProfile } : post)); if (profile.username !== details.username) navigate(`/profile/${encodeURIComponent(details.username)}`, { replace: true }); } return error }} />}
    {connections && <ProfileConnectionsModal title={connections} profiles={connections === 'followers' ? followers : following} onClose={() => setConnections(null)} />}
  </main>
}
