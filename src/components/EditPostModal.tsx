import { useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import type { Post } from '../types'

interface EditPostModalProps {
  post: Post
  onClose: () => void
  onSave: (details: { caption: string; imageUrl: string }) => Promise<string | null>
}

export default function EditPostModal({ post, onClose, onSave }: EditPostModalProps) {
  const [caption, setCaption] = useState(post.caption)
  const [imageUrl, setImageUrl] = useState(post.image)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    if (!imageUrl.trim()) { setError('Enter an image URL.'); return }
    try {
      const url = new URL(imageUrl.trim())
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Invalid URL')
    } catch { setError('Enter a valid http or https image URL.'); return }

    setSaving(true)
    setError('')
    try {
      const message = await onSave({ caption: caption.trim(), imageUrl: imageUrl.trim() })
      if (message) setError(message)
      else onClose()
    } catch {
      setError('Unable to update this post right now.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="post-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}><section className="edit-post-modal" role="dialog" aria-modal="true" aria-labelledby="edit-post-title"><header><h2 id="edit-post-title">Edit post</h2><button type="button" aria-label="Close" disabled={saving} onClick={onClose}><X size={20} /></button></header><form onSubmit={(event) => void submit(event)}>{imageUrl.trim() && <img className="edit-post-preview" src={imageUrl} alt="Post preview" />}<label htmlFor="edit-post-image-url">Image URL</label><input id="edit-post-image-url" type="url" value={imageUrl} placeholder="https://example.com/image.jpg" onChange={(event) => { setImageUrl(event.target.value); setError('') }} /><label htmlFor="edit-post-caption">Caption</label><textarea id="edit-post-caption" rows={4} maxLength={2200} value={caption} onChange={(event) => setCaption(event.target.value)} /><small>{caption.length}/2,200</small>{error && <p className="edit-post-error" role="alert">{error}</p>}<footer><button type="button" className="edit-post-cancel" disabled={saving} onClick={onClose}>Cancel</button><button type="submit" className="edit-post-save" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></footer></form></section></div>
}
