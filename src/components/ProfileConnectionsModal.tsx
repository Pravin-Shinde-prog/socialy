import { X } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Person } from '../types'
import Avatar from './Avatar'

interface ProfileConnectionsModalProps {
  title: string
  profiles: Person[]
  onClose: () => void
}

export default function ProfileConnectionsModal({ title, profiles, onClose }: ProfileConnectionsModalProps) {
  return <div className="profile-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="connections-modal" role="dialog" aria-modal="true" aria-labelledby="connections-title">
      <header className="profile-modal-header"><h2 id="connections-title">{title}</h2><button className="profile-close" aria-label="Close" onClick={onClose}><X size={20} /></button></header>
      <div className="connections-list">{profiles.length ? profiles.map((profile) => <Link className="connection-row" to={`/profile/${encodeURIComponent(profile.username)}`} key={profile.id} onClick={onClose}><Avatar src={profile.avatar} name={profile.name || profile.username} alt="" size="medium" /><span><strong>{profile.username}</strong><small>{profile.name}</small></span></Link>) : <p className="connections-empty">No {title.toLowerCase()} yet.</p>}</div>
    </section>
  </div>
}
