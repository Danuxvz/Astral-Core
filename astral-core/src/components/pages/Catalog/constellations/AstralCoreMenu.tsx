import { useEffect, useMemo } from "react"
import { createPortal } from "react-dom"
import type { AstralCore, Module, Perk } from "../../../../types/Types"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { useModuleStore } from "../../../../db/store/ModuleStore"
import { usePerkStore } from "../../../../db/store/PerkStore"
import ModuleIcon from "../../../ui/ModuleIcon"
import ModuleIconOnly from "./ModuleIconOnly"
import Tag from "../../../ui/Tag"
import RichText from "../../../ui/RichText"
import TierDots from "../../../ui/TierDots"
import PersistedDisclosure from "../../../ui/PersistedDisclosure"
import "../../../styles/AstralCoreMenu.scss"

interface AstralCoreMenuProps {
  core: AstralCore
  perks: Perk[]
  onPerkClick: (perk: Perk) => void
  onModuleClick: (module: Module) => void
  onClose: () => void
}

function PerkEntry({
  perk,
  onClick,
}: {
  perk: Perk
  onClick: (perk: Perk) => void
}) {
  return (
    <article className="acm-perk-item">
      <button
        type="button"
        className="acm-perk-trigger"
        onClick={() => onClick(perk)}
      >
        <span className="acm-perk-name">
          {perk.icon && <ModuleIcon icon={perk.icon} alt="" size={24} />}
          <span>{perk.name}</span>
        </span>
        <span className="acm-perk-open" aria-hidden="true">↗</span>
      </button>
      {perk.tags && perk.tags.length > 0 && (
        <span className="acm-perk-tags">
          {perk.tags.map((slug) => (
            <Tag key={slug} slug={slug} nonInteractive />
          ))}
        </span>
      )}
      <div className="acm-perk-description">
        <RichText text={perk.description} />
      </div>
    </article>
  )
}

