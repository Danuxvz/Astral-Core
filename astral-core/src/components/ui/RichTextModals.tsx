import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { useTagStore } from "../../db/store/TagStore"
import Tag from "./Tag"

/* ============================================================
   Tag Picker Modal
============================================================ */

interface TagPickerModalProps {
  onPick: (slug: string) => void
  onClose: () => void
}

export function TagPickerModal({ onPick, onClose }: TagPickerModalProps) {
  const [search, setSearch] = useState("")
  const tagsBySlug = useTagStore((s) => s.tagsBySlug)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const list = useMemo(() => {
    const q = search.trim().toLowerCase()
    return Object.values(tagsBySlug)
      .filter((t) => {
        if (!q) return true
        return (
          t.slug.toLowerCase().includes(q) ||
          t.name.toLowerCase().includes(q) ||
          (t.description ?? "").toLowerCase().includes(q)
        )
      })
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  }, [tagsBySlug, search])

  return createPortal(
    <div className="rte-modal-backdrop" onClick={onClose}>
      <div className="rte-modal" onClick={(e) => e.stopPropagation()}>
        <header className="rte-modal-header">
          <h3>Insertar etiqueta</h3>
          <button
            type="button"
            className="rte-modal-close"
            onClick={onClose}
            aria-label="Cerrar"
          >
            ×
          </button>
        </header>

        <input
          type="search"
          className="rte-modal-search"
          placeholder="Buscar etiqueta…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          autoFocus
        />

        <div className="rte-modal-body">
          {list.length === 0 ? (
            <div className="rte-modal-empty">Sin resultados</div>
          ) : (
            list.map((t) => (
              <button
                key={t.slug}
                type="button"
                className="rte-picker-item"
                onClick={() => onPick(t.slug)}
              >
                <Tag slug={t.slug} nonInteractive />
                <span className="rte-picker-item-hint">
                  {t.description?.slice(0, 80)}
                  {(t.description?.length ?? 0) > 80 ? "…" : ""}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}

/* ============================================================
   Tag Edit Modal
============================================================ */

interface TagEditModalProps {
  token: string
  onSave: (slug: string, value: string, label: string) => void
  onClose: () => void
}

const TOKEN_RE = /^\[\[([^\]|:]+)(?::([^\]|]+))?(?:\|([^\]]+))?\]\]/

export function TagEditModal({ token, onSave, onClose }: TagEditModalProps) {
  const parsed = token.match(TOKEN_RE)
  const slug = parsed?.[1] ?? ""
  const initialValue = parsed?.[2] ?? ""
  const initialLabel = parsed?.[3] ?? ""

  const [value, setValue] = useState(initialValue)
  const [label, setLabel] = useState(initialLabel)

  const tagsBySlug = useTagStore((s) => s.tagsBySlug)
  const tag = tagsBySlug[slug]

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const hint = tag?.description
    ? tag.description.replace(/\{value\}/g, value || "{value}")
    : null

  function handleSave() {
    onSave(slug, value.trim(), label.trim())
  }

  return createPortal(
    <div className="rte-modal-backdrop" onClick={onClose}>
      <div className="rte-modal" onClick={(e) => e.stopPropagation()}>
        <header className="rte-modal-header">
          <h3>{tag?.name ?? slug}</h3>
          <button
            type="button"
            className="rte-modal-close"
            onClick={onClose}
            aria-label="Cerrar"
          >
            ×
          </button>
        </header>

        <div className="rte-modal-body">
          <div className="rte-edit-preview">
            <Tag slug={slug} value={value || undefined} nonInteractive>
              {label || undefined}
            </Tag>
          </div>

          {hint && <p className="rte-edit-hint">{hint}</p>}

          <label className="rte-edit-field">
            <span>Valor</span>
            <input
              type="text"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="ej: -1 PE"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSave()
              }}
            />
          </label>

          <label className="rte-edit-field">
            <span>Etiqueta (opcional)</span>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="usar nombre por defecto"
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSave()
              }}
            />
          </label>
        </div>

        <footer className="rte-modal-footer">
          <button
            type="button"
            className="rte-modal-btn rte-modal-btn--cancel"
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="rte-modal-btn rte-modal-btn--save"
            onClick={handleSave}
          >
            Guardar
          </button>
        </footer>
      </div>
    </div>,
    document.body
  )
}