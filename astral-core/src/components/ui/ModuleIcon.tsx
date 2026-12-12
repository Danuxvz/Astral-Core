import "../styles/ModuleIcon.scss"

interface ModuleIconProps {
  icon: string
  alt?: string
  size?: number
}

export default function ModuleIcon({
  icon,
  alt = "",
  size = 40,
}: ModuleIconProps) {
  const isUrl =
    icon.startsWith("http") ||
    icon.startsWith("/") ||
    icon.startsWith("data:")

  if (isUrl) {
    return (
      <img
        src={icon}
        alt={alt}
        className="module-icon module-icon--image"
        style={{ width: size, height: size }}
      />
    )
  }

  return (
    <span
      className="module-icon module-icon--text"
      style={{ width: size, height: size, fontSize: size * 0.7 }}
      aria-label={alt || undefined}
    >
      {icon}
    </span>
  )
}