export default function AstralCoreMenu({
  core,
  perks,
  onPerkClick,
  onModuleClick,
  onClose,
}: AstralCoreMenuProps) {
  const modulesLoaded = useModuleStore((state) => state.loaded)
  const loadModules = useModuleStore((state) => state.load)
  const modulesById = useModuleStore((state) => state.byId)
  const perkLoaded = usePerkStore((state) => state.loaded)
  const loadPerks = usePerkStore((state) => state.load)
  const perksById = usePerkStore((state) => state.byId)
  const catalogById = useCatalogStore((state) => state.catalogById)
  const catalogsLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)

  useEffect(() => {
    if (!modulesLoaded) void loadModules()
    if (!perkLoaded) void loadPerks()
    if (!catalogsLoaded) void loadCatalogs()
  }, [modulesLoaded, loadModules, perkLoaded, loadPerks, catalogsLoaded, loadCatalogs])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const tiers = useMemo(() => {
    const grouped = new Map<number, Perk[]>()
    for (const perk of perks) {
      if (!grouped.has(perk.tier)) grouped.set(perk.tier, [])
      grouped.get(perk.tier)!.push(perk)
    }
    return [...grouped.entries()].sort((a, b) => a[0] - b[0])
  }, [perks])

  const rewardConfig = core.unlock_rewards_config ?? {
    creation_module_ids: [],
    unlock_module_ids: [],
    unlock_perk_id: null,
  }
  const creationModules = (rewardConfig.creation_module_ids ?? [])
    .map((id) => modulesById[id])
    .filter((module): module is Module => Boolean(module))
  const unlockModules = (rewardConfig.unlock_module_ids ?? [])
    .map((id) => modulesById[id])
    .filter((module): module is Module => Boolean(module))
  const unlockPerk = rewardConfig.unlock_perk_id
    ? perksById[rewardConfig.unlock_perk_id]
    : undefined
  const coreCatalog = core.catalog_id ? catalogById[core.catalog_id] ?? null : null
  const hasCreationRewards = creationModules.length > 0
  const hasUnlockRewards =
    unlockModules.length > 0 || Boolean(unlockPerk) || Boolean(core.unlock_rewards?.trim())

  return createPortal(
    <div className="acm-backdrop" onClick={onClose}>
      <div className="acm-body" onClick={(event) => event.stopPropagation()}>
        <header className="acm-header">
          <div className="acm-header-icon">
            {core.icon ? <ModuleIcon icon={core.icon} alt="" size={42} /> : "◆"}
          </div>
          <h2 className="acm-title">{core.name}</h2>
          <button type="button" className="acm-close" onClick={onClose} aria-label="Cerrar">
            ×
          </button>
        </header>

        {core.description && (
          <div className="acm-description">
            <RichText text={core.description} />
          </div>
        )}

        <div className="acm-rewards">
          <h3 className="acm-section-title">Recompensas del Astral Core</h3>

          <PersistedDisclosure
            storageKey={`core:${core.id}:unlock-rewards`}
            title="Al desbloquear este Astral Core"
            className="acm-disclosure"
          >

                       <div className="acm-reward-panel">
              <p className="acm-reward-intro">
                Al elegir este Astral Core como inicial durante el proceso de creación recibes:
              </p>
              {hasCreationRewards ? (
                <div className="acm-reward-group">
                  <div className="acm-reward-modules">
                    {creationModules.map((module) => (
                      <ModuleIconOnly
                        key={module.id}
                        module={module}
                        catalog={coreCatalog}
                        onClick={() => onModuleClick(module)}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <p className="acm-empty-inline">No hay módulos iniciales asignados.</p>
              )}
            </div>
            <div className="acm-reward-panel">
              {unlockModules.length > 0 && (
                <div className="acm-reward-group">
                  <h4>Al desbloquear este Astral Core recibes:</h4>
                  <div className="acm-reward-modules">
                    {unlockModules.map((module) => (
                      <ModuleIconOnly
                        key={module.id}
                        module={module}
                        catalog={coreCatalog}
                        onClick={() => onModuleClick(module)}
                      />
                    ))}
                  </div>
                </div>
              )}
              {unlockPerk && (
                <div className="acm-reward-group">
                  <PerkEntry perk={unlockPerk} onClick={onPerkClick} />
                </div>
              )}
              {core.unlock_rewards?.trim() && (
                <div className="acm-reward-group">
                  <h4>Descripción de recompensas</h4>
                  <div className="acm-unlock"><RichText text={core.unlock_rewards} /></div>
                </div>
              )}
              {!hasUnlockRewards && (
                <p className="acm-empty-inline">No hay recompensas de desbloqueo asignadas.</p>
              )}
            </div>
          </PersistedDisclosure>
        </div>

        <section className="acm-section">
          <h3 className="acm-section-title">Progresión por tier</h3>
          {tiers.length > 0 ? (
            <div className="acm-tiers">
              {tiers.map(([tier, tierPerks]) => {
                const tierBenefits = tierPerks.filter((perk) => perk.perk_type !== "Restricción")
                const tierRestrictions = tierPerks.filter((perk) => perk.perk_type === "Restricción")
                return (
                  <PersistedDisclosure
                    key={tier}
                    storageKey={`core:${core.id}:tier:${tier}`}
                    title={<><TierDots tier={tier} size={8} /><span>Tier {tier}</span></>}
                    className="acm-tier-disclosure"
                    indicator="chevron"
                  >
                    <div className="acm-tier-columns">
                      <section className="acm-tier-column">
                        <h4>Perks</h4>
                        {tierBenefits.length > 0 ? (
                          <div className="acm-perk-list">
                            {tierBenefits.map((perk) => (
                              <PerkEntry key={perk.id} perk={perk} onClick={onPerkClick} />
                            ))}
                          </div>
                        ) : (
                          <p className="acm-empty-inline">Sin perks en este tier.</p>
                        )}
                      </section>
                      <section className="acm-tier-column acm-tier-column--restrictions">
                        <h4>Restricciones</h4>
                        {tierRestrictions.length > 0 ? (
                          <div className="acm-perk-list">
                            {tierRestrictions.map((perk) => (
                              <PerkEntry key={perk.id} perk={perk} onClick={onPerkClick} />
                            ))}
                          </div>
                        ) : (
                          <p className="acm-empty-inline">Sin restricciones en este tier.</p>
                        )}
                      </section>
                    </div>
                  </PersistedDisclosure>
                )
              })}
            </div>
          ) : (
            <p className="acm-empty">Este Astral Core todavía no tiene perks ni restricciones.</p>
          )}
        </section>
      </div>
    </div>,
    document.body
  )
}
