import { useRef, useState, type FormEvent } from 'react'
import { ImagePlus, X } from 'lucide-react'
import type { Post } from '../types'

interface EditPostModalProps {
  post: Post
  onClose: () => void
  onSave: (details: { caption: string; image: string }) => boolean
}

export default function EditPostModal({ post, onClose, onSave }: EditPostModalProps) {
  const [caption, setCaption] = useState(post.caption)
  const [image, setImage] = useState(post.image)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const selectImage = (file?: File) => {
    if (!file) return
    if (!file.type.startsWith('image/')) { setError('Choose an image file.'); return }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') { setImage(reader.result); setError('') }
      else setError('This image could not be read.')
    }
    reader.onerror = () => setError('This image could not be read.')
    reader.readAsDataURL(file)
  }
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (onSave({ caption: caption.trim(), image })) onClose()
    else setError('This post can no longer be edited.')
  }

  return <div className="post-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="edit-post-modal" role="dialog" aria-modal="true" aria-labelledby="edit-post-title"><header><h2 id="edit-post-title">Edit post</h2><button type="button" aria-label="Close" onClick={onClose}><X size={20} /></button></header><form onSubmit={submit}><img className="edit-post-preview" src={image} alt="Post preview" /><button type="button" className="replace-post-image" onClick={() => fileRef.current?.click()}><ImagePlus size={16} /> Replace photo</button><input ref={fileRef} type="file" accept="image/*" hidden onChange={(event) => selectImage(event.target.files?.[0])} /><label htmlFor="edit-post-caption">Caption</label><textarea id="edit-post-caption" rows={4} maxLength={2200} value={caption} onChange={(event) => setCaption(event.target.value)} /><small>{caption.length}/2,200</small>{error && <p className="edit-post-error" role="alert">{error}</p>}<footer><button type="button" className="edit-post-cancel" onClick={onClose}>Cancel</button><button type="submit" className="edit-post-save">Save changes</button></footer></form></section></div>
}
