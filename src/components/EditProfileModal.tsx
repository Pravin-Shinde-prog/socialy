import { useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import type { Person } from '../types'

interface EditProfileModalProps {
  profile: Person
  onClose: () => void
  onSave: (details: { fullName: string; username: string; bio: string; avatar: string; isPrivate: boolean }) => string | null | Promise<string | null>
}

export default function EditProfileModal({ profile, onClose, onSave }: EditProfileModalProps) {
  const [fullName, setFullName] = useState(profile.name)
  const [username, setUsername] = useState(profile.username)
  const [bio, setBio] = useState(profile.bio ?? '')
  const [avatar, setAvatar] = useState(profile.avatar)
  const [isPrivate, setIsPrivate] = useState(profile.isPrivate ?? false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!fullName.trim() || !username.trim()) { setError('Full name and username are required.'); return }
    if (!/^[a-zA-Z0-9._]{3,24}$/.test(username.trim())) { setError('Username must be 3–24 characters using letters, numbers, dots or underscores.'); return }
    if (avatar.trim()) {
      try {
        const imageUrl = new URL(avatar.trim())
        if (imageUrl.protocol !== 'https:' && imageUrl.protocol !== 'http:') throw new Error('Invalid image URL')
      } catch { setError('Enter a valid http or https profile picture URL.'); return }
    }
    setSaving(true)
    try {
      const message = await onSave({ fullName: fullName.trim(), username: username.trim(), bio: bio.trim(), avatar: avatar.trim(), isPrivate })
      if (message) setError(message)
      else onClose()
    } catch {
      setError('Unable to save profile changes right now.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="profile-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="profile-edit-modal" role="dialog" aria-modal="true" aria-labelledby="edit-profile-title">
      <header className="profile-modal-header"><h2 id="edit-profile-title">Edit profile</h2><button type="button" className="profile-close" aria-label="Close" onClick={onClose}><X size={20} /></button></header>
      <form className="profile-edit-form" onSubmit={submit}>
        <div className="profile-photo-picker"><img src={avatar} alt="Profile preview" /><span>Profile picture preview</span></div>
        <label>Profile picture URL<input type="url" value={avatar} placeholder="https://example.com/photo.jpg" onChange={(event) => setAvatar(event.target.value)} /></label>
        <label>Full name<input value={fullName} maxLength={60} onChange={(event) => setFullName(event.target.value)} /></label>
        <label>Username<input value={username} maxLength={24} autoCapitalize="none" onChange={(event) => setUsername(event.target.value)} /></label>
        <label>Bio<textarea value={bio} maxLength={150} rows={3} onChange={(event) => setBio(event.target.value)} /><small>{bio.length}/150</small></label>
        <label className="profile-private-toggle"><span><strong>Private account</strong><small>Only approved followers can see your posts.</small></span><input type="checkbox" checked={isPrivate} onChange={(event) => setIsPrivate(event.target.checked)} /></label>
        {error && <p className="profile-form-error" role="alert">{error}</p>}
        <button className="profile-primary-button" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
      </form>
    </section>
  </div>
}
