import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Eye, ImagePlus, Plus, Trash2, X } from 'lucide-react'
import { uploadImageFile, validateImageFile } from '../api/client'
import { getStoredAuthToken } from '../context/AuthContext'
import type { Person, Story } from '../types'
import { useSocial } from '../context/SocialContext'
import Avatar from './Avatar'

interface StoriesProps { user: Person }

function storyAge(createdAt: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(createdAt)) / 60_000))
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return new Date(createdAt).toLocaleString()
}

export default function Stories({ user }: StoriesProps) {
  const social = useSocial()
  const [viewingStoryId, setViewingStoryId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [createError, setCreateError] = useState('')
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [viewerError, setViewerError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const ownStories = useMemo(
    () => social.stories.filter((story) => story.userId === user.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [social.stories, user.id],
  )

  const groups = useMemo(() => {
    const byUser = new Map<string, { profile: Person; stories: Story[] }>()
    for (const story of social.stories) {
      const profile = story.user ?? social.profiles.find((item) => item.id === story.userId) ?? {
        id: story.userId,
        username: 'user',
        name: 'Socialy user',
        avatar: '',
      }
      const existing = byUser.get(story.userId)
      if (existing) existing.stories.push(story)
      else byUser.set(story.userId, { profile, stories: [story] })
    }
    return [...byUser.values()]
      .map((group) => ({ ...group, stories: group.stories.sort((a, b) => a.createdAt.localeCompare(b.createdAt)) }))
      .sort((a, b) => a.profile.id === user.id ? -1 : b.profile.id === user.id ? 1 : Date.parse(b.stories.at(-1)!.createdAt) - Date.parse(a.stories.at(-1)!.createdAt))
  }, [social.profiles, social.stories, user.id])

  const storySequence = groups.flatMap((group) => group.stories)
  const currentIndex = storySequence.findIndex((story) => story.id === viewingStoryId)
  const currentStory = currentIndex >= 0 ? storySequence[currentIndex] : undefined
  const creator = currentStory
    ? currentStory.user ?? social.profiles.find((profile) => profile.id === currentStory.userId)
    : undefined

  const openCreateModal = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setFile(null)
    setPreviewUrl('')
    setCreateError('')
    setCreateOpen(true)
  }

  const selectStoryFile = (nextFile?: File) => {
    if (!nextFile) return
    const validationError = validateImageFile(nextFile)
    if (validationError) {
      setCreateError(validationError)
      return
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setFile(nextFile)
    setPreviewUrl(URL.createObjectURL(nextFile))
    setCreateError('')
    if (fileRef.current) fileRef.current.value = ''
  }

  const submitStory = async () => {
    if (creating) return
    if (!file) { setCreateError('Select an image to share.'); return }
    const token = getStoredAuthToken()
    if (!token) { setCreateError('Your session has expired. Please log in again.'); return }
    setCreating(true)
    setCreateError('')
    try {
      const uploadedUrl = await uploadImageFile(file, 'story', token)
      const error = await social.addStory(uploadedUrl)
      if (error) setCreateError(error)
      else setCreateOpen(false)
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to upload story right now.')
    } finally {
      setCreating(false)
    }
  }

  const openGroup = (stories: Story[]) => {
    const firstUnviewed = stories.find((story) => !social.isStoryViewed(story.id))
    const firstStory = firstUnviewed ?? stories[0]
    if (firstStory) {
      setViewerError('')
      void social.markStoryViewed(firstStory.id)
      setViewingStoryId(firstStory.id)
    }
  }

  const move = (direction: -1 | 1) => {
    const target = storySequence[currentIndex + direction]
    if (target) {
      setViewerError('')
      void social.markStoryViewed(target.id)
      setViewingStoryId(target.id)
    }
  }

  const deleteCurrentStory = async () => {
    if (!currentStory || currentStory.userId !== user.id || deleting) return
    setDeleting(true)
    setViewerError('')
    const remaining = storySequence.filter((story) => story.id !== currentStory.id)
    try {
      const error = await social.deleteStory(currentStory.id)
      if (error) {
        setViewerError(error)
        return
      }
      const nextStory = remaining[Math.min(currentIndex, remaining.length - 1)]
      if (nextStory) void social.markStoryViewed(nextStory.id)
      setViewingStoryId(nextStory?.id ?? null)
    } finally {
      setDeleting(false)
    }
  }

  return <>
    <section className="stories" aria-label="Stories">
      <div className="story own-story-item">
        <button className="story-open-button" onClick={() => ownStories.length ? openGroup(ownStories) : openCreateModal()} aria-label={ownStories.length ? `View your ${ownStories.length} stories` : 'Add a story'}>
          <span className="story-image own-story"><Avatar src={user.avatar} alt={`${user.name}'s profile`} size="large" story={ownStories.some((story) => !social.isStoryViewed(story.id))} /><span className="add-story"><Plus size={14} strokeWidth={3} /></span></span>
          <span className="story-name">Your story</span>
        </button>
        <button className="story-add-button" onClick={openCreateModal} aria-label="Add a story"><Plus size={14} /></button>
      </div>
      {groups.filter((group) => group.profile.id !== user.id).map(({ profile, stories: userStories }) => {
        const hasUnviewed = userStories.some((story) => !social.isStoryViewed(story.id))
        return <button className="story" key={profile.id} onClick={() => openGroup(userStories)} aria-label={`View ${profile.username}'s stories`}>
          <span className={`story-image${hasUnviewed ? '' : ' story-seen'}`}><Avatar src={profile.avatar} alt="" size="large" story={hasUnviewed} /></span>
          <span className="story-name">{profile.username}</span>
        </button>
      })}
      {social.storiesError && <span className="story-name" role="alert">{social.storiesError}</span>}
    </section>
    {createOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !creating) setCreateOpen(false) }}>
      <section className="create-modal" role="dialog" aria-modal="true" aria-labelledby="story-modal-title">
        <header className="modal-header">
          <button className="icon-button close-modal" aria-label="Close" disabled={creating} onClick={() => setCreateOpen(false)}><X size={21} /></button>
          <h2 id="story-modal-title">Add to story</h2>
          {file && <button className="text-link share-link" disabled={creating} onClick={() => void submitStory()}>{creating ? 'Uploading…' : 'Share'}</button>}
        </header>
        <div className="upload-area">
          {previewUrl ? <img className="edit-post-preview" src={previewUrl} alt="Story preview" /> : <span className="upload-icon"><ImagePlus size={42} strokeWidth={1.5} /></span>}
          <strong>{previewUrl ? 'Story preview' : 'Select a story image'}</strong>
          <button type="button" className="upload-button" disabled={creating} onClick={() => fileRef.current?.click()}>{previewUrl ? 'Replace image' : 'Select from computer'}</button>
          <small>JPEG, PNG, WebP, or GIF up to 5 MB. Stories expire after 24 hours.</small>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(event) => selectStoryFile(event.target.files?.[0])} />
        </div>
        {createError && <p className="upload-error" role="alert">{createError}</p>}
      </section>
    </div>}
    {currentStory && creator && <div className="story-viewer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewingStoryId(null) }}>
      <section className="story-viewer" role="dialog" aria-modal="true" aria-label={`${creator.username}'s story`}>
        <img className="story-viewer-image" src={currentStory.image} alt={`Story by ${creator.username}`} />
        <div className="story-viewer-shade" />
        <div className="story-viewer-header"><Avatar src={creator.avatar} alt="" size="small" /><strong>{creator.username}</strong><time>{storyAge(currentStory.createdAt)}</time>{currentStory.userId === user.id && <button aria-label="Delete this story" disabled={deleting} onClick={() => void deleteCurrentStory()}><Trash2 size={19} /></button>}<button aria-label="Close story" onClick={() => setViewingStoryId(null)}><X size={21} /></button></div>
        <button className="story-viewer-arrow story-viewer-previous" aria-label="Previous story" disabled={currentIndex <= 0} onClick={() => move(-1)}><ArrowLeft size={20} /></button>
        <button className="story-viewer-arrow story-viewer-next" aria-label="Next story" disabled={currentIndex >= storySequence.length - 1} onClick={() => move(1)}><ArrowRight size={20} /></button>
        <div className="story-viewer-counter">{currentIndex + 1} / {storySequence.length} · <Eye size={13} style={{ display: 'inline', verticalAlign: 'middle' }} /> {currentStory.viewerCount} {currentStory.viewerCount === 1 ? 'view' : 'views'}{viewerError ? ` · ${viewerError}` : ''}</div>
      </section>
    </div>}
  </>
}
