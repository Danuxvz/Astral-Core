import { useEffect, useMemo, type KeyboardEvent as ReactKeyboardEvent } from "react"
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
  /** When supplied, ownership and earning controls are shown in the Laboratory. */
  ownedPerkIds?: string[]
  /** Catalog-scoped module keys: `${catalogId}::${moduleId}`. */
  ownedModuleIds?: string[]
  isClassUnlocked?: boolean
  classPrice?: number | null
  cgBalance?: number
  classBusy?: boolean
  onUnlockClass?: (core: AstralCore) => void
  initialAstralCoreId?: string | null
  levelsUsed?: number
  totalLevels?: number
  busyPerkId?: string | null
  onPurchasePerk?: (perk: Perk, core: AstralCore) => void
}

function PerkEntry({
  perk,
  onClick,
  showOwnership = false,
  isOwned = false,
  onPurchase,
  purchaseDisabled = false,
  purchaseLabel = "",
  purchaseBusy = false,
}: {
  perk: Perk
  onClick: (perk: Perk) => void
  showOwnership?: boolean
  isOwned?: boolean
  onPurchase?: (perk: Perk) => void
  purchaseDisabled?: boolean
  purchaseLabel?: string
  purchaseBusy?: boolean
}) {
  const isDisabled = showOwnership && (purchaseDisabled || purchaseBusy || !onPurchase)

  const activate = () => {
    if (isDisabled) return
    if (showOwnership && onPurchase) onPurchase(perk)
    else onClick(perk)
  }

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return
    event.preventDefault()
    activate()
  }

  return (
    <div
      className={`acm-perk-item${showOwnership ? (isOwned ? " is-owned" : " is-unowned") : ""}${isDisabled ? " is-disabled" : ""}`}
      role="button"
      tabIndex={isDisabled ? -1 : 0}
      aria-pressed={showOwnership ? isOwned : undefined}
      aria-disabled={showOwnership ? isDisabled : undefined}
      aria-label={showOwnership
        ? `${perk.name}, ${purchaseLabel || (isOwned ? "earned; activate to remove" : "not earned")}`
        : `Inspect ${perk.name}`}
      onClick={activate}
      onKeyDown={handleKeyDown}
    >
      <span className="acm-perk-trigger">
        <span className="acm-perk-name">
          {perk.icon && <ModuleIcon icon={perk.icon} alt="" size={24} />}
          <span>{perk.name}</span>
        </span>
        <span className="acm-perk-open" aria-hidden="true">
          {showOwnership && isOwned ? "✓" : showOwnership ? "＋" : "↗"}
        </span>
      </span>
      {perk.tags && perk.tags.length > 0 && (
        <span className="acm-perk-tags">
          {perk.tags.map((slug) => <Tag key={slug} slug={slug} nonInteractive />)}
        </span>
      )}
      <span className="acm-perk-description">
        <RichText text={perk.description} />
      </span>
      {showOwnership && (
        <span className={`acm-perk-status${isOwned ? " is-earned" : ""}`}>
          {purchaseBusy ? "Saving…" : purchaseLabel}
        </span>
      )}
    </div>
  )
}

