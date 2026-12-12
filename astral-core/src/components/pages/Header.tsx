import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../db/Supabase'
import '../styles/Header.scss'

interface HeaderProps {
  pageTitle?: string
}

export default function Header({ pageTitle }: HeaderProps) {
  const [session, setSession] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setLoading(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })

    return () => {
      listener.subscription.unsubscribe()
    }
  }, [])

  const handleLogin = async (provider: 'discord' | 'google') => {
    await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: window.location.origin,
      },
    })
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
  }

  return (
    <header className="app-header">
      <div className="header-left">
        <Link to="/" className="app-logo">Astral Core</Link>
        {pageTitle && <span className="page-title"> / {pageTitle}</span>}
      </div>
      <div className="header-right">
        {loading ? null : session ? (
          <div className="user-info">
            <img
              src={session.user.user_metadata?.avatar_url || session.user.user_metadata?.picture}
              alt="avatar"
              className="user-avatar"
            />
            <span className="user-name">
              {session.user.user_metadata?.full_name ||
                session.user.user_metadata?.name ||
                session.user.email}
            </span>
            <button onClick={handleLogout} className="logout-btn">
              Logout
            </button>
          </div>
        ) : (
          <div className="auth-buttons">
            <button onClick={() => handleLogin('discord')} className="login-btn">
              Login with Discord
            </button>
            <button onClick={() => handleLogin('google')} className="login-btn">
              Login with Google
            </button>
          </div>
        )}
      </div>
    </header>
  )
}