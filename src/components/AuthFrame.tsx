import type { ReactNode } from 'react'
import { Camera, Sparkles } from 'lucide-react'

interface AuthFrameProps {
  children: ReactNode
  footer: ReactNode
  variant?: 'login' | 'compact'
}

export default function AuthFrame({ children, footer, variant = 'login' }: AuthFrameProps) {
  return <main className={`auth-page ${variant === 'compact' ? 'auth-page-compact' : ''}`}>
    <section className="auth-visual" aria-label="Socialy introduction">
      <div className="auth-visual-content">
        <span className="auth-orbit auth-orbit-one" /><span className="auth-orbit auth-orbit-two" />
        <span className="auth-visual-icon"><Camera size={31} /></span>
        <p className="auth-visual-wordmark">socialy</p>
        <h1>Little moments.<br />Closer together.</h1>
        <p className="auth-visual-subtitle">A place to share the everyday and keep up with your favorite people.</p>
        <div className="auth-friends"><div className="auth-friend-avatars"><img src="https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=80&h=80&fit=crop&crop=faces" alt="" /><img src="https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=80&h=80&fit=crop&crop=faces" alt="" /><img src="https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=80&h=80&fit=crop&crop=faces" alt="" /></div><span>Good things happen when we share.</span><Sparkles size={15} /></div>
      </div>
      <span className="auth-visual-footer">A more colorful corner of your day</span>
    </section>
    <section className="auth-content"><div className="auth-form-wrap">{children}{footer}</div><p className="auth-demo-note">Demo authentication only · Don’t use a real password</p></section>
  </main>
}
