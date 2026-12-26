import { useEffect, useRef, useState } from "react"
import { useTagStore } from "../../db/store/TagStore"
import type { Module } from "../../types/Types"
import { TagPickerModal, TagEditModal } from "./RichTextModals"
import ModulePickerModal from "./ModulePickerModal"
import "../styles/RichTextEditor.scss"

export interface RichTextEditorProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  minHeight?: number
  disabled?: boolean
  className?: string
  /** Optional restriction to specific modules; omitted to allow the full catalog. */
  availableModules?: Module[]
}

/* ============================================================
   Token helpers
============================================================ */

const TOKEN_RE = /^\[\[([^\]|:]+)(?::([^\]|]+))?(?:\|([^\]]+))?\]\]/

function parseToken(
  token: string
): { slug: string; value?: string; label?: string } | null {
  const m = token.match(TOKEN_RE)
  if (!m) return null
  return { slug: m[1], value: m[2], label: m[3] }
}

function buildToken(
  slug: string,
  value?: string,
  label?: string
): string {
  let out = `[[${slug}`
  if (value) out += `:${value}`
  if (label) out += `|${label}`
  out += "]]"
  return out
}

function tokenDisplay(
  token: string,
  tagsBySlug: Record<string, any>
): string {
  const parsed = parseToken(token)
  if (!parsed) return token
  if (parsed.slug === "module") return parsed.label || "Module"
  const tag = tagsBySlug[parsed.slug]
  const name = parsed.label || tag?.name || parsed.slug
  return parsed.value ? `${name} ${parsed.value}` : name
}

/* ============================================================
   DOM → markdown serialization
============================================================ */

function serializeNode(node: Node, isFirst: boolean): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent || ""
  if (node.nodeType !== Node.ELEMENT_NODE) return ""

  const el = node as HTMLElement
  if (el.dataset.token) return el.dataset.token

  const children = Array.from(el.childNodes)
    .map((n, i) => serializeNode(n, i === 0))
    .join("")

  if (el.tagName === "B" || el.tagName === "STRONG") return `**${children}**`
  if (el.tagName === "I" || el.tagName === "EM") return `*${children}*`
  if (el.tagName === "BR") return "\n"
  if (el.tagName === "DIV" || el.tagName === "P") {
    return (isFirst ? "" : "\n") + children
  }
  return children
}

function serializeRoot(el: HTMLElement): string {
  return Array.from(el.childNodes)
    .map((n, i) => serializeNode(n, i === 0))
    .join("")
}

/* ============================================================
   Markdown → DOM deserialization
============================================================ */

function createTokenSpan(
  token: string,
  tagsBySlug: Record<string, any>
): HTMLElement {
  const span = document.createElement("span")
  span.dataset.token = token
  span.contentEditable = "false"
  const parsed = parseToken(token)
  span.className = parsed?.slug === "module" ? "rte-token rte-module-token" : "rte-token"
  span.textContent = tokenDisplay(token, tagsBySlug)
  return span
}

function deserializeInto(
  root: HTMLElement,
  text: string,
  tagsBySlug: Record<string, any>
) {
  root.innerHTML = ""
  const frag = document.createDocumentFragment()
  let i = 0

  while (i < text.length) {
    // Tag or module token
    if (text[i] === "[" && text[i + 1] === "[") {
      const m = text.slice(i).match(TOKEN_RE)
      if (m) {
        frag.appendChild(createTokenSpan(m[0], tagsBySlug))
        i += m[0].length
        continue
      }
    }

    // Bold
    if (text[i] === "*" && text[i + 1] === "*") {
      const end = text.indexOf("**", i + 2)
      if (end !== -1) {
        const b = document.createElement("b")
        b.textContent = text.slice(i + 2, end)
        frag.appendChild(b)
        i = end + 2
        continue
      }
    }

    // Italic
    if (text[i] === "*" && text[i + 1] !== "*") {
      const end = text.indexOf("*", i + 1)
      if (end !== -1 && text[end + 1] !== "*") {
        const content = text.slice(i + 1, end)
        if (
          content.length > 0 &&
          content.trim().length > 0 &&
          !/^\s/.test(content) &&
          !/\s$/.test(content)
        ) {
          const em = document.createElement("em")
          em.textContent = content
          frag.appendChild(em)
          i = end + 1
          continue
        }
      }
    }

    // Plain text up to next special char
    let j = i
    while (j < text.length && text[j] !== "[" && text[j] !== "*") j++
    if (j === i) j = i + 1
    frag.appendChild(document.createTextNode(text.slice(i, j)))
    i = j
  }

  root.appendChild(frag)
}

