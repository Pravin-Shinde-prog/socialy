import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, Bell, Bookmark, Compass, House, LogOut, MessageCircle, Plus, Search, Send, Settings } from 'lucide-react'
import { Link } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import CreatePostModal from '../components/CreatePostModal'
import { useAuth } from '../context/AuthContext'
import { useSocial } from '../context/SocialContext'
import { accountToPerson } from '../profileUtils'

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
    <main className="messages-workspace">
      <aside className="conversation-panel">
        <header className="conversation-panel-header"><h1>Messages</h1><span className="message-total-unread">{social.unreadMessageCount > 0 ? `${social.unreadMessageCount} unread` : 'Your conversations'}</span></header>
        <label className="message-search"><Search size={18} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search people" aria-label="Search users to message" />{search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')}>×</button>}</label>
        {normalizedSearch && <section className="message-search-results"><h2>People</h2>{candidates.length ? candidates.map((person) => <button className="message-person-result" key={person.id} onClick={() => { void startConversation(person.id) }}><img src={person.avatar} alt="" /><span><strong>{person.username}</strong><small>{person.name}</small></span><Plus size={17} /></button>) : <p>No users found.</p>}</section>}
        <section className="conversation-list" aria-label="Conversations"><h2>Chats</h2>{social.messagesError && <p className="conversation-empty-hint" role="alert">{social.messagesError}</p>}{social.conversationsLoading && conversations.length === 0 ? <p className="conversation-empty-hint" role="status">Loading conversations…</p> : conversations.length ? conversations.map((conversation) => {
          const person = conversation.participant ?? social.profiles.find((entry) => entry.id === conversation.participantId)
          if (!person) return null
          const lastMessage = latestMessage(conversation.id)
          const unread = unreadFor(conversation.id)
          return <button key={conversation.id} className={`conversation-row ${selectedConversationId === conversation.id ? 'conversation-selected' : ''} ${unread ? 'conversation-has-unread' : ''}`} onClick={() => { setSelectedConversationId(conversation.id); setSendError('') }}><img src={person.avatar} alt="" /><span className="conversation-copy"><strong>{person.username}</strong>{social.isActivityVisible(person.id) && <small className="activity-indicator">Active recently</small>}<small>{lastMessage ? `${lastMessage.senderId === user?.id ? 'You: ' : ''}${lastMessage.text}` : 'Start a conversation'}</small></span><span className="conversation-meta">{lastMessage && <time>{shortTime(lastMessage.createdAt)}</time>}{unread > 0 && <i>{unread > 99 ? '99+' : unread}</i>}</span></button>
        }) : !normalizedSearch && <p className="conversation-empty-hint">Search for someone to start a conversation.</p>}</section>
      </aside>
      <section className="chat-panel" aria-label="Chat">
        {selectedConversation && participant ? <>
          <header className="chat-header"><button className="chat-back" aria-label="Back to conversations" onClick={() => setSelectedConversationId(null)}><ArrowLeft size={20} /></button><Link to={`/profile/${encodeURIComponent(participant.username)}`} className="chat-participant-link"><img src={participant.avatar} alt="" /><strong>{participant.username}</strong></Link></header>
          <div className="chat-history" aria-live="polite">{selectedConversation.hasMoreMessages && <button type="button" className="load-more-posts" disabled={loadingOlder} onClick={() => { void loadOlderMessages() }}>{loadingOlder ? 'Loading…' : 'Load older messages'}</button>}{!selectedConversation.messagesLoaded && selectedConversation.messages.length === 0 ? <div className="chat-start-hint" role="status"><p>Loading messages…</p></div> : selectedConversation.messages.length ? selectedConversation.messages.map((message, index) => {
            const isOwn = message.senderId === user?.id
            const isLastOwn = isOwn && index === selectedConversation.messages.length - 1
            return <div key={message.id} className={`chat-message-row ${isOwn ? 'chat-message-outgoing' : 'chat-message-incoming'}`}><div className="chat-message-bubble"><p>{message.text}</p><time>{clockTime(message.createdAt)}{isLastOwn && message.isRead ? ' · Seen' : ''}</time></div></div>
          }) : <div className="chat-start-hint"><img src={participant.avatar} alt="" /><h2>Say hello to {participant.name}</h2><Link to={`/profile/${encodeURIComponent(participant.username)}`}>View profile</Link></div>}<div ref={messageEnd} /></div>
          {sendError && <p className="message-privacy-notice" role="alert">{sendError}</p>}
          {canSendToParticipant ? <form className="chat-composer" onSubmit={(event) => { void send(event) }}><input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Message…" aria-label="Write a message" /><button type="submit" disabled={!draft.trim() || sending} aria-label="Send message"><Send size={19} /></button></form> : <p className="message-privacy-notice">This person’s message settings don’t allow you to send a message.</p>}
        </> : <div className="chat-no-selection"><span><MessageCircle size={34} /></span><h2>Your messages</h2><p>Choose a conversation or search for someone to message.</p></div>}
      </section>
    </main>
    <nav className="mobile-nav" aria-label="Mobile navigation"><Link to="/"><House size={23} /></Link><Link to="/explore" aria-label="Explore"><Compass size={23} /></Link><Link to="/explore" aria-label="Search"><Search size={23} /></Link><button aria-label="Create" onClick={() => setCreateOpen(true)}><Plus size={24} /></button><Link to="/messages" aria-label={`Messages${social.unreadMessageCount ? `, ${social.unreadMessageCount} unread` : ''}`} className="mobile-message-link mobile-active"><MessageCircle size={23} />{social.unreadMessageCount > 0 && <span className="notification-badge">{social.unreadMessageCount > 99 ? '99+' : social.unreadMessageCount}</span>}</Link><Link to="/saved" aria-label="Saved posts"><Bookmark size={23} /></Link><Link to="/notifications" aria-label={`Notifications${social.unreadNotificationCount ? `, ${social.unreadNotificationCount} unread` : ''}`} className="mobile-notification-link"><Bell size={23} />{social.unreadNotificationCount > 0 && <span className="notification-badge">{social.unreadNotificationCount}</span>}</Link><Link to="/settings" aria-label="Settings"><Settings size={23} /></Link><Link aria-label="Profile" className="mobile-profile" to={`/profile/${encodeURIComponent(profile.username)}`}><img className="mobile-avatar" src={profile.avatar} alt="" /></Link><button className="mobile-logout" aria-label="Log out" onClick={logout}><LogOut size={20} /></button></nav>
    {createOpen && <CreatePostModal user={profile} onClose={() => setCreateOpen(false)} onCreate={social.addPost} />}
  </div>
}
