import type { SkillWithModules } from "../../../../types/Types"
import SkillDetailView from "./SkillDetailView"

interface CatalogSkillDetailViewProps {
  item: SkillWithModules
}

/** Skill Catalog detail panel with its own module grid/list disclosure. */
export default function CatalogSkillDetailView({ item }: CatalogSkillDetailViewProps) {
  return <SkillDetailView item={item} />
}
