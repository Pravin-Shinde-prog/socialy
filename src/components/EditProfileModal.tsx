import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { uploadImageFile, validateImageFile } from '../api/client'
import { getStoredAuthToken } from '../context/AuthContext'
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
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [isPrivate, setIsPrivate] = useState(profile.isPrivate ?? false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const selectAvatar = (nextFile?: File) => {
    if (!nextFile) return
    const validationError = validateImageFile(nextFile)
    if (validationError) { setError(validationError); return }
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setFile(nextFile)
    setPreviewUrl(URL.createObjectURL(nextFile))
    setError('')
    if (fileRef.current) fileRef.current.value = ''
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    if (!fullName.trim() || !username.trim()) { setError('Full name and username are required.'); return }
    if (!/^[a-zA-Z0-9._]{3,24}$/.test(username.trim())) { setError('Username must be 3–24 characters using letters, numbers, dots or underscores.'); return }

    setSaving(true)
    setError('')
    try {
      let avatarUrl = profile.avatar
      if (file) {
        const token = getStoredAuthToken()
        if (!token) {
          setError('Your session has expired. Please log in again.')
          return
        }
        avatarUrl = await uploadImageFile(file, 'profile', token)
      }
      const message = await onSave({ fullName: fullName.trim(), username: username.trim(), bio: bio.trim(), avatar: avatarUrl, isPrivate })
      if (message) setError(message)
      else onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile changes right now.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="profile-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}>
    <section className="profile-edit-modal" role="dialog" aria-modal="true" aria-labelledby="edit-profile-title">
      <header className="profile-modal-header"><h2 id="edit-profile-title">Edit profile</h2><button type="button" className="profile-close" aria-label="Close" disabled={saving} onClick={onClose}><X size={20} /></button></header>
      <form className="profile-edit-form" onSubmit={(event) => void submit(event)}>
        <div className="profile-photo-picker"><img src={previewUrl || profile.avatar} alt="Profile preview" /><button type="button" className="replace-post-image" disabled={saving} onClick={() => fileRef.current?.click()}><ImagePlus size={15} /> Change photo</button><input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(event) => selectAvatar(event.target.files?.[0])} /></div>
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
