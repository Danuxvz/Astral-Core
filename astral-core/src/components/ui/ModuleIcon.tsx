import { useEffect, useState } from "react"
import { tintImage } from "../../services/ImageTint"
import "../styles/ModuleIcon.scss"

interface ModuleIconProps {
  icon: string
  alt?: string
  size?: number
  /** Optional hex color — tints white regions of the image. */
  tintColor?: string
}

export default function ModuleIcon({
  icon,
  alt = "",
  size = 40,
  tintColor,
}: ModuleIconProps) {
  const isUrl =
    icon.startsWith("http") ||
    icon.startsWith("/") ||
    icon.startsWith("data:")

  const [tintedSrc, setTintedSrc] = useState<string | null>(null)

  useEffect(() => {
    if (!tintColor || !isUrl) {
      setTintedSrc(null)
      return
    }

    let cancelled = false
    tintImage(icon, tintColor, size)
      .then((url) => {
        if (!cancelled) setTintedSrc(url)
      })
      .catch((err) => {
        console.error("Tint failed:", err)
      })

    return () => {
      cancelled = true
    }
  }, [icon, tintColor, size, isUrl])

  if (isUrl) {
    const src = tintColor ? (tintedSrc ?? icon) : icon
    return (
      <img
        src={src}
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