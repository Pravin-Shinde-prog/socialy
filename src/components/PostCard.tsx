import { memo, useState } from 'react'
import { Bookmark, Heart, MessageCircle, MoreHorizontal, Send, Trash2, Pencil } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Post } from '../types'
import Avatar from './Avatar'
import EditPostModal from './EditPostModal'

interface PostCardProps {
  post: Post
  currentUserId: string
  isLiked: boolean
  isSaved: boolean
  isOwner: boolean
  onLike: (id: string) => Promise<string | null>
  onSave: (id: string) => Promise<string | null> | void
  onComment: (id: string, text: string) => Promise<string | null>
  onDeleteComment: (postId: string, commentId: string) => Promise<string | null>
  onEdit: (id: string, details: { caption: string; imageUrl: string }) => Promise<string | null>
  onDelete: (id: string) => Promise<string | null>
}

const PostCard = memo(function PostCard({ post, currentUserId, isLiked, isSaved, isOwner, onLike, onSave, onComment, onDeleteComment, onEdit, onDelete }: PostCardProps) {
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [comment, setComment] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [shareStatus, setShareStatus] = useState('')
  const [actionError, setActionError] = useState('')
  const [likePending, setLikePending] = useState(false)
  const [savePending, setSavePending] = useState(false)
  const [commentPending, setCommentPending] = useState(false)
  const [deletingCommentId, setDeletingCommentId] = useState('')
  const [deletePending, setDeletePending] = useState(false)
  const submitComment = async () => {
    if (!comment.trim() || commentPending) return
    setCommentPending(true)
    setActionError('')
    try {
      const error = await onComment(post.id, comment.trim())
      if (error) setActionError(error)
      else setComment('')
    } finally { setCommentPending(false) }
  }
  const toggleLike = async () => {
    if (likePending) return
    setLikePending(true)
    setActionError('')
    try {
      const error = await onLike(post.id)
      if (error) setActionError(error)
    } finally { setLikePending(false) }
  }
  const toggleSave = async () => {
    if (savePending) return
    setSavePending(true)
    setActionError('')
    try {
      const error = await onSave(post.id)
      if (error) setActionError(error)
    } finally { setSavePending(false) }
  }
  const removeComment = async (commentId: string) => {
    if (deletingCommentId) return
    setDeletingCommentId(commentId)
    setActionError('')
    try {
      const error = await onDeleteComment(post.id, commentId)
      if (error) setActionError(error)
    } finally { setDeletingCommentId('') }
  }
  const confirmDeletePost = async () => {
    if (deletePending) return
    setDeletePending(true)
    setActionError('')
    try {
      const error = await onDelete(post.id)
      if (error) setActionError(error)
      else setConfirmingDelete(false)
    } finally {
      setDeletePending(false)
    }
  }
  const copyPostLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      const input = document.createElement('textarea')
      input.value = url
      input.style.position = 'fixed'
      input.style.opacity = '0'
      document.body.append(input)
      input.select()
      const copied = document.execCommand('copy')
      input.remove()
      if (!copied) {
        setShareStatus('Could not copy the post link.')
        return
      }
    }
    setShareStatus('Post link copied.')
    window.setTimeout(() => setShareStatus(''), 2600)
  }
  const sharePost = async () => {
    const url = new URL(`/explore?post=${encodeURIComponent(post.id)}`, window.location.origin).toString()
    if (navigator.share) {
      try {
        await navigator.share({ title: `Post by ${post.user.username}`, text: post.caption, url })
        setShareStatus('Post shared.')
        window.setTimeout(() => setShareStatus(''), 2600)
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    await copyPostLink(url)
  }
  return <article className="post">
    <header className="post-header"><Link className="post-avatar-link" to={`/profile/${encodeURIComponent(post.user.username)}`} aria-label={`View ${post.user.username}'s profile`}><Avatar src={post.user.avatar} alt="" size="medium" story /></Link><div className="post-user"><Link className="post-profile-link" to={`/profile/${encodeURIComponent(post.user.username)}`}><strong>{post.user.username}</strong></Link>{post.location && <span>{post.location}</span>}</div>{isOwner && <div className="post-options"><button className="icon-button more-button" aria-label="Post options" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}><MoreHorizontal size={21} /></button>{menuOpen && <div className="post-options-menu"><button onClick={() => { setEditing(true); setMenuOpen(false) }}><Pencil size={15} /> Edit post</button><button className="post-delete-option" onClick={() => { setConfirmingDelete(true); setMenuOpen(false) }}><Trash2 size={15} /> Delete post</button></div>}</div>}</header>
    <div className="post-image-wrap"><img className="post-image" src={post.image} alt={`Post by ${post.user.username}`} onDoubleClick={() => { if (!isLiked) void toggleLike() }} /></div>
    <div className="post-actions"><div className="action-group"><button className={`icon-button ${isLiked ? 'liked' : ''}`} aria-label={isLiked ? 'Unlike post' : 'Like post'} disabled={likePending} onClick={() => void toggleLike()}><Heart size={25} fill={isLiked ? 'currentColor' : 'none'} /></button><button className="icon-button" aria-label="View comments" onClick={() => setCommentsOpen(!commentsOpen)}><MessageCircle size={24} /></button><button className="icon-button" aria-label="Share post" onClick={() => void sharePost()}><Send size={23} /></button></div><button className={`icon-button ${isSaved ? 'saved' : ''}`} aria-label={isSaved ? 'Unsave post' : 'Save post'} disabled={savePending} onClick={() => void toggleSave()}><Bookmark size={24} fill={isSaved ? 'currentColor' : 'none'} /></button></div>{shareStatus && <span className="share-feedback" role="status">{shareStatus}</span>}{actionError && <p className="post-action-error" role="alert">{actionError}</p>}
    <div className="post-copy"><strong>{post.likes.toLocaleString()} likes</strong><p><Link className="post-profile-link" to={`/profile/${encodeURIComponent(post.user.username)}`}><strong>{post.user.username}</strong></Link> {post.caption}</p>{(post.commentCount ?? post.comments.length) > 0 && <button className="view-comments" onClick={() => setCommentsOpen(!commentsOpen)}>View all {post.commentCount ?? post.comments.length} comments</button>}{commentsOpen && <div className="comments-list">{post.comments.map((item) => <p key={item.id}>{item.authorAvatar && <img className="comment-avatar" src={item.authorAvatar} alt="" />}{item.username === 'Deleted user' || item.username === 'Socialy user' ? <strong>{item.username}</strong> : <Link className="post-profile-link" to={`/profile/${encodeURIComponent(item.username)}`}><strong>{item.username}</strong></Link>} {item.text}{item.authorId === currentUserId && <button className="comment-delete-button" type="button" aria-label="Delete your comment" disabled={deletingCommentId === item.id} onClick={() => void removeComment(item.id)}>{deletingCommentId === item.id ? 'Deleting…' : 'Delete'}</button>}</p>)}</div>}<time>{post.time}</time></div>
    <form className="comment-form" onSubmit={(event) => { event.preventDefault(); void submitComment() }}><input aria-label="Add a comment" placeholder="Add a comment…" maxLength={1000} value={comment} onChange={(event) => setComment(event.target.value)} /><button type="submit" disabled={!comment.trim() || commentPending}>{commentPending ? 'Posting…' : 'Post'}</button></form>
    {editing && <EditPostModal post={post} onClose={() => setEditing(false)} onSave={(details) => onEdit(post.id, details)} />}
    {confirmingDelete && <div className="post-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !deletePending) setConfirmingDelete(false) }}><section className="delete-post-dialog" role="alertdialog" aria-modal="true" aria-labelledby={`delete-post-title-${post.id}`}><h2 id={`delete-post-title-${post.id}`}>Delete post?</h2><p>This post will be removed from your feed, profile, and saved collections.</p><button className="delete-post-confirm" disabled={deletePending} onClick={() => void confirmDeletePost()}>{deletePending ? 'Deleting…' : 'Delete'}</button><button className="delete-post-cancel" disabled={deletePending} onClick={() => setConfirmingDelete(false)}>Cancel</button></section></div>}
  </article>
})

export default PostCard