/* ============================================================
   Main component
============================================================ */

export default function RichTextEditor({
  value,
  onChange,
  placeholder = "Escribe aquí…",
  minHeight = 100,
  disabled = false,
  className = "",
  availableModules,
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null)
  const lastSerializedRef = useRef(value)
  const savedRangeRef = useRef<Range | null>(null)

  const [showPicker, setShowPicker] = useState(false)
  const [showModulePicker, setShowModulePicker] = useState(false)
  const [editingTokenEl, setEditingTokenEl] = useState<HTMLElement | null>(null)

  const tagsBySlug = useTagStore((s) => s.tagsBySlug)
  const tagLoaded = useTagStore((s) => s.loaded)
  const loadTags = useTagStore((s) => s.loadTags)
  const wasLoadedRef = useRef(tagLoaded)

  // Load tags once
  useEffect(() => {
    if (!tagLoaded) loadTags()
  }, [tagLoaded, loadTags])

  // Mount: deserialize
  useEffect(() => {
    if (!editorRef.current) return
    deserializeInto(editorRef.current, value, tagsBySlug)
    lastSerializedRef.current = value
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // External value change
  useEffect(() => {
    if (value === lastSerializedRef.current) return
    if (!editorRef.current) return
    deserializeInto(editorRef.current, value, tagsBySlug)
    lastSerializedRef.current = value
  }, [value, tagsBySlug])

  // Tag store finished loading → refresh token displays
  useEffect(() => {
    if (tagLoaded && !wasLoadedRef.current) {
      if (
        editorRef.current &&
        document.activeElement !== editorRef.current
      ) {
        deserializeInto(editorRef.current, value, tagsBySlug)
      }
    }
    wasLoadedRef.current = tagLoaded
  }, [tagLoaded, value, tagsBySlug])

  function handleChange() {
    if (!editorRef.current) return
    const serialized = serializeRoot(editorRef.current)
    if (serialized !== lastSerializedRef.current) {
      lastSerializedRef.current = serialized
      onChange(serialized)
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      let inserted = false
      try {
        inserted = document.execCommand("insertText", false, "\n")
      } catch {
        inserted = false
      }
      if (!inserted) {
        const sel = window.getSelection()
        if (sel && sel.rangeCount) {
          const range = sel.getRangeAt(0)
          range.deleteContents()
          const txt = document.createTextNode("\n")
          range.insertNode(txt)
          range.setStartAfter(txt)
          range.collapse(true)
          sel.removeAllRanges()
          sel.addRange(range)
        }
      }
      handleChange()
    }
  }

  function saveSelection() {
    const sel = window.getSelection()
    if (sel && sel.rangeCount > 0) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange()
    }
  }

  function restoreSelection() {
    if (!savedRangeRef.current) return
    const sel = window.getSelection()
    if (!sel) return
    sel.removeAllRanges()
    sel.addRange(savedRangeRef.current)
  }

  function insertTokenAtCursor(token: string) {
    editorRef.current?.focus()
    restoreSelection()

    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0) return

    const range = sel.getRangeAt(0)
    range.deleteContents()

    const span = createTokenSpan(token, tagsBySlug)
    range.insertNode(span)

    range.setStartAfter(span)
    range.collapse(true)
    sel.removeAllRanges()
    sel.addRange(range)

    handleChange()
  }

  function handleToolbarMouseDown(e: React.MouseEvent) {
    // Preserve selection while clicking a toolbar button
    e.preventDefault()
  }

  function execFormat(cmd: "bold" | "italic") {
    editorRef.current?.focus()
    document.execCommand(cmd)
    handleChange()
  }

  function handleOpenPicker(e: React.MouseEvent) {
    e.preventDefault()
    saveSelection()
    setShowPicker(true)
  }

  function handleOpenModulePicker(e: React.MouseEvent) {
    e.preventDefault()
    saveSelection()
    setShowModulePicker(true)
  }

  function handleModulePicked(module: Module) {
    setShowModulePicker(false)
    insertTokenAtCursor(buildToken("module", module.id, module.name))
  }

  function handleEditorMouseDown(e: React.MouseEvent) {
    const target = e.target as HTMLElement
    const tokenEl = target.closest("[data-token]") as HTMLElement | null
    if (tokenEl) {
      if (parseToken(tokenEl.dataset.token || "")?.slug === "module") return
      e.preventDefault()
      e.stopPropagation()
      setEditingTokenEl(tokenEl)
    }
  }

  function handleTagPicked(slug: string) {
    setShowPicker(false)
    const tag = tagsBySlug[slug]
    const token = buildToken(slug)
    insertTokenAtCursor(token)

    // If the tag's description interpolates {value}, immediately offer
    // the edit modal so the user can supply it.
    if (tag?.description?.includes("{value}")) {
      // Find the just-inserted span
      const span = editorRef.current?.querySelector(
        `[data-token="${CSS.escape(token)}"]`
      ) as HTMLElement | null
      if (span) setEditingTokenEl(span)
    }
  }

  function handleTokenSave(
    slug: string,
    newValue: string,
    newLabel: string
  ) {
    if (!editingTokenEl) return
    const token = buildToken(slug, newValue || undefined, newLabel || undefined)
    editingTokenEl.dataset.token = token
    editingTokenEl.textContent = tokenDisplay(token, tagsBySlug)
    setEditingTokenEl(null)
    handleChange()
  }

  const isEmpty = value.length === 0

  return (
    <div className={`rich-text-editor ${className}`.trim()}>
      <div className="rte-toolbar" onMouseDown={handleToolbarMouseDown}>
        <button
          type="button"
          className="rte-toolbar-btn"
          onClick={() => execFormat("bold")}
          title="Negrita"
          disabled={disabled}
        >
          <strong>B</strong>
        </button>
        <button
          type="button"
          className="rte-toolbar-btn"
          onClick={() => execFormat("italic")}
          title="Cursiva"
          disabled={disabled}
        >
          <em>I</em>
        </button>
        <span className="rte-toolbar-sep" />
        <button
          type="button"
          className="rte-toolbar-btn rte-toolbar-btn--tag"
          onClick={handleOpenPicker}
          title="Insertar etiqueta"
          disabled={disabled}
        >
          + tag
        </button>
        <button
          type="button"
          className="rte-toolbar-btn rte-toolbar-btn--module"
          style={{ color: "#8ac6b8" }}
          onClick={handleOpenModulePicker}
          title="Insert module"
          disabled={disabled}
        >
          + module
        </button>
      </div>

      <div
        ref={editorRef}
        className="rte-content"
        contentEditable={!disabled}
        suppressContentEditableWarning
        onInput={handleChange}
        onKeyDown={handleKeyDown}
        onMouseDown={handleEditorMouseDown}
        data-placeholder={placeholder}
        data-empty={isEmpty || undefined}
        style={{ minHeight }}
      />

      {showPicker && (
        <TagPickerModal
          onPick={handleTagPicked}
          onClose={() => setShowPicker(false)}
        />
      )}

      {showModulePicker && (
        <ModulePickerModal
          availableModules={availableModules}
          onPick={handleModulePicked}
          onClose={() => setShowModulePicker(false)}
        />
      )}

      {editingTokenEl && (
        <TagEditModal
          token={editingTokenEl.dataset.token || ""}
          onSave={handleTokenSave}
          onClose={() => setEditingTokenEl(null)}
        />
      )}
    </div>
  )
}
