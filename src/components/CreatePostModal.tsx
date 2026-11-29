import { useRef, useState, type DragEvent } from 'react'
import { ImagePlus, X } from 'lucide-react'
import Avatar from './Avatar'
import type { Person, Post } from '../types'

interface CreatePostModalProps { user: Person; onClose: () => void; onCreate: (post: Post) => void }

export default function CreatePostModal({ user, onClose, onCreate }: CreatePostModalProps) {
  const [image, setImage] = useState('')
  const [caption, setCaption] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [fileError, setFileError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const handleFile = (file?: File) => {
    if (!file) return
    const supportedTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif', 'image/bmp'])
    const supportedExtensions = /\.(jpe?g|png|gif|webp|avif|bmp)$/i
    if (!supportedTypes.has(file.type) && !supportedExtensions.test(file.name)) {
      setFileError('Choose a JPG, PNG, GIF, WebP, AVIF, or BMP image.')
      return
    }
    setFileError('')
    const reader = new FileReader()
    reader.onload = () => { if (typeof reader.result === 'string') setImage(reader.result) }
    reader.onerror = () => setFileError('This image could not be read. Try another file.')
    reader.readAsDataURL(file)
  }
  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault()
    setIsDragging(false)
    handleFile(event.dataTransfer.files[0])
  }
  const submit = () => {
    if (!image) return
    onCreate({ id: `post-${Date.now()}`, user, image, caption, likes: 0, comments: [], time: 'JUST NOW' })
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className={`create-modal${isDragging ? ' create-modal-dragging' : ''}`} role="dialog" aria-modal="true" aria-labelledby="modal-title" onDragOver={(event) => event.preventDefault()} onDragEnter={(event) => { event.preventDefault(); setIsDragging(true) }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false) }} onDrop={handleDrop}><header className="modal-header"><button className="icon-button close-modal" aria-label="Close" onClick={onClose}><X size={21} /></button><h2 id="modal-title">Create new post</h2>{image && <button className="text-link share-link" onClick={submit}>Share</button>}</header>{image ? <div className="compose-layout"><div className="compose-preview"><img src={image} alt="Selected upload preview" /><span className="drop-replace-hint">Drop an image here to replace it</span></div><div className="compose-details"><div className="compose-user"><Avatar src={user.avatar} alt="" size="small" /><strong>{user.username}</strong></div><textarea aria-label="Write a caption" placeholder="Write a caption…" maxLength={2200} value={caption} onChange={(event) => setCaption(event.target.value)} /><span className="caption-count">{caption.length}/2,200</span></div></div> : <button className={`upload-area${isDragging ? ' upload-drag-active' : ''}`} onClick={() => fileRef.current?.click()}><span className="upload-icon"><ImagePlus size={42} strokeWidth={1.5} /></span><strong>{isDragging ? 'Drop your image to add it' : 'Drag an image here'}</strong><span className="primary-button">Select from computer</span><small>JPG, PNG, GIF, WebP, AVIF, or BMP</small></button>}{fileError && <p className="upload-error" role="alert">{fileError}</p>}<input ref={fileRef} className="file-input" type="file" accept="image/jpeg,image/png,image/gif,image/webp,image/avif,image/bmp" onChange={(event) => handleFile(event.target.files?.[0])} /></section></div>
}
