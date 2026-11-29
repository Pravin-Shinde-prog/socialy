import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Camera, X } from 'lucide-react'
import type { Person } from '../types'

interface EditProfileModalProps {
  profile: Person
  onClose: () => void
  onSave: (details: { fullName: string; username: string; bio: string; avatar: string }) => string | null
}

export default function EditProfileModal({ profile, onClose, onSave }: EditProfileModalProps) {
  const [fullName, setFullName] = useState(profile.name)
  const [username, setUsername] = useState(profile.username)
  const [bio, setBio] = useState(profile.bio ?? '')
  const [avatar, setAvatar] = useState(profile.avatar)
  const [previewUrl, setPreviewUrl] = useState('')
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }, [previewUrl])

  const handleImage = (file?: File) => {
    if (!file) return
    if (!file.type.startsWith('image/')) { setError('Choose an image file.'); return }
    const objectUrl = URL.createObjectURL(file)
    setPreviewUrl((previous) => { if (previous) URL.revokeObjectURL(previous); return objectUrl })
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      const side = Math.min(image.naturalWidth, image.naturalHeight, 512)
      canvas.width = side
      canvas.height = side
      const context = canvas.getContext('2d')
      if (!context) { setError('This image could not be prepared.'); return }
      const cropSide = Math.min(image.naturalWidth, image.naturalHeight)
      context.drawImage(image, (image.naturalWidth - cropSide) / 2, (image.naturalHeight - cropSide) / 2, cropSide, cropSide, 0, 0, side, side)
      setAvatar(canvas.toDataURL('image/jpeg', 0.82))
    }
    image.onerror = () => setError('This image could not be opened. Try another file.')
    image.src = objectUrl
    setError('')
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!fullName.trim() || !username.trim()) { setError('Full name and username are required.'); return }
    if (!/^[a-zA-Z0-9._]{3,24}$/.test(username.trim())) { setError('Username must be 3–24 characters using letters, numbers, dots or underscores.'); return }
    const message = onSave({ fullName: fullName.trim(), username: username.trim(), bio: bio.trim(), avatar })
    if (message) setError(message)
    else onClose()
  }

  return <div className="profile-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="profile-edit-modal" role="dialog" aria-modal="true" aria-labelledby="edit-profile-title">
      <header className="profile-modal-header"><h2 id="edit-profile-title">Edit profile</h2><button type="button" className="profile-close" aria-label="Close" onClick={onClose}><X size={20} /></button></header>
      <form className="profile-edit-form" onSubmit={submit}>
        <button type="button" className="profile-photo-picker" onClick={() => fileInput.current?.click()}><img src={previewUrl || avatar} alt="Profile preview" /><span><Camera size={16} /> Change profile photo</span></button>
        <input ref={fileInput} type="file" accept="image/*" hidden onChange={(event) => handleImage(event.target.files?.[0])} />
        <label>Full name<input value={fullName} maxLength={60} onChange={(event) => setFullName(event.target.value)} /></label>
        <label>Username<input value={username} maxLength={24} autoCapitalize="none" onChange={(event) => setUsername(event.target.value)} /></label>
        <label>Bio<textarea value={bio} maxLength={150} rows={3} onChange={(event) => setBio(event.target.value)} /><small>{bio.length}/150</small></label>
        {error && <p className="profile-form-error" role="alert">{error}</p>}
        <button className="profile-primary-button" type="submit">Save changes</button>
      </form>
    </section>
  </div>
}
