import { useEffect, useRef, useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { uploadImageFile, validateImageFile } from '../api/client'
import { getStoredAuthToken } from '../context/AuthContext'
import Avatar from './Avatar'
import type { Person } from '../types'

interface CreatePostModalProps { user: Person; onClose: () => void; onCreate: (details: { caption: string; imageUrl: string }) => Promise<string | null> }

export default function CreatePostModal({ user, onClose, onCreate }: CreatePostModalProps) {
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [caption, setCaption] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const selectFile = (nextFile?: File) => {
    if (!nextFile) return
    const validationError = validateImageFile(nextFile)
    if (validationError) {
      setError(validationError)
      return
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setFile(nextFile)
    setPreviewUrl(URL.createObjectURL(nextFile))
    setError('')
    if (fileRef.current) fileRef.current.value = ''
  }

  const submit = async () => {
    if (!file || saving) {
      if (!file) setError('Choose an image to share.')
      return
    }
    const token = getStoredAuthToken()
    if (!token) {
      setError('Your session has expired. Please log in again.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const imageUrl = await uploadImageFile(file, 'post', token)
      const message = await onCreate({ caption: caption.trim(), imageUrl })
      if (message) setError(message)
      else onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create this post right now.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}><section className="create-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header className="modal-header"><button className="icon-button close-modal" aria-label="Close" disabled={saving} onClick={onClose}><X size={21} /></button><h2 id="modal-title">Create new post</h2>{file && <button className="text-link share-link" disabled={saving} onClick={() => void submit()}>{saving ? 'Uploading…' : 'Share'}</button>}</header>{previewUrl ? <div className="compose-layout"><div className="compose-preview"><img src={previewUrl} alt="Post preview" /></div><div className="compose-details"><div className="compose-user"><Avatar src={user.avatar} alt="" size="small" /><strong>{user.username}</strong></div><button type="button" className="replace-post-image" disabled={saving} onClick={() => fileRef.current?.click()}><ImagePlus size={16} /> Replace photo</button><textarea aria-label="Write a caption" placeholder="Write a caption…" maxLength={2200} value={caption} onChange={(event) => setCaption(event.target.value)} /><span className="caption-count">{caption.length}/2,200</span></div></div> : <div className="upload-area"><span className="upload-icon"><ImagePlus size={42} strokeWidth={1.5} /></span><strong>Drag photos or select an image</strong><button type="button" className="upload-button" onClick={() => fileRef.current?.click()}>Select from computer</button><small>JPEG, PNG, WebP, or GIF up to 5 MB.</small></div>}<input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(event) => selectFile(event.target.files?.[0])} />{error && <p className="upload-error" role="alert">{error}</p>}</section></div>
}
