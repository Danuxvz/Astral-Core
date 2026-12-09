import { Link } from "react-router-dom"
import type { ReactNode } from "react"
import "../styles/NavCard.scss"

export interface NavCardProps {
  title: string
  description: string
  color: string
  icon?: ReactNode
  href?: string
  onClick?: () => void
  variant?: "default" | "featured"
  disabled?: boolean
  className?: string
}

export default function NavCard({
  title,
  description,
  color,
  icon,
  href,
  onClick,
  variant = "default",
  disabled = false,
  className = "",
}: NavCardProps) {
  const classes = [
    "nav-card",
    `nav-card--${variant}`,
    disabled && "nav-card--disabled",
    className,
  ]
    .filter(Boolean)
    .join(" ")

  const style = { "--card-color": color } as React.CSSProperties

  const content = (
    <>
      {icon && <div className="nav-card-icon">{icon}</div>}
      <h2 className="nav-card-title">{title}</h2>
      <p className="nav-card-description">{description}</p>
    </>
  )

  if (disabled) {
    return (
      <button className={classes} style={style} type="button" disabled>
        {content}
      </button>
    )
  }

  if (href) {
    return (
      <Link to={href} className={classes} style={style}>
        {content}
      </Link>
    )
  }

  return (
    <button className={classes} style={style} type="button" onClick={onClick}>
      {content}
    </button>
  )
}