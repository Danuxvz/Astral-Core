import { useEffect, useState, type ReactNode } from "react"
import "../styles/PersistedDisclosure.scss"

interface PersistedDisclosureProps {
  storageKey: string
  title: ReactNode
  children: ReactNode
  defaultOpen?: boolean
  className?: string
  headerClassName?: string
  indicator?: "plus-minus" | "chevron"
}

function readOpenState(storageKey: string, fallback: boolean): boolean {
  try {
    if (typeof window === "undefined") return fallback
    const stored = window.localStorage.getItem(`astral-core:disclosure:${storageKey}`)
    return stored === null ? fallback : stored === "open"
  } catch {
    return fallback
  }
}

export default function PersistedDisclosure({
  storageKey,
  title,
  children,
  defaultOpen = true,
  className = "",
  headerClassName = "",
  indicator = "plus-minus",
}: PersistedDisclosureProps) {
  const [open, setOpen] = useState(() => readOpenState(storageKey, defaultOpen))

  // A disclosure can be reused for a different Core/constellation while
  // React keeps the same component instance. Reload the browser-specific
  // state whenever its storage key changes.
  useEffect(() => {
    setOpen(readOpenState(storageKey, defaultOpen))
  }, [storageKey, defaultOpen])

  const toggle = () => {
    setOpen((current) => {
      const next = !current
      try {
        window.localStorage.setItem(
          `astral-core:disclosure:${storageKey}`,
          next ? "open" : "closed"
        )
      } catch {
        // The disclosure still works when browser storage is unavailable.
      }
      return next
    })
  }

  return (
    <section className={`persisted-disclosure${open ? " is-open" : " is-closed"}${className ? ` ${className}` : ""}`}>
      <button
        type="button"
        className={`persisted-disclosure-header${headerClassName ? ` ${headerClassName}` : ""}`}
        onClick={toggle}
        aria-expanded={open}
      >
        <span className="persisted-disclosure-title">{title}</span>
        <span className={`persisted-disclosure-indicator${indicator === "chevron" ? " is-chevron" : ""}`} aria-hidden="true">{indicator === "chevron" ? (open ? "⌃" : "⌄") : (open ? "−" : "+")}</span>
      </button>
      {open && <div className="persisted-disclosure-content">{children}</div>}
    </section>
  )
}
