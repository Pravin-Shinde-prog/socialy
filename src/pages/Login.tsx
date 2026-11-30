import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, LockKeyhole } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import AuthFrame from '../components/AuthFrame'
import { useAuth } from '../context/AuthContext'

export default function Login() {
  const { login, sessionError } = useAuth()
  const navigate = useNavigate()
  const [identity, setIdentity] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!identity.trim() || !password) { setError('Enter your email address and password.'); return }
    setSubmitting(true)
    const message = await login(identity, password, remember)
    setSubmitting(false)
    if (message) setError(message)
    else navigate('/', { replace: true })
  }

  return <AuthFrame footer={<div className="auth-switch">New to Socialy? <Link to="/register">Create an account</Link></div>}>
    <div className="auth-card">
      <Link to="/login" className="auth-brand" aria-label="Socialy"><span className="auth-brand-icon"><LockKeyhole size={19} /></span><span>socialy</span></Link>
      <p className="auth-eyebrow">WELCOME BACK</p><h2>Log in to your world.</h2><p className="auth-intro">Pick up right where you left off.</p>
      <form className="auth-form" onSubmit={submit} noValidate>
        <label className="auth-field"><span>Email address</span><input autoComplete="email" type="email" value={identity} onChange={(event) => { setIdentity(event.target.value); setError('') }} placeholder="you@example.com" /></label>
        <label className="auth-field"><span>Password</span><span className="password-wrap"><input autoComplete="current-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => { setPassword(event.target.value); setError('') }} placeholder="Enter your password" /><button type="button" className="password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></span></label>
        <div className="auth-form-options"><label className="remember-option"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /><span>Remember me</span></label><Link to="/forgot-password">Forgot password?</Link></div>
        {(error || sessionError) && <p className="auth-error" role="alert">{error || sessionError}</p>}
        <button className="auth-submit" type="submit" disabled={submitting}>{submitting ? 'Logging in…' : <>Log in <span aria-hidden="true">→</span></>}</button>
      </form>
      <div className="auth-divider"><span />or<span /></div><p className="auth-foot-hint">Your friends are just a moment away.</p>
    </div>
  </AuthFrame>
}
