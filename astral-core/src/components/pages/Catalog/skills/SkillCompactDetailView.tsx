import type { SkillWithModules } from "../../../../types/Types"
import SkillDetailView from "./SkillDetailView"
import "../../../styles/SkillCompactDetailView.scss"

interface SkillCompactDetailViewProps {
  item: SkillWithModules
}

/** Compact, tag-free skill details for embedding inside other content. */
export default function SkillCompactDetailView({ item }: SkillCompactDetailViewProps) {
  return <SkillDetailView item={item} showTags={false} showSpCost={false} compact />
}
