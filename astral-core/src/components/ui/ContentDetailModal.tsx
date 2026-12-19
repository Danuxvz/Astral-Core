import { useEffect, type ComponentType } from "react"
import { createPortal } from "react-dom"
import "../styles/ContentDetailModal.scss"

interface ContentDetailModalProps<T> {
  item: T | null
  DetailView: ComponentType<{ item: T }>
  onClose: () => void
}

export default function ContentDetailModal<T>({
  item,
  DetailView,
  onClose,
}: ContentDetailModalProps<T>) {
  useEffect(() => {
    if (!item) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [item, onClose])

  if (!item) return null

  return createPortal(
    <div className="content-detail-modal-backdrop" onClick={onClose}>
      <div
        className="content-detail-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="content-detail-modal-close"
          onClick={onClose}
          aria-label="Cerrar"
        >
          ×
        </button>
        <DetailView item={item} />
      </div>
    </div>,
    document.body
  )
}