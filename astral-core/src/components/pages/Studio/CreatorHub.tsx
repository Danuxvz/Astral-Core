import { useEffect } from "react"
import NavCard from "../../ui/NavCard"
import NavGrid from "../../ui/NavGrid"
import { useSession } from "../../../db/useSession"
import { useCreatorStore } from "../../../db/store/CreatorStore"
import { useAdminModeStore } from "../../../db/store/AdminModeStore"
import { CREATOR_NAV } from "./config"
import "../../styles/Catalog.scss"

export default function CreatorHub() {
  const { session, loading: sessionLoading } = useSession()
  const loadUserState = useCreatorStore((s) => s.loadUserState)
  const reset = useCreatorStore((s) => s.reset)
  const counts = useCreatorStore((s) => s.counts)
  const isAuthenticated = useCreatorStore((s) => s.isAuthenticated)
  const isAdmin = useCreatorStore((s) => s.isAdmin)

  const adminMode = useAdminModeStore((s) => s.adminMode)
  const toggleAdminMode = useAdminModeStore((s) => s.toggle)

  useEffect(() => {
    if (!sessionLoading) loadUserState(session, adminMode)
  }, [session, sessionLoading, loadUserState, adminMode])

  // Clean up the store when leaving the hub so stale counts don't linger.
  useEffect(() => {
    return () => reset()
  }, [reset])

  return (
    <main className="catalog-page">
      <header className="catalog-header">
        <h1 className="catalog-title">Creator Studio</h1>
        <p className="catalog-subtitle">
          Design and publish your own content for Astral Core.
        </p>

        {!sessionLoading && isAdmin && (
          <button
            type="button"
            className={`admin-mode-toggle${adminMode ? " is-on" : ""}`}
            onClick={toggleAdminMode}
            title={
              adminMode
                ? "Creando como sistema (admin)"
                : "Creando como usuario normal"
            }
          >
            {adminMode ? "🛡️ Admin Mode: ON" : "👤 Admin Mode: OFF"}
          </button>
        )}
      </header>

      {!sessionLoading && !isAuthenticated && (
        <p className="creator-hub-login-hint">
          Inicia sesión para crear contenido y ver tus estadísticas.
        </p>
      )}

      <section className="catalog-grid-section">
        <NavGrid columns={3} maxWidth={1000}>
          {CREATOR_NAV.map((item) => {
            const count = counts?.[item.type]
            return (
              <NavCard
                key={item.type}
                title={item.title}
                description={item.description}
                color={item.color}
                href={item.href}
                badge={count}
              />
            )
          })}
          {isAdmin && (
            <NavCard
              key="astral-core-admin"
              title="Astral Core Studio"
              description="Manage constellation catalogs, Astral Cores, stat progression, and content links."
              color="#8b78d6"
              href="/studio/astral-core"
              variant="featured"
              badge="ADMIN"
            />
          )}
        </NavGrid>
      </section>
    </main>
  )
}
