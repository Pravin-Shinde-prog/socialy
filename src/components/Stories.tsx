import { useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Plus, Trash2, X } from 'lucide-react'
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
  const fileRef = useRef<HTMLInputElement>(null)
  const [viewingStoryId, setViewingStoryId] = useState<string | null>(null)
  const ownStories = useMemo(() => social.stories.filter((story) => story.userId === user.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)), [social.stories, user.id])
  const groups = useMemo(() => social.profiles
    .map((profile) => ({ profile, stories: social.stories.filter((story) => story.userId === profile.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) }))
    .filter((group) => group.stories.length > 0)
    .sort((a, b) => a.profile.id === user.id ? -1 : b.profile.id === user.id ? 1 : Date.parse(b.stories.at(-1)!.createdAt) - Date.parse(a.stories.at(-1)!.createdAt)), [social.profiles, social.stories, user.id])
  const storySequence = groups.flatMap((group) => group.stories)
  const currentIndex = storySequence.findIndex((story) => story.id === viewingStoryId)
  const currentStory = currentIndex >= 0 ? storySequence[currentIndex] : undefined
  const creator = currentStory ? social.profiles.find((profile) => profile.id === currentStory.userId) : undefined

  const chooseImage = (file?: File) => {
    if (!file || !file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = () => { if (typeof reader.result === 'string') social.addStory(reader.result) }
    reader.readAsDataURL(file)
    if (fileRef.current) fileRef.current.value = ''
  }
  const openGroup = (stories: Story[]) => {
    const firstUnviewed = stories.find((story) => !social.isStoryViewed(story.id))
    const firstStory = firstUnviewed ?? stories[0]
    if (firstStory) {
      social.markStoryViewed(firstStory.id)
      setViewingStoryId(firstStory.id)
    }
  }
  const move = (direction: -1 | 1) => {
    const target = storySequence[currentIndex + direction]
    if (target) {
      social.markStoryViewed(target.id)
      setViewingStoryId(target.id)
    }
  }
  const deleteCurrentStory = () => {
    if (!currentStory || currentStory.userId !== user.id) return
    const remaining = storySequence.filter((story) => story.id !== currentStory.id)
    social.deleteStory(currentStory.id)
    const nextStory = remaining[Math.min(currentIndex, remaining.length - 1)]
    if (nextStory) social.markStoryViewed(nextStory.id)
    setViewingStoryId(nextStory?.id ?? null)
  }

  return <>
    <section className="stories" aria-label="Stories">
      <div className="story own-story-item">
        <button className="story-open-button" onClick={() => ownStories.length ? openGroup(ownStories) : fileRef.current?.click()} aria-label={ownStories.length ? `View your ${ownStories.length} stories` : 'Add a story'}>
          <span className="story-image own-story"><Avatar src={user.avatar} alt={`${user.name}'s profile`} size="large" story={ownStories.some((story) => !social.isStoryViewed(story.id))} /><span className="add-story"><Plus size={14} strokeWidth={3} /></span></span>
          <span className="story-name">Your story</span>
        </button>
        <button className="story-add-button" onClick={() => fileRef.current?.click()} aria-label="Upload a story"><Plus size={14} /></button>
      </div>
      {groups.filter((group) => group.profile.id !== user.id).map(({ profile, stories: userStories }) => {
        const hasUnviewed = userStories.some((story) => !social.isStoryViewed(story.id))
        return <button className="story" key={profile.id} onClick={() => openGroup(userStories)} aria-label={`View ${profile.username}'s stories`}>
          <span className={`story-image${hasUnviewed ? '' : ' story-seen'}`}><Avatar src={profile.avatar} alt="" size="large" story={hasUnviewed} /></span>
          <span className="story-name">{profile.username}</span>
        </button>
      })}
      <input ref={fileRef} className="story-file-input" type="file" accept="image/*" onChange={(event) => chooseImage(event.target.files?.[0])} />
    </section>
    {currentStory && creator && <div className="story-viewer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewingStoryId(null) }}>
      <section className="story-viewer" role="dialog" aria-modal="true" aria-label={`${creator.username}'s story`}>
        <img className="story-viewer-image" src={currentStory.image} alt={`Story by ${creator.username}`} />
        <div className="story-viewer-shade" />
        <div className="story-viewer-header"><Avatar src={creator.avatar} alt="" size="small" /><strong>{creator.username}</strong><time>{storyAge(currentStory.createdAt)}</time>{currentStory.userId === user.id && <button aria-label="Delete this story" onClick={deleteCurrentStory}><Trash2 size={19} /></button>}<button aria-label="Close story" onClick={() => setViewingStoryId(null)}><X size={21} /></button></div>
        <button className="story-viewer-arrow story-viewer-previous" aria-label="Previous story" disabled={currentIndex <= 0} onClick={() => move(-1)}><ArrowLeft size={20} /></button>
        <button className="story-viewer-arrow story-viewer-next" aria-label="Next story" disabled={currentIndex >= storySequence.length - 1} onClick={() => move(1)}><ArrowRight size={20} /></button>
        <div className="story-viewer-counter">{currentIndex + 1} / {storySequence.length}</div>
      </section>
    </div>}
  </>
}
