import { useEffect } from "react"
import { createPortal } from "react-dom"
import type { AstralCore, Perk } from "../../../../types/Types"
import Tag from "../../../ui/Tag"
import RichText from "../../../ui/RichText"
import "../../../styles/AstralCoreMenu.scss"

interface AstralCoreMenuProps {
  core: AstralCore
  perks: Perk[]
  onPerkClick: (perk: Perk) => void
  onClose: () => void
}

export default function AstralCoreMenu({
  core,
  perks,
  onPerkClick,
  onClose,
}: AstralCoreMenuProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  // Group perks by tier (1..N)
  const perksByTier = new Map<number, Perk[]>()
  for (const p of perks) {
    if (!perksByTier.has(p.tier)) perksByTier.set(p.tier, [])
    perksByTier.get(p.tier)!.push(p)
  }
  const tiers = [...perksByTier.keys()].sort((a, b) => a - b)

  return createPortal(
    <div className="acm-backdrop" onClick={onClose}>
      <div className="acm-body" onClick={(e) => e.stopPropagation()}>
        <header className="acm-header">
          <div className="acm-header-icon">
            {core.icon || "◆"}
          </div>
          <h2 className="acm-title">{core.name}</h2>
          <button
            type="button"
            className="acm-close"
            onClick={onClose}
            aria-label="Cerrar"
          >
            ×
          </button>
        </header>

        {core.description && (
          <p className="acm-description">
            <RichText text={core.description} />
          </p>
        )}

        {core.unlock_rewards && (
          <section className="acm-section">
            <h3 className="acm-section-title">Recompensas de desbloqueo</h3>
            <div className="acm-unlock">
              <RichText text={core.unlock_rewards} />
            </div>
          </section>
        )}

        {tiers.length > 0 && (
          <section className="acm-section">
            <h3 className="acm-section-title">Perks por tier</h3>
            <div className="acm-tiers">
              {tiers.map((tier) => (
                <div key={tier} className="acm-tier">
                  <div className="acm-tier-label">Tier {tier}</div>
                  <div className="acm-perk-list">
                    {perksByTier.get(tier)!.map((perk) => (
                      <button
                        key={perk.id}
                        type="button"
                        className="acm-perk-item"
                        onClick={() => onPerkClick(perk)}
                      >
                        <span className="acm-perk-name">
                          {perk.icon && (
                            <span className="acm-perk-icon">{perk.icon}</span>
                          )}
                          {perk.name}
                        </span>
                        {perk.tags && perk.tags.length > 0 && (
                          <span className="acm-perk-tags">
                            {perk.tags.slice(0, 3).map((slug) => (
                              <Tag key={slug} slug={slug} nonInteractive />
                            ))}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {tiers.length === 0 && (
          <p className="acm-empty">
            Este astral core todavía no tiene perks.
          </p>
        )}
      </div>
    </div>,
    document.body
  )
}