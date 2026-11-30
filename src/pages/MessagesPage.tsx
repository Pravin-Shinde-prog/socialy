import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, MessageCircle, MoreVertical, Paperclip, Phone, Plus, Search, Send, Smile, SquarePen, Video } from 'lucide-react'
import { Link } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import MobileHeader from '../components/MobileHeader'
import MobileNav from '../components/MobileNav'
import CreatePostModal from '../components/CreatePostModal'
import { useAuth } from '../context/AuthContext'
import { useSocial } from '../context/SocialContext'
import { accountToPerson } from '../profileUtils'

function getInitials(label: string) {
  const parts = label.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  return (parts[0]?.slice(0, 2) ?? 'U').toUpperCase()
}

function MessageAvatar({ src, name, size = 'md' }: { src?: string; name: string; size?: 'sm' | 'md' | 'lg' }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const showImage = Boolean(src?.trim()) && failedSrc !== src
  if (showImage) {
    return <img src={src} alt="" className={`msg-avatar msg-avatar-${size}`} onError={() => setFailedSrc(src ?? null)} />
  }
  return <span className={`msg-avatar msg-avatar-${size} msg-avatar-fallback`} aria-hidden="true">{getInitials(name)}</span>
}

function clockTime(value: string) {
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''
}

function shortTime(value: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime()) || date.getTime() === 0) return ''
  const today = new Date()
  return date.toDateString() === today.toDateString() ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

function dateSeparatorLabel(value: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return 'Today'
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: date.getFullYear() !== today.getFullYear() ? 'numeric' : undefined })
}

