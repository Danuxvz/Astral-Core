import type { ReactNode } from "react"
import "../styles/NavGrid.scss"

export interface NavGridProps {
  children: ReactNode
  columns?: 1 | 2 | 3 | 4
  maxWidth?: number
  className?: string
}

export default function NavGrid({
  children,
  columns = 2,
  maxWidth = 700,
  className = "",
}: NavGridProps) {
  return (
    <div
      className={`nav-grid nav-grid--cols-${columns} ${className}`.trim()}
      style={{ maxWidth }}
    >
      {children}
    </div>
  )
}