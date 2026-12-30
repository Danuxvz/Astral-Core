import { useEffect, useState } from "react"
import type { Perk, StatKey, SkillWithModules } from "../../../../types/Types"
import type { PublishedCharacterSummary } from "../../../../services/CharacterPublishingService"
import { fetchPublishedCharacterPerks } from "../../../../services/PublishedCharacterPerkService"
import StatDie from "../../../ui/StatDie"
import SkillCard from "../skills/SkillCard"
import SkillDetailView from "../skills/SkillDetailView"
import PerkItemCard from "../perks/PerkItemCard"
import PerkDetail from "../perks/PerkDetail"
import ContentDetailModal from "../../../ui/ContentDetailModal"
import RichText from "../../../ui/RichText"
import "../../../styles/DetailPanel.scss"
import "../../../styles/PublishedCharacters.scss"

interface Props {
  item: PublishedCharacterSummary
  onImport?: () => void
  importDisabled?: boolean
  importBusy?: boolean
}

const PRIMARY_STATS: Array<{ key: StatKey; valueKey: keyof PublishedCharacterSummary["primary"] }> = [
  { key: "mig", valueKey: "mig_dice" },
  { key: "dex", valueKey: "dex_dice" },
  { key: "wlp", valueKey: "wlp_dice" },
  { key: "int", valueKey: "int_dice" },
  { key: "stl", valueKey: "stl_dice" },
]

function DetailList({ title, values }: { title: string; values: string[] }) {
  if (!values.length) return null
  return (
    <section className="published-character-detail-section">
      <h3 className="skill-detail-section-title">{title}</h3>
      <div className="published-character-detail-list">
        {values.map((value, index) => <div className="published-character-detail-list-item" key={`${title}-${index}`}>{value}</div>)}
      </div>
    </section>
  )
}

function PublishedSkillDetail({ item }: { item: SkillWithModules }) {
  return <SkillDetailView item={item} initiallyDetailed />
}

function PublishedPerkDetail({ item }: { item: Perk }) {
  return <PerkDetail item={item} />
}

export default function PublishedCharacterDetailView({ item, onImport, importDisabled = false, importBusy = false }: Props) {
  const [selectedSkill, setSelectedSkill] = useState<SkillWithModules | null>(null)
  const [selectedPerk, setSelectedPerk] = useState<Perk | null>(null)
  const [perkDetails, setPerkDetails] = useState<Perk[]>([])

  useEffect(() => {
    let active = true
    setSelectedSkill(null)
    setSelectedPerk(null)
    setPerkDetails([])
    void fetchPublishedCharacterPerks(item.id)
      .then((rows) => { if (active) setPerkDetails(rows) })
      .catch((error) => {
        console.warn("Could not load character perk details", error)
        if (active) setPerkDetails([])
      })
    return () => { active = false }
  }, [item.id])

  return (
    <article className="module-detail published-character-detail">
      <header className="module-detail-header published-character-detail-header">
        {item.image_url ? (
          <img className="published-character-detail-portrait" src={item.image_url} alt={`${item.name} portrait`} />
        ) : null}
        <div className="published-character-detail-heading">
          <h2 className="module-detail-name">{item.name}</h2>
          {item.tags.length > 0 && (
            <div className="module-detail-subheader-tags published-character-detail-tags">
              {item.tags.map((tag) => <span className="published-character-detail-tag" key={tag}>{tag}</span>)}
            </div>
          )}
        </div>
      </header>

      <section className="published-character-detail-section">
        <h3 className="skill-detail-section-title">Stats</h3>
        {(item.resources.hpMaximum > 0 || item.resources.epMaximum > 0) && (
          <div className="published-character-detail-resources">
            {item.resources.hpMaximum > 0 && <div className="character-catalog-resource character-catalog-resource--hp"><div className="character-catalog-resource-heading"><strong>HP</strong><span>{item.resources.hpCurrent} / {item.resources.hpMaximum}</span></div><div className="character-catalog-resource-track"><span style={{ width: `${Math.max(0, Math.min(100, item.resources.hpCurrent / item.resources.hpMaximum * 100))}%` }} /></div></div>}
            {item.resources.epMaximum > 0 && <div className="character-catalog-resource character-catalog-resource--ep"><div className="character-catalog-resource-heading"><strong>EP</strong><span>{item.resources.epCurrent} / {item.resources.epMaximum}</span></div><div className="character-catalog-resource-track"><span style={{ width: `${Math.max(0, Math.min(100, item.resources.epCurrent / item.resources.epMaximum * 100))}%` }} /></div></div>}
          </div>
        )}
        <div className="published-character-detail-primary">
          {PRIMARY_STATS.map(({ key, valueKey }) => (
            <div className="published-character-detail-primary-box" key={key}>
              <StatDie stat={key} size={36} />
              <strong>d{item.primary[valueKey]}</strong>
            </div>
          ))}
        </div>
        {item.secondary.filter((stat) => item.character_kind !== "npc" || String(stat.value ?? "").trim().length > 0).length > 0 && (
          <div className="published-character-detail-secondary">
            {item.secondary.filter((stat) => item.character_kind !== "npc" || String(stat.value ?? "").trim().length > 0).map((stat) => (
              <div className="published-character-detail-secondary-box" key={stat.id}>
                <strong>{String(stat.value)}</strong>
                <span>{stat.label}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {perkDetails.length > 0 ? (
        <section className="published-character-detail-section">
          <h3 className="skill-detail-section-title">Perks</h3>
          <div className="published-character-detail-skills">
            {perkDetails.map((perk) => <PerkItemCard key={perk.id} item={perk} selected={false} onClick={() => setSelectedPerk(perk)} />)}
          </div>
        </section>
      ) : <DetailList title="Perks" values={item.perks} />}

      {item.skillDetails.length > 0 ? (
        <section className="published-character-detail-section">
          <h3 className="skill-detail-section-title">Skills</h3>
          <div className="published-character-detail-skills">
            {item.skillDetails.map((skill, index) => <SkillCard key={`${skill.id}-${index}`} item={skill} selected={false} compact onClick={() => setSelectedSkill(skill)} />)}
          </div>
        </section>
      ) : <DetailList title="Skills" values={item.skills} />}
      <DetailList title="Items" values={item.equipment} />

      {item.description && (
        <section className="published-character-detail-section published-character-detail-description-section">
          <h3 className="skill-detail-section-title">Description</h3>
          <div className="published-character-detail-description"><RichText text={item.description} /></div>
        </section>
      )}

      {onImport && (
        <footer className="published-character-detail-actions">
          <button type="button" className="published-character-import-button" onClick={onImport} disabled={importDisabled || importBusy}>
            {importBusy ? "Importing…" : "Import to Character Manager"}
          </button>
        </footer>
      )}
      <ContentDetailModal item={selectedSkill} DetailView={PublishedSkillDetail} onClose={() => setSelectedSkill(null)} />
      <ContentDetailModal item={selectedPerk} DetailView={PublishedPerkDetail} onClose={() => setSelectedPerk(null)} />
    </article>
  )
}
