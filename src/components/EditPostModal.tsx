import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { uploadImageFile, validateImageFile } from '../api/client'
import { getStoredAuthToken } from '../context/AuthContext'
import type { Post } from '../types'

interface EditPostModalProps {
  post: Post
  onClose: () => void
  onSave: (details: { caption: string; imageUrl: string }) => Promise<string | null>
}

export default function EditPostModal({ post, onClose, onSave }: EditPostModalProps) {
  const [caption, setCaption] = useState(post.caption)
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const selectImage = (nextFile?: File) => {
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

    setSaving(true)
    setError('')
    try {
      let nextImageUrl = post.image
      if (file) {
        const token = getStoredAuthToken()
        if (!token) {
          setError('Your session has expired. Please log in again.')
          return
        }
        nextImageUrl = await uploadImageFile(file, 'post', token)
      }
      const message = await onSave({ caption: caption.trim(), imageUrl: nextImageUrl })
      if (message) setError(message)
      else onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update this post right now.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="post-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}><section className="edit-post-modal" role="dialog" aria-modal="true" aria-labelledby="edit-post-title"><header><h2 id="edit-post-title">Edit post</h2><button type="button" aria-label="Close" disabled={saving} onClick={onClose}><X size={20} /></button></header><form onSubmit={(event) => void submit(event)}><img className="edit-post-preview" src={previewUrl || post.image} alt="Post preview" /><button type="button" className="replace-post-image" disabled={saving} onClick={() => fileRef.current?.click()}><ImagePlus size={16} /> Replace photo</button><input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(event) => selectImage(event.target.files?.[0])} /><label htmlFor="edit-post-caption">Caption</label><textarea id="edit-post-caption" rows={4} maxLength={2200} value={caption} onChange={(event) => setCaption(event.target.value)} /><small>{caption.length}/2,200</small>{error && <p className="edit-post-error" role="alert">{error}</p>}<footer><button type="button" className="edit-post-cancel" disabled={saving} onClick={onClose}>Cancel</button><button type="submit" className="edit-post-save" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></footer></form></section></div>
}
