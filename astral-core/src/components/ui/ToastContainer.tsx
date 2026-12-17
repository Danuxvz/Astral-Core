import { useEffect } from "react"
import { useToastStore } from "../../db/store/ToastStore"
import "../styles/Toast.scss"

const AUTO_DISMISS_MS = 3000

function ToastItem({
  id,
  message,
  variant,
}: {
  id: string
  message: string
  variant: string
}) {
  const dismiss = useToastStore((s) => s.dismiss)

  useEffect(() => {
    const timer = setTimeout(() => dismiss(id), AUTO_DISMISS_MS)
    return () => clearTimeout(timer)
  }, [id, dismiss])

  return (
    <div className={`toast toast--${variant}`} role="status">
      <span className="toast-message">{message}</span>
      <button
        type="button"
        className="toast-close"
        onClick={() => dismiss(id)}
        aria-label="Cerrar"
      >
        ×
      </button>
    </div>
  )
}

export default function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts)

  if (toasts.length === 0) return null

  return (
    <div className="toast-container" aria-live="polite">
      {toasts.map((t) => (
        <ToastItem
          key={t.id}
          id={t.id}
          message={t.message}
          variant={t.variant}
        />
      ))}
    </div>
  )
}