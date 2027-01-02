import { useEffect, useMemo, useState } from "react"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { fetchItemsByIds } from "../../../services/ItemService"
import type { Item, SkillWithModules } from "../../../types/Types"
import SkillDetailView from "../Catalog/skills/SkillDetailView"
import "../../styles/CharacterSkills.scss"
import "../../styles/CharacterSkillsCollapse.scss"

interface EquippedItemSkill {
  inventoryId: string
  itemTitle: string
  skill: SkillWithModules
}

export default function CharacterItemSkills() {
  const data = useCharacterStore((state) => state.data)
  const equippedItemIds = useMemo(() => [...new Set((data?.items ?? []).filter((row) => row.equipped && row.quantity > 0).map((row) => row.item_id))].sort(), [data?.items])
  const equippedItemIdsKey = equippedItemIds.join("|")
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!equippedItemIdsKey) { setItems([]); return }
    let active = true
    setLoading(true)
    void fetchItemsByIds(equippedItemIdsKey.split("|")).then((loaded) => {
      if (active) setItems(loaded)
    }).catch((error) => {
      console.error("Could not load active skills from equipped items", error)
      if (active) setItems([])
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [equippedItemIdsKey])

  const equippedSkills: EquippedItemSkill[] = useMemo(() => {
    if (!data) return []
    const itemById = new Map(items.map((item) => [item.id, item]))
    const result: EquippedItemSkill[] = []
    for (const row of data.items) {
      if (!row.equipped || row.quantity <= 0) continue
      const item = itemById.get(row.item_id)
      if (!item || item.item_type === "component") continue
      const title = row.name_override?.trim() || item.name
      for (const skill of item.skills ?? []) {
        result.push({ inventoryId: row.id, itemTitle: title, skill: { ...skill, name: `${title} - ${skill.name}` } })
      }
    }
    return result
  }, [data?.items, data, items])

  if (!loading && equippedSkills.length === 0) return null
  return (
    <section className="character-skills-page character-item-skills-section">
      <div className="character-section-heading"><div><h3>Item skills</h3></div></div>
      {loading && equippedSkills.length === 0 ? <p className="character-skills-empty">Loading equipped item skills…</p> : (
        <div className="character-skills-grid">
          {equippedSkills.map((entry, index) => <article className="character-skill-card-wrap is-item-skill" key={`${entry.inventoryId}:${entry.skill.id}:${index}`}>
            <SkillDetailView item={entry.skill} showTags={false} iconOnlyModuleToggle showRestrictionTitle={false} collapsible />
          </article>)}
        </div>
      )}
    </section>
  )
}
