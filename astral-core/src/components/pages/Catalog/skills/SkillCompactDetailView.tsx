import type { ReactNode } from "react"
import type { SkillWithModules } from "../../../../types/Types"
import SkillDetailView from "./SkillDetailView"
import "../../../styles/SkillCompactDetailView.scss"

interface SkillCompactDetailViewProps {
  item: SkillWithModules
  /** Optional control rendered beside the skill title in the compact header. */
  headerAction?: ReactNode
}

/** Compact, tag-free skill details for embedding inside other content. */
export default function SkillCompactDetailView({ item, headerAction }: SkillCompactDetailViewProps) {
  return <SkillDetailView item={item} showTags={false} showSpCost={false} compact headerAction={headerAction} />
}
