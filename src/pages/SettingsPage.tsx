import { useState, type FormEvent } from 'react'
import { Bell, Bookmark, Compass, House, LogOut, MessageCircle, Plus, Search, Settings, Trash2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import CreatePostModal from '../components/CreatePostModal'
import { useAuth } from '../context/AuthContext'
import { useSocial } from '../context/SocialContext'
import { accountToPerson } from '../profileUtils'

const usernamePattern = /^[a-zA-Z0-9._]{3,24}$/
const passwordPattern = /(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}/

export default function SettingsPage() {
  const { user, logout, updateProfile, changePassword, deleteAccount } = useAuth()
  const social = useSocial()
  const navigate = useNavigate()
  const profile = accountToPerson(user!)
  const [fullName, setFullName] = useState(user!.fullName)
  const [username, setUsername] = useState(user!.username)
  const [accountMessage, setAccountMessage] = useState('')
  const [accountError, setAccountError] = useState('')
  const [privacyError, setPrivacyError] = useState('')
  const [privacyMessage, setPrivacyMessage] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordMessage, setPasswordMessage] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [savingPreference, setSavingPreference] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)

  const saveAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setAccountError('')
    setAccountMessage('')
    if (!fullName.trim() || !username.trim()) { setAccountError('Full name and username are required.'); return }
    if (!usernamePattern.test(username.trim())) { setAccountError('Username must be 3–24 characters using letters, numbers, dots or underscores.'); return }
    const error = await updateProfile({ fullName: fullName.trim(), username: username.trim(), bio: user!.bio ?? '', avatar: user!.avatar ?? '' })
    if (error) setAccountError(error)
    else {
      social.updatePosts((posts) => posts.map((post) => post.user.id === user!.id ? { ...post, user: { ...post.user, name: fullName.trim(), username: username.trim() } } : post))
      setAccountMessage('Account details saved.')
    }
  }

  const savePrivacy = async (isPrivate: boolean) => {
    setPrivacyError('')
    setPrivacyMessage('')
    setSavingPreference(true)
    const error = await social.updatePreferences({ privateAccount: isPrivate })
    setSavingPreference(false)
    if (error) setPrivacyError(error)
    else setPrivacyMessage('Privacy setting saved.')
  }

  const savePreference = async (updates: Parameters<typeof social.updatePreferences>[0], label: string) => {
    setPrivacyError('')
    setPrivacyMessage('')
    setSavingPreference(true)
    const error = await social.updatePreferences(updates)
    setSavingPreference(false)
    if (error) setPrivacyError(error)
    else setPrivacyMessage(`${label} saved.`)
  }

  const savePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (savingPassword) return
    setPasswordError('')
    setPasswordMessage('')
    if (!currentPassword || !newPassword || !confirmPassword) { setPasswordError('Complete all password fields.'); return }
    if (!passwordPattern.test(newPassword)) { setPasswordError('Use at least 8 characters with an uppercase letter, a lowercase letter and a number.'); return }
    if (newPassword !== confirmPassword) { setPasswordError('Your new passwords do not match.'); return }
    setSavingPassword(true)
    try {
      const error = await changePassword(currentPassword, newPassword)
      if (error) setPasswordError(error)
      else { setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setPasswordMessage('Password updated.') }
    } finally {
      setSavingPassword(false)
    }
  }

  const handleDeleteAccount = async () => {
    if (deleting) return
    if (!deletePassword) { setDeleteError('Enter your password to confirm deletion.'); return }
    setDeleting(true)
    setDeleteError('')
    try {
      const error = await deleteAccount(deletePassword)
      if (error) { setDeleteError(error); return }
      navigate('/register', { replace: true })
    } finally {
      setDeleting(false)
    }
  }

  const handleLogout = () => { logout(); navigate('/login', { replace: true }) }

  return <div className="app-shell settings-shell">
    <Sidebar onCreate={() => setCreateOpen(true)} user={profile} onLogout={handleLogout} />
    <main className="settings-page">
      <header className="settings-page-heading"><h1>Settings</h1><p>Manage your account and preferences.</p></header>
      <section className="settings-card"><header><h2>Account</h2><p>Your profile details are used across Socialy.</p></header><form className="settings-form" onSubmit={saveAccount}>
        <label>Full name<input autoComplete="name" maxLength={60} value={fullName} onChange={(event) => { setFullName(event.target.value); setAccountError(''); setAccountMessage('') }} /></label>
        <label>Username<input autoComplete="username" maxLength={24} autoCapitalize="none" value={username} onChange={(event) => { setUsername(event.target.value); setAccountError(''); setAccountMessage('') }} /></label>
        <label>Email<input value={user!.email} readOnly aria-readonly="true" /></label>
        {accountError && <p className="settings-error" role="alert">{accountError}</p>}{accountMessage && <p className="settings-success" role="status">{accountMessage}</p>}
        <button className="settings-primary" type="submit">Save account details</button>
      </form></section>

      <section className="settings-card"><header><h2>Password</h2><p>Update your account password.</p></header><form className="settings-form" onSubmit={(event) => { void savePassword(event) }}>
        <label>Current password<input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => { setCurrentPassword(event.target.value); setPasswordError(''); setPasswordMessage('') }} /></label>
        <label>New password<input type="password" autoComplete="new-password" value={newPassword} onChange={(event) => { setNewPassword(event.target.value); setPasswordError(''); setPasswordMessage('') }} /></label>
        <label>Confirm new password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); setPasswordError(''); setPasswordMessage('') }} /></label>
        <small className="settings-hint">Use 8+ characters with uppercase, lowercase and a number.</small>
        {passwordError && <p className="settings-error" role="alert">{passwordError}</p>}{passwordMessage && <p className="settings-success" role="status">{passwordMessage}</p>}
        <button className="settings-primary" type="submit" disabled={savingPassword}>{savingPassword ? 'Updating…' : 'Update password'}</button>
      </form></section>

      <section className="settings-card"><header><h2>Privacy</h2><p>Choose who can see and contact you.</p></header><div className="settings-options">
        <label className="settings-switch-row"><span><strong>Private account</strong><small>Only you and people who follow you can see your posts.</small></span><input type="checkbox" disabled={savingPreference} checked={user!.isPrivate} onChange={(event) => { void savePrivacy(event.target.checked) }} /></label>
        {privacyError && <p className="settings-error" role="alert">{privacyError}</p>}{privacyMessage && <p className="settings-success" role="status">{privacyMessage}</p>}
        <label className="settings-select-row"><span><strong>Who can message you</strong><small>Controls starting and continuing direct conversations.</small></span><select disabled={savingPreference} value={social.preferences.whoCanMessage} onChange={(event) => { void savePreference({ whoCanMessage: event.target.value as typeof social.preferences.whoCanMessage }, 'Messaging privacy') }}><option value="everyone">Everyone</option><option value="following">People you follow</option><option value="nobody">Nobody</option></select></label>
        <label className="settings-select-row"><span><strong>Who can see your activity status</strong><small>Controls the “Active now” indicator in profiles and messages. Activity expires after five minutes.</small></span><select disabled={savingPreference} value={social.preferences.activityVisibility} onChange={(event) => { void savePreference({ activityVisibility: event.target.value as typeof social.preferences.activityVisibility }, 'Activity visibility') }}><option value="everyone">Everyone</option><option value="following">People you follow</option><option value="nobody">Nobody</option></select></label>
      </div></section>

      <section className="settings-card"><header><h2>Notification preferences</h2><p>Choose which new activity creates an inbox notification.</p></header><div className="settings-options">
        <label className="settings-switch-row"><span><strong>Likes</strong><small>When someone likes one of your posts.</small></span><input type="checkbox" disabled={savingPreference} checked={social.preferences.notifyLikes} onChange={(event) => { void savePreference({ notifyLikes: event.target.checked }, 'Notification preference') }} /></label>
        <label className="settings-switch-row"><span><strong>Comments</strong><small>When someone comments on one of your posts.</small></span><input type="checkbox" disabled={savingPreference} checked={social.preferences.notifyComments} onChange={(event) => { void savePreference({ notifyComments: event.target.checked }, 'Notification preference') }} /></label>
        <label className="settings-switch-row"><span><strong>Follows</strong><small>When someone follows your account.</small></span><input type="checkbox" disabled={savingPreference} checked={social.preferences.notifyFollows} onChange={(event) => { void savePreference({ notifyFollows: event.target.checked }, 'Notification preference') }} /></label>
      </div></section>

      <section className="settings-card"><header><h2>Appearance</h2><p>Theme preference is saved for this account.</p></header><div className="theme-options"><label className={social.preferences.theme === 'light' ? 'theme-option-selected' : ''}><input type="radio" name="theme" value="light" disabled={savingPreference} checked={social.preferences.theme === 'light'} onChange={() => { void savePreference({ theme: 'light' }, 'Theme preference') }} /><span>Light</span></label><label className={social.preferences.theme === 'dark' ? 'theme-option-selected' : ''}><input type="radio" name="theme" value="dark" disabled={savingPreference} checked={social.preferences.theme === 'dark'} onChange={() => { void savePreference({ theme: 'dark' }, 'Theme preference') }} /><span>Dark</span></label></div></section>

      <section className="settings-card settings-account-actions"><header><h2>Account management</h2><p>Log out or permanently delete your account.</p></header><div className="settings-action-buttons"><button className="settings-secondary" onClick={handleLogout}><LogOut size={16} /> Log out</button><button className="settings-danger" onClick={() => { setDeleteOpen(true); setDeleteConfirmation(''); setDeletePassword(''); setDeleteError('') }}><Trash2 size={16} /> Delete account</button></div></section>
      {deleteOpen && <div className="settings-confirm-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !deleting) setDeleteOpen(false) }}><section className="settings-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-account-heading"><h2 id="delete-account-heading">Delete this account?</h2><p>This permanently deletes your account, posts, stories, saved posts, and messages. Type <strong>DELETE</strong> and enter your password to confirm.</p>{deleteError && <p className="settings-error" role="alert">{deleteError}</p>}<input aria-label="Type DELETE to confirm" placeholder="Type DELETE" value={deleteConfirmation} onChange={(event) => { setDeleteConfirmation(event.target.value); setDeleteError('') }} /><input type="password" aria-label="Confirm your password" placeholder="Enter your password" value={deletePassword} onChange={(event) => { setDeletePassword(event.target.value); setDeleteError('') }} /><footer><button className="settings-secondary" disabled={deleting} onClick={() => setDeleteOpen(false)}>Cancel</button><button className="settings-danger" disabled={deleteConfirmation !== 'DELETE' || !deletePassword || deleting} onClick={() => { void handleDeleteAccount() }}>{deleting ? 'Deleting…' : 'Delete account'}</button></footer></section></div>}
    </main>
    <nav className="mobile-nav" aria-label="Mobile navigation"><Link to="/"><House size={23} /></Link><Link to="/explore" aria-label="Explore"><Compass size={23} /></Link><Link to="/explore" aria-label="Search"><Search size={23} /></Link><button aria-label="Create" onClick={() => setCreateOpen(true)}><Plus size={24} /></button><Link to="/messages" aria-label={`Messages${social.unreadMessageCount ? `, ${social.unreadMessageCount} unread` : ''}`} className="mobile-message-link"><MessageCircle size={23} />{social.unreadMessageCount > 0 && <span className="notification-badge">{social.unreadMessageCount > 99 ? '99+' : social.unreadMessageCount}</span>}</Link><Link to="/saved" aria-label="Saved posts"><Bookmark size={23} /></Link><Link to="/notifications" aria-label={`Notifications${social.unreadNotificationCount ? `, ${social.unreadNotificationCount} unread` : ''}`} className="mobile-notification-link"><Bell size={23} />{social.unreadNotificationCount > 0 && <span className="notification-badge">{social.unreadNotificationCount}</span>}</Link><Link to="/settings" aria-label="Settings" className="mobile-active"><Settings size={23} /></Link><Link aria-label="Profile" className="mobile-profile" to={`/profile/${encodeURIComponent(profile.username)}`}><img className="mobile-avatar" src={profile.avatar} alt="" /></Link><button className="mobile-logout" aria-label="Log out" onClick={handleLogout}><LogOut size={20} /></button></nav>
    {createOpen && <CreatePostModal user={profile} onClose={() => setCreateOpen(false)} onCreate={social.addPost} />}
  </div>
}