export default function AstralCoreMenu({
  core,
  perks,
  onPerkClick,
  onModuleClick,
  onClose,
  ownedPerkIds,
  ownedModuleIds,
  isClassUnlocked = false,
  classPrice = null,
  cgBalance = 0,
  classBusy = false,
  onUnlockClass,
  initialAstralCoreId,
  levelsUsed = 0,
  totalLevels = 0,
  busyPerkId = null,
  onPurchasePerk,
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
  const showOwnership = ownedPerkIds !== undefined
  const ownedPerkSet = useMemo(() => new Set(ownedPerkIds ?? []), [ownedPerkIds])
  const ownedModuleSet = useMemo(() => new Set(ownedModuleIds ?? []), [ownedModuleIds])
  const classLocked = showOwnership && !isClassUnlocked
  const showCreationRewards = !showOwnership || initialAstralCoreId === core.id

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

  const rewardConfig = core.unlock_rewards_config ?? {
    creation_module_ids: [],
    unlock_module_ids: [],
    unlock_perk_id: null,
  }
  const unlockRewardPerkId = rewardConfig.unlock_perk_id ?? null

  const tiers = useMemo(() => {
    const grouped = new Map<number, Perk[]>()
    for (const perk of perks) {
      // The configured unlock perk is granted with the class, not earned again
      // through the tier progression list, regardless of its configured tier.
      if (perk.id === unlockRewardPerkId) continue
      if (!grouped.has(perk.tier)) grouped.set(perk.tier, [])
      grouped.get(perk.tier)!.push(perk)
    }
    return [...grouped.entries()].sort((a, b) => a[0] - b[0])
  }, [perks, unlockRewardPerkId])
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
  const hasCreationRewards = showCreationRewards && creationModules.length > 0
  const hasUnlockRewards = unlockModules.length > 0 || Boolean(unlockPerk) || Boolean(core.unlock_rewards?.trim())

  const renderPerk = (perk: Perk) => {
    const owned = ownedPerkSet.has(perk.id)
    const isAutomaticUnlockReward = perk.id === unlockRewardPerkId
    const needsClass = perk.perk_type !== "Restricción"
    const canAffordLevels = levelsUsed + perk.tier <= totalLevels
    const busy = busyPerkId === perk.id
    const canToggle = !isAutomaticUnlockReward && (owned || (canAffordLevels && (!needsClass || isClassUnlocked)))
    const label = isAutomaticUnlockReward
      ? owned
        ? "Granted by class unlock · cannot be removed separately"
        : "Granted when the class is unlocked"
      : owned
        ? "Earned · click to remove"
        : needsClass && !isClassUnlocked
          ? "Unlock class first"
          : !canAffordLevels
            ? `Need ${perk.tier} levels`
            : `Earn · ${perk.tier} levels`

    return (
      <PerkEntry
        key={perk.id}
        perk={perk}
        onClick={onPerkClick}
        showOwnership={showOwnership}
        isOwned={owned}
        onPurchase={onPurchasePerk ? (item) => onPurchasePerk(item, core) : undefined}
        purchaseDisabled={!canToggle}
        purchaseLabel={label}
        purchaseBusy={busy}
      />
    )
  }

  return createPortal(
    <div className="acm-backdrop" onClick={onClose}>
      <div className={`acm-body${classLocked ? " is-class-locked" : ""}`} onClick={(event) => event.stopPropagation()}>
        <header className="acm-header">
          <div className="acm-header-icon">
            {core.icon ? <ModuleIcon icon={core.icon} alt="" size={42} /> : "◆"}
          </div>
          <h2 className="acm-title">{core.name}</h2>
          <button type="button" className="acm-close" onClick={onClose} aria-label="Close">×</button>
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
            title="Ver recompensas"
            className="acm-disclosure"
          >
            {showCreationRewards && (
              <div className="acm-reward-panel">
                <div className="acm-reward-content">
                  <p className="acm-reward-intro">
                    Al elegir este Astral Core como inicial durante la creación recibes:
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
                    <p className="acm-empty-inline">No starting modules are assigned.</p>
                  )}
                </div>
              </div>
            )}

            <div className="acm-reward-panel">
              <div className="acm-reward-content">
                <div className="acm-reward-group">
                  <h4>Recompensas al desbloquear</h4>
                  {unlockModules.length > 0 && (
                    <div className="acm-reward-modules">
                      {unlockModules.map((module) => (
                        <ModuleIconOnly
                          key={module.id}
                          module={module}
                          catalog={coreCatalog}
                          selected={showOwnership && ownedModuleSet.has(`${core.catalog_id}::${module.id}`)}
                          dimmed={showOwnership && !ownedModuleSet.has(`${core.catalog_id}::${module.id}`)}
                          onClick={() => onModuleClick(module)}
                        />
                      ))}
                    </div>
                  )}
                  {unlockPerk && (
                    <div className="acm-reward-group">
                      {renderPerk(unlockPerk)}
                    </div>
                  )}
                  {core.unlock_rewards?.trim() && (
                    <div className="acm-unlock"><RichText text={core.unlock_rewards} /></div>
                  )}
                  {!hasUnlockRewards && (
                    <p className="acm-empty-inline">No unlock rewards are assigned.</p>
                  )}
                </div>
              </div>

              {showOwnership && (
                <div className={`laboratory-class-unlock${isClassUnlocked ? " is-unlocked" : ""}`}>
                  <div className="laboratory-class-unlock-copy">
                    <strong>{isClassUnlocked ? "Class unlocked" : "Unlock this class"}</strong>
                    <small>{isClassUnlocked ? "Its perks and restrictions are available." : "Unlocking costs 5 base CG, adjusted by alignment."}</small>
                  </div>
                  {isClassUnlocked ? (
                    <span className="laboratory-class-status">✓ Unlocked</span>
                  ) : (
                    <button
                      type="button"
                      className="laboratory-class-unlock-button"
                      disabled={!onUnlockClass || classBusy || classPrice === null || cgBalance < (classPrice ?? 0)}
                      onClick={() => onUnlockClass?.(core)}
                    >
                      {classBusy ? "Saving…" : `Unlock · ${classPrice ?? "—"} CG`}
                    </button>
                  )}
                </div>
              )}
            </div>
          </PersistedDisclosure>
        </div>

        <section className="acm-section">
          <h3 className="acm-section-title">Progresión por tier</h3>
          {showOwnership && (
            <div className="laboratory-level-budget" aria-label="Levels used and total levels">
              Levels <strong>{levelsUsed}/{totalLevels}</strong>
            </div>
          )}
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
                      <section className="acm-tier-column acm-tier-column--perks">
                        <h4>Perks</h4>
                        {tierBenefits.length > 0 ? (
                          <div className="acm-perk-list">{tierBenefits.map(renderPerk)}</div>
                        ) : (
                          <p className="acm-empty-inline">Sin perks en este tier.</p>
                        )}
                      </section>
                      <section className="acm-tier-column acm-tier-column--restrictions">
                        <h4>Restricciones</h4>
                        {tierRestrictions.length > 0 ? (
                          <div className="acm-perk-list">{tierRestrictions.map(renderPerk)}</div>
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
    document.body,
  )
}
