import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, UserRoundPlus } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import AuthFrame from '../components/AuthFrame'
import { useAuth } from '../context/AuthContext'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const usernamePattern = /^[a-zA-Z0-9._]{3,24}$/

export default function Register() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (![fullName, username, email, password, confirmPassword].every((value) => value.trim())) { setError('Please complete every field.'); return }
    if (!emailPattern.test(email.trim())) { setError('Enter a valid email address.'); return }
    if (!usernamePattern.test(username.trim())) { setError('Username must be 3–24 characters using letters, numbers, dots or underscores.'); return }
    if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}/.test(password)) { setError('Use at least 8 characters with an uppercase letter, a lowercase letter and a number.'); return }
    if (password !== confirmPassword) { setError('Your passwords do not match.'); return }
    setSubmitting(true)
    const message = await register({ fullName: fullName.trim(), username: username.trim(), email: email.trim(), password })
    setSubmitting(false)
    if (message) setError(message)
    else navigate('/', { replace: true })
  }

  return <AuthFrame variant="compact" footer={<div className="auth-switch">Already have an account? <Link to="/login">Log in</Link></div>}>
    <div className="auth-card register-card">
      <Link to="/register" className="auth-brand" aria-label="Socialy"><span className="auth-brand-icon"><UserRoundPlus size={19} /></span><span>socialy</span></Link>
      <p className="auth-eyebrow">MAKE YOURSELF AT HOME</p><h2>Join your people.</h2><p className="auth-intro">Create an account and make your everyday a little more social.</p>
      <form className="auth-form" onSubmit={submit} noValidate>
        <label className="auth-field"><span>Full name</span><input autoComplete="name" value={fullName} onChange={(event) => { setFullName(event.target.value); setError('') }} placeholder="Your name" /></label>
        <label className="auth-field"><span>Username</span><input autoComplete="username" value={username} onChange={(event) => { setUsername(event.target.value); setError('') }} placeholder="Choose a username" /></label>
        <label className="auth-field"><span>Email address</span><input autoComplete="email" type="email" value={email} onChange={(event) => { setEmail(event.target.value); setError('') }} placeholder="you@example.com" /></label>
        <label className="auth-field"><span>Password</span><span className="password-wrap"><input autoComplete="new-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => { setPassword(event.target.value); setError('') }} placeholder="At least 8 characters" /><button type="button" className="password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></span></label>
        <label className="auth-field"><span>Confirm password</span><span className="password-wrap"><input autoComplete="new-password" type={showConfirm ? 'text' : 'password'} value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); setError('') }} placeholder="Type your password again" /><button type="button" className="password-toggle" aria-label={showConfirm ? 'Hide confirmation' : 'Show confirmation'} onClick={() => setShowConfirm(!showConfirm)}>{showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}</button></span></label>
        <p className="password-hint">Use 8+ characters with uppercase, lowercase and a number.</p>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="auth-submit" type="submit" disabled={submitting}>{submitting ? 'Creating account…' : <>Create account <span aria-hidden="true">→</span></>}</button>
      </form>
    </div>
  </AuthFrame>
}
