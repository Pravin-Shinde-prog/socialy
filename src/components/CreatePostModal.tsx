import { useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import Avatar from './Avatar'
import type { Person } from '../types'

interface CreatePostModalProps { user: Person; onClose: () => void; onCreate: (details: { caption: string; imageUrl: string }) => Promise<string | null> }

export default function CreatePostModal({ user, onClose, onCreate }: CreatePostModalProps) {
  const [imageUrl, setImageUrl] = useState('')
  const [caption, setCaption] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const submit = async () => {
    if (!imageUrl.trim()) { setError('Enter an image URL.'); return }
    try {
      const url = new URL(imageUrl.trim())
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Invalid URL')
    } catch { setError('Enter a valid http or https image URL.'); return }
    setSaving(true)
    setError('')
    try {
      const message = await onCreate({ caption: caption.trim(), imageUrl: imageUrl.trim() })
      if (message) setError(message)
      else onClose()
    } catch {
      setError('Unable to create this post right now.')
    } finally {
      setSaving(false)
    }
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}><section className="create-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header className="modal-header"><button className="icon-button close-modal" aria-label="Close" onClick={onClose}><X size={21} /></button><h2 id="modal-title">Create new post</h2>{imageUrl.trim() && <button className="text-link share-link" disabled={saving} onClick={() => void submit()}>{saving ? 'Sharing…' : 'Share'}</button>}</header>{imageUrl.trim() ? <div className="compose-layout"><div className="compose-preview"><img src={imageUrl} alt="Post preview" /></div><div className="compose-details"><div className="compose-user"><Avatar src={user.avatar} alt="" size="small" /><strong>{user.username}</strong></div><label className="compose-image-url">Image URL<input type="url" value={imageUrl} placeholder="https://example.com/image.jpg" onChange={(event) => setImageUrl(event.target.value)} /></label><textarea aria-label="Write a caption" placeholder="Write a caption…" maxLength={2200} value={caption} onChange={(event) => setCaption(event.target.value)} /><span className="caption-count">{caption.length}/2,200</span></div></div> : <div className="upload-area"><span className="upload-icon"><ImagePlus size={42} strokeWidth={1.5} /></span><strong>Add an image URL</strong><label className="create-image-url"><input type="url" value={imageUrl} placeholder="https://example.com/image.jpg" onChange={(event) => { setImageUrl(event.target.value); setError('') }} aria-label="Image URL" /><small>Use a public HTTP or HTTPS image address.</small></label></div>}{error && <p className="upload-error" role="alert">{error}</p>}</section></div>
}