export default function MessagesPage() {
  const { user, logout, searchUsers } = useAuth()
  const social = useSocial()
  const profile = accountToPerson(user!)
  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [sendError, setSendError] = useState('')
  const [sending, setSending] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const messageEnd = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const normalizedSearch = search.trim().toLocaleLowerCase()
  const conversations = social.conversations
  const selectedConversation = conversations.find((conversation) => conversation.id === selectedConversationId)
  const participant = selectedConversation
    ? selectedConversation.participant ?? social.profiles.find((person) => person.id === selectedConversation.participantId)
    : undefined
  const candidates = social.profiles.filter((person) => /^[a-f\d]{24}$/i.test(person.id) && person.id !== user?.id && !social.isBlocked(person.id) && social.canMessage(person.id) && (normalizedSearch ? `${person.name} ${person.username}`.toLocaleLowerCase().includes(normalizedSearch) : false))
  const canSendToParticipant = participant ? social.canMessage(participant.id) : false
  const unreadFor = (conversationId: string) => conversations.find((conversation) => conversation.id === conversationId)?.unreadCount ?? 0

  useEffect(() => {
    if (!normalizedSearch) return
    const timer = window.setTimeout(() => {
      void searchUsers(normalizedSearch)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [normalizedSearch, searchUsers])

  const joinConversation = social.joinConversation
  const leaveConversation = social.leaveConversation
  const loadConversationMessages = social.loadConversationMessages
  const refreshConversations = social.refreshConversations
  useEffect(() => {
    void refreshConversations()
  }, [refreshConversations])
  useEffect(() => {
    if (!selectedConversationId) return
    joinConversation(selectedConversationId)
    void loadConversationMessages(selectedConversationId)
    return () => leaveConversation(selectedConversationId)
  }, [joinConversation, leaveConversation, loadConversationMessages, selectedConversationId])

  const markConversationRead = social.markConversationRead
  useEffect(() => {
    if (selectedConversationId) {
      void markConversationRead(selectedConversationId)
    }
  }, [markConversationRead, selectedConversationId, selectedConversation?.messages.length, selectedConversation?.unreadCount])
  useEffect(() => { messageEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [selectedConversationId, selectedConversation?.messages.length])

  const startConversation = async (participantId: string) => {
    setSendError('')
    const id = await social.startConversation(participantId)
    if (id) setSelectedConversationId(id)
    setSearch('')
  }
  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedConversationId || !draft.trim() || sending) return
    const text = draft.trim()
    setSending(true)
    setSendError('')
    try {
      const error = await social.sendMessage(selectedConversationId, text)
      if (error) setSendError(error)
      else setDraft('')
    } finally {
      setSending(false)
    }
  }
  const loadOlderMessages = async () => {
    if (!selectedConversation || !selectedConversation.hasMoreMessages || loadingOlder) return
    setLoadingOlder(true)
    try {
      await social.loadConversationMessages(selectedConversation.id, (selectedConversation.messagesPage ?? 1) + 1)
    } finally {
      setLoadingOlder(false)
    }
  }
  const latestMessage = (conversationId: string) => {
    const conversation = conversations.find((entry) => entry.id === conversationId)
    return conversation?.lastMessage ?? conversation?.messages.at(-1)
  }

  return <div className={`app-shell messages-shell${selectedConversationId ? ' has-selected-conversation' : ''}`}>
    <Sidebar onCreate={() => setCreateOpen(true)} user={profile} onLogout={logout} />
    <MobileHeader />
    <main className="messages-workspace">
      <aside className="conversation-panel">
        <header className="conversation-panel-header">
          <div className="conversation-header-left">
            <h1>Messages</h1>
            <span className="message-total-unread">{social.unreadMessageCount > 0 ? `${social.unreadMessageCount} unread` : 'Direct inbox'}</span>
          </div>
          <div className="conversation-header-actions">
            <span className="conversation-count-pill">{conversations.length} {conversations.length === 1 ? 'conversation' : 'conversations'}</span>
            <button type="button" className="new-message-button" onClick={() => searchInputRef.current?.focus()}>
              <SquarePen size={15} />
              <span>New Message</span>
            </button>
          </div>
        </header>
        <label className="message-search"><Search size={17} /><input ref={searchInputRef} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search people to message…" aria-label="Search users to message" />{search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')}>×</button>}</label>
        {normalizedSearch && <section className="message-search-results"><h2>People</h2>{candidates.length ? candidates.map((person) => <button className="message-person-result" key={person.id} onClick={() => { void startConversation(person.id) }}><span className="conversation-avatar-wrap"><MessageAvatar src={person.avatar} name={person.name || person.username} size="md" />{social.isActivityVisible(person.id) && <span className="online-status-dot" aria-label="Active recently" />}</span><span><strong>{person.username}</strong><small>{person.name}</small></span><Plus size={17} /></button>) : <p>No users found.</p>}</section>}
        <section className="conversation-list" aria-label="Conversations"><h2>Chats</h2>{social.messagesError && <p className="conversation-empty-hint" role="alert">{social.messagesError}</p>}{social.conversationsLoading && conversations.length === 0 ? <p className="conversation-empty-hint" role="status">Loading conversations…</p> : conversations.length ? conversations.map((conversation) => {
          const person = conversation.participant ?? social.profiles.find((entry) => entry.id === conversation.participantId)
          if (!person) return null
          const lastMessage = latestMessage(conversation.id)
          const unread = unreadFor(conversation.id)
          const isActive = social.isActivityVisible(person.id)
          return <button key={conversation.id} className={`conversation-row ${selectedConversationId === conversation.id ? 'conversation-selected' : ''} ${unread ? 'conversation-has-unread' : ''}`} onClick={() => { setSelectedConversationId(conversation.id); setSendError('') }}>
            <span className="conversation-avatar-wrap">
              <MessageAvatar src={person.avatar} name={person.name || person.username} size="md" />
              {isActive && <span className="online-status-dot" aria-label="Active recently" />}
            </span>
            <span className="conversation-copy">
              <strong>{person.name || person.username}</strong>
              <small>{lastMessage ? `${lastMessage.senderId === user?.id ? 'You: ' : ''}${lastMessage.text}` : 'Start a conversation'}</small>
            </span>
            <span className="conversation-meta">{lastMessage && <time>{shortTime(lastMessage.createdAt)}</time>}{unread > 0 && <i>{unread > 99 ? '99+' : unread}</i>}</span>
          </button>
        }) : !normalizedSearch && <p className="conversation-empty-hint">Search for someone above to start a conversation.</p>}</section>
      </aside>
      <section className="chat-panel" aria-label="Chat">
        {selectedConversation && participant ? <>
          <header className="chat-header">
            <button type="button" className="chat-back" aria-label="Back to conversations" onClick={() => setSelectedConversationId(null)}><ArrowLeft size={20} /></button>
            <Link to={`/profile/${encodeURIComponent(participant.username)}`} className="chat-participant-link">
              <span className="chat-header-avatar-wrap">
                <MessageAvatar src={participant.avatar} name={participant.name || participant.username} size="sm" />
                {social.isActivityVisible(participant.id) && <span className="online-status-dot" aria-label="Active recently" />}
              </span>
              <span className="chat-participant-meta">
                <strong>{participant.name || participant.username}</strong>
                <small>{social.isActivityVisible(participant.id) ? 'Active now' : `@${participant.username}`}</small>
              </span>
            </Link>
            <div className="chat-header-actions">
              <button type="button" className="chat-header-action" aria-label="Voice call" title="Voice call"><Phone size={18} /></button>
              <button type="button" className="chat-header-action" aria-label="Video call" title="Video call"><Video size={19} /></button>
              <button type="button" className="chat-header-action" aria-label="Conversation options" title="Conversation options"><MoreVertical size={18} /></button>
            </div>
          </header>
          <div className="chat-history" aria-live="polite">
            {selectedConversation.hasMoreMessages && <button type="button" className="load-more-posts" disabled={loadingOlder} onClick={() => { void loadOlderMessages() }}>{loadingOlder ? 'Loading…' : 'Load older messages'}</button>}
            {!selectedConversation.messagesLoaded && selectedConversation.messages.length === 0 ? <div className="chat-start-hint" role="status"><p>Loading messages…</p></div> : selectedConversation.messages.length ? selectedConversation.messages.map((message, index) => {
              const isOwn = message.senderId === user?.id
              const isLastOwn = isOwn && index === selectedConversation.messages.length - 1
              const prevMessage = index > 0 ? selectedConversation.messages[index - 1] : undefined
              const currentDay = new Date(message.createdAt).toDateString()
              const prevDay = prevMessage ? new Date(prevMessage.createdAt).toDateString() : ''
              const showDateDivider = !prevMessage || currentDay !== prevDay
              const label = showDateDivider ? dateSeparatorLabel(message.createdAt) : ''
              return <Fragment key={message.id}>
                {showDateDivider && label && <div className="chat-date-separator"><span>{label}</span></div>}
                <div className={`chat-message-row ${isOwn ? 'chat-message-outgoing' : 'chat-message-incoming'}`}><div className="chat-message-bubble"><p>{message.text}</p><time>{clockTime(message.createdAt)}{isLastOwn && message.isRead ? ' · Seen' : ''}</time></div></div>
              </Fragment>
            }) : <div className="chat-start-hint"><MessageAvatar src={participant.avatar} name={participant.name || participant.username} size="lg" /><h2>Say hello to {participant.name}</h2><p>Send a message to start your conversation with @{participant.username}.</p><Link to={`/profile/${encodeURIComponent(participant.username)}`}>View profile</Link></div>}
            <div ref={messageEnd} />
          </div>
          {sendError && <p className="message-privacy-notice" role="alert">{sendError}</p>}
          {canSendToParticipant ? <form className="chat-composer" onSubmit={(event) => { void send(event) }}>
            <button type="button" className="chat-composer-icon" aria-label="Add attachment" title="Attach"><Paperclip size={18} /></button>
            <button type="button" className="chat-composer-icon" aria-label="Add emoji" title="Emoji" onClick={() => setDraft((current) => `${current}${current && !current.endsWith(' ') ? ' ' : ''}😊`)}><Smile size={19} /></button>
            <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Write a message…" aria-label="Write a message" />
            <button type="submit" className="chat-send-button" disabled={!draft.trim() || sending} aria-label="Send message"><Send size={18} /></button>
          </form> : <p className="message-privacy-notice">This person’s message settings don’t allow you to send a message.</p>}
        </> : <div className="chat-no-selection"><span className="chat-empty-badge"><MessageCircle size={32} /></span><h2>Your messages</h2><p>Select a conversation from the left or search for someone to start chatting.</p></div>}
      </section>
    </main>
    <MobileNav profile={profile} onCreate={() => setCreateOpen(true)} />
    {createOpen && <CreatePostModal user={profile} onClose={() => setCreateOpen(false)} onCreate={social.addPost} />}
  </div>
}
