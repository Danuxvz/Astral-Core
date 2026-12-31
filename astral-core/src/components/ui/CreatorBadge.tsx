
import "../styles/CreatorBadge.scss"

interface CreatorBadgeProps {
  createdBy: string
  creatorTag?: string | null
  variant?: "card" | "detail"
  className?: string
}

export default function CreatorBadge({
  createdBy,
  creatorTag,
  variant = "card",
  className = "",
}: CreatorBadgeProps) {
  let label: string | null = null
  let title = ""

  const savedCreatorTag = creatorTag?.trim() || null

  if (createdBy === "system") {
    label = "Sistema"
    title = savedCreatorTag
      ? `Sistema · ${savedCreatorTag}`
      : "Sistema"
  } else if (savedCreatorTag) {
    label = savedCreatorTag
    title = savedCreatorTag
  } else if (createdBy && createdBy !== "anonymous") {
    label = createdBy.slice(0, 8)
    title = createdBy
  }

  if (!label) return null

  return (
    <span
      className={`creator-badge creator-badge--${variant} ${className}`.trim()}
      title={title}
      aria-label={`Creador: ${title}`}
    >
      {label}
    </span>
  )
}
