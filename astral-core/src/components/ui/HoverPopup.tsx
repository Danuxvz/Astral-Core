import {
  useState,
  useRef,
  useLayoutEffect,
  type ReactNode,
  type MouseEvent,
} from "react"
import { createPortal } from "react-dom"
import "../styles/HoverPopup.scss"

export interface HoverPopupProps {
  children: ReactNode
  content: ReactNode
  delay?: number
  offset?: number
  maxWidth?: number
  disabled?: boolean
}

export default function HoverPopup({
  children,
  content,
  delay = 160,
  offset = 14,
  maxWidth = 320,
  disabled = false,
}: HoverPopupProps) {
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [placed, setPlaced] = useState<{ x: number; y: number } | null>(null)
  const timerRef = useRef<number | null>(null)
  const popupRef = useRef<HTMLDivElement>(null)

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  const handleEnter = (e: MouseEvent) => {
    if (disabled) return
    const { clientX, clientY } = e
    clearTimer()
    timerRef.current = window.setTimeout(() => {
      setCursor({ x: clientX, y: clientY })
      setPlaced(null)
    }, delay)
  }

  const handleLeave = () => {
    clearTimer()
    setCursor(null)
    setPlaced(null)
  }

  useLayoutEffect(() => {
    if (!cursor || !popupRef.current) return

    const el = popupRef.current
    const rect = el.getBoundingClientRect()
    const pad = 8

    let left = cursor.x + offset
    let top = cursor.y + offset

    if (left + rect.width + pad > window.innerWidth) {
      left = cursor.x - offset - rect.width
    }
    if (top + rect.height + pad > window.innerHeight) {
      top = cursor.y - offset - rect.height
    }

    setPlaced({
      x: Math.max(pad, left),
      y: Math.max(pad, top),
    })
  }, [cursor, offset])

  return (
    <>
      <span
        onMouseEnter={handleEnter}
        onMouseLeave={handleLeave}
        style={{ display: "inline-flex" }}
      >
        {children}
      </span>

      {cursor &&
        createPortal(
          <div
            ref={popupRef}
            className="hover-popup"
            role="tooltip"
            style={{
              left: placed?.x ?? cursor.x + offset,
              top: placed?.y ?? cursor.y + offset,
              maxWidth,
              visibility: placed ? "visible" : "hidden",
            }}
          >
            {content}
          </div>,
          document.body
        )}
    </>
  )
}