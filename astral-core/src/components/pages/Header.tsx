import { useEffect, useState, Fragment } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { supabase } from '../../db/Supabase'
import '../styles/Header.scss'

interface Breadcrumb {
  label: string
  href?: string
}

/** Labels for top-level routes that differ from a simple capitalize(). */
const TOP_LEVEL_LABELS: Record<string, string> = {
  characters: 'Character Manager',
  studio: 'Creator Studio',
  rules: 'Rules',
}

const CATALOG_SEGMENT_LABELS: Record<string, string> = {
  constellations: 'Constellations',
  modules: 'Modules',
  skills: 'Skills',
  perks: 'Perks',
  items: 'Items',
  jobs: 'Jobs',
  characters: 'Characters',
}

/** `/studio/:type/new` → human-readable type label. */
const STUDIO_SEGMENT_LABELS: Record<string, string> = {
  module: 'Modules',
  skill: 'Skills',
  perk: 'Perks',
  item: 'Items',
  job: 'Jobs',
  tag: 'Tags',
  astral_core: 'Astral Cores',
  character: 'Characters',
  npc: 'NPC Studio',
  'astral-core': 'Astral Core Studio',
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function getBreadcrumbs(pathname: string): Breadcrumb[] {
  if (pathname === '/') return []

  const parts = pathname.split('/').filter(Boolean)

  // ── Catalog tree ────────────────────────────────────────────
  if (parts[0] === 'catalogs') {
    const out: Breadcrumb[] = [{ label: 'Catalogs', href: '/catalogs' }]
    if (parts.length > 1) {
      const sub = parts[1]
      const label = CATALOG_SEGMENT_LABELS[sub] ?? capitalize(sub)
      out.push({ label, href: `/catalogs/${sub}` })
    }
    return out
  }

  // ── Creator Studio tree ─────────────────────────────────────
  if (parts[0] === 'studio') {
    const out: Breadcrumb[] = [
      { label: 'Creator Studio', href: '/studio' },
    ]
    if (parts.length >= 2) {
      const typeSeg = parts[1]
      const typeLabel =
        STUDIO_SEGMENT_LABELS[typeSeg] ?? capitalize(typeSeg)
      // No /studio/modules list page yet — render as text, not a link.
      out.push({ label: typeLabel })

      if (parts.length >= 3 && parts[2] === 'new') {
        out.push({ label: 'New' })
      }
    }
    return out
  }

  // ── Dev routes — single non-clickable label ─────────────────
  if (parts[0] === 'dev') {
    return [{ label: `Dev / ${capitalize(parts[1] ?? '')}` }]
  }

  // ── Top-level pages ─────────────────────────────────────────
  const top = parts[0]
  return [
    {
      label: TOP_LEVEL_LABELS[top] ?? capitalize(top),
      href: `/${top}`,
    },
  ]
}

export default function Header() {
  const { pathname } = useLocation()
  const [session, setSession] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  const breadcrumbs = getBreadcrumbs(pathname)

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

        {breadcrumbs.length > 0 && (
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            {breadcrumbs.map((crumb, i) => {
              const isCurrent = i === breadcrumbs.length - 1
              const isLink = !isCurrent && !!crumb.href

              return (
                <Fragment key={`${crumb.label}-${i}`}>
                  <span className="breadcrumb-separator" aria-hidden="true">
                    /
                  </span>
                  {isLink ? (
                    <Link to={crumb.href!} className="page-title-link">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span
                      className="page-title"
                      aria-current={isCurrent ? 'page' : undefined}
                    >
                      {crumb.label}
                    </span>
                  )}
                </Fragment>
              )
            })}
          </nav>
        )}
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
