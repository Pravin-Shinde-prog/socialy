import { Link } from 'react-router-dom'
import { suggestions } from '../data'
import { useSocial } from '../context/SocialContext'
import type { Person } from '../types'
import Avatar from './Avatar'

interface RightSidebarProps { user: Person; onLogout: () => void }

export default function RightSidebar({ user, onLogout }: RightSidebarProps) {
  const social = useSocial()
  return <aside className="right-sidebar">
    <div className="current-user"><Link to={`/profile/${encodeURIComponent(user.username)}`} aria-label="Open your profile"><Avatar src={user.avatar} alt={`${user.name}'s profile`} size="large" /></Link><div className="person-copy"><Link className="suggestion-user-link" to={`/profile/${encodeURIComponent(user.username)}`}><strong>{user.username}</strong></Link><span>{user.name}</span></div><button className="text-link" onClick={onLogout}>Log out</button></div>
    <div className="suggestion-heading"><strong>Suggested for you</strong><Link to="/explore">See All</Link></div>
    <div className="suggestion-list">{suggestions.filter((person: Person) => person.id !== user.id && !social.isBlocked(person.id)).map((person: Person) => { const following = social.isFollowing(person.id); const requested = social.hasPendingFollowRequest(person.id); return <div className="suggestion" key={person.id}><Link to={`/profile/${encodeURIComponent(person.username)}`} aria-label={`View ${person.username}'s profile`}><Avatar src={person.avatar} alt="" size="medium" /></Link><div className="person-copy"><Link className="suggestion-user-link" to={`/profile/${encodeURIComponent(person.username)}`}><strong>{person.username}</strong></Link><span>{following ? 'Following' : requested ? 'Requested' : 'Suggested for you'}</span></div><button className={`text-link ${following || requested ? 'following-link' : ''}`} onClick={() => social.toggleFollow(person.id)}>{following ? 'Following' : requested ? 'Requested' : 'Follow'}</button></div> })}</div>
    <footer className="site-footer"><p>About · Help · Press · API · Jobs · Privacy · Terms · Locations · Language · Socialy Lite · Meta AI</p><span>© 2025 SOCIALY FROM META</span></footer>
  </aside>
}
