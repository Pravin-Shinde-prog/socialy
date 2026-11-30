import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useSocial } from '../context/SocialContext'
import type { Person } from '../types'
import Avatar from './Avatar'

interface RightSidebarProps { user: Person; onLogout: () => void }

export default function RightSidebar({ user, onLogout }: RightSidebarProps) {
  const social = useSocial()
  const [followMessage, setFollowMessage] = useState('')
  const suggestions = social.profiles.filter((person) => /^[a-f\d]{24}$/i.test(person.id) && person.id !== user.id && !social.isBlocked(person.id)).slice(0, 5)
  return <aside className="right-sidebar">
    <div className="current-user"><Link to={`/profile/${encodeURIComponent(user.username)}`} aria-label="Open your profile"><Avatar src={user.avatar} alt={`${user.name}'s profile`} size="large" /></Link><div className="person-copy"><Link className="suggestion-user-link" to={`/profile/${encodeURIComponent(user.username)}`}><strong>{user.username}</strong></Link><span>{user.name}</span></div><button className="text-link" onClick={onLogout}>Log out</button></div>
    <div className="suggestion-heading"><strong>Suggested for you</strong><Link to="/explore">See All</Link></div>
    <div className="suggestion-list">{suggestions.map((person: Person) => { const following = social.isFollowing(person.id); const pending = social.isFollowActionPending(person.id); return <div className="suggestion" key={person.id}><Link to={`/profile/${encodeURIComponent(person.username)}`} aria-label={`View ${person.username}'s profile`}><Avatar src={person.avatar} alt="" size="medium" /></Link><div className="person-copy"><Link className="suggestion-user-link" to={`/profile/${encodeURIComponent(person.username)}`}><strong>{person.username}</strong></Link><span>{following ? 'Following' : 'Suggested for you'}</span></div><button type="button" disabled={pending} className={`suggestion-follow-btn ${following ? 'following-link' : ''}`} onClick={() => { void social.toggleFollow(person.id).then((error) => setFollowMessage(error ?? '')) }}>{pending ? 'Wait…' : following ? 'Following' : 'Follow'}</button></div> })}{suggestions.length === 0 && <p className="suggestion-empty">Search for people in Explore to discover registered accounts.</p>}{followMessage && <p role="status">{followMessage}</p>}</div>
    <footer className="site-footer"><p>About · Help · Press · API · Jobs · Privacy · Terms · Locations · Language · Socialy Lite · Meta AI</p><span>© 2025 SOCIALY FROM META</span></footer>
  </aside>
}
