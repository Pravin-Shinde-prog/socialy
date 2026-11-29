import { useState, type FormEvent } from 'react'
import { ArrowLeft, Check, Mail } from 'lucide-react'
import { Link } from 'react-router-dom'
import AuthFrame from '../components/AuthFrame'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!emailPattern.test(email.trim())) { setError('Enter a valid email address to continue.'); return }
    setError('')
    setSubmitted(true)
  }

  return <AuthFrame variant="compact" footer={<div className="auth-switch"><Link className="back-to-login" to="/login"><ArrowLeft size={15} /> Back to log in</Link></div>}>
    <div className="auth-card recovery-card">
      <Link to="/login" className="auth-brand" aria-label="Socialy"><span className="auth-brand-icon"><Mail size={19} /></span><span>socialy</span></Link>
      {submitted ? <div className="recovery-success"><span className="success-icon"><Check size={23} /></span><p className="auth-eyebrow">DEMO RECOVERY</p><h2>Request received.</h2><p className="auth-intro">Password recovery is simulated in this demo. No email has been sent. Return to log in to continue.</p><Link className="auth-submit recovery-return" to="/login">Return to log in <span aria-hidden="true">→</span></Link></div> : <><p className="auth-eyebrow">ACCOUNT HELP</p><h2>Let’s get you back in.</h2><p className="auth-intro">Enter the email address associated with your account to continue.</p><form className="auth-form" onSubmit={submit} noValidate><label className="auth-field"><span>Email address</span><input autoComplete="email" type="email" value={email} onChange={(event) => { setEmail(event.target.value); setError('') }} placeholder="you@example.com" /></label>{error && <p className="auth-error" role="alert">{error}</p>}<button className="auth-submit" type="submit">Continue <span aria-hidden="true">→</span></button></form></>}
    </div>
  </AuthFrame>
}
