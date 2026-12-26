import { Fragment, useEffect, type ReactNode } from "react"
import Tag from "./Tag"
import CatalogModuleIcon from "./CatalogModuleIcon"
import { useModuleStore } from "../../db/store/ModuleStore"

interface RichTextProps {
  text: string
  values?: Record<string, string | number>
}

const TAG_RE = /^\[\[([^\]|:]+)(?::([^\]|]+))?(?:\|([^\]]+))?\]\]/
// Module references can be written as [[module:MODULE_ID]] or {{module:MODULE_ID}}.
const MODULE_RE = /^(?:\[\[module:([^\]|]+)(?:\|([^\]]+))?\]\]|\{\{module:([^}|]+)(?:\|([^}]+))?\}\})/i

function ModuleReference({ id, label }: { id: string; label?: string }) {
  const module = useModuleStore((state) => state.byId[id.trim()])
  const loaded = useModuleStore((state) => state.loaded)
  const load = useModuleStore((state) => state.load)

  useEffect(() => {
    if (!loaded) void load()
  }, [loaded, load])

  if (!module) {
    return <span className="rich-text-module-reference rich-text-module-reference--missing">{label || id}</span>
  }

  return (
    <span className="rich-text-module-reference" title={module.name}>
      <CatalogModuleIcon module={module} size={17} />
      <span>{label || module.name}</span>
    </span>
  )
}

export default function RichText({ text, values }: RichTextProps) {
  const parts: ReactNode[] = []
  let i = 0
  let key = 0

  while (i < text.length) {
    // Module references are checked before tag tokens because both use [[...]].
    const moduleMatch = text.slice(i).match(MODULE_RE)
    if (moduleMatch) {
      const id = moduleMatch[1] ?? moduleMatch[3]
      const label = moduleMatch[2] ?? moduleMatch[4]
      parts.push(<ModuleReference key={`module${key++}`} id={id} label={label} />)
      i += moduleMatch[0].length
      continue
    }

    // Tag: [[slug]], [[slug:value]], or [[slug:value|label]].
    if (text[i] === "[" && text[i + 1] === "[") {
      const m = text.slice(i).match(TAG_RE)
      if (m) {
        const [, slug, value, label] = m
        parts.push(
          <Tag key={`tag${key++}`} slug={slug} value={value} values={values}>
            {label}
          </Tag>
        )
        i += m[0].length
        continue
      }
    }

    // Bold: **...**
    if (text[i] === "*" && text[i + 1] === "*") {
      const end = text.indexOf("**", i + 2)
      if (end !== -1) {
        parts.push(<strong key={`b${key++}`}>{text.slice(i + 2, end)}</strong>)
        i = end + 2
        continue
      }
    }

    // Italic: *...*
    if (text[i] === "*" && text[i + 1] !== "*") {
      const end = text.indexOf("*", i + 1)
      if (end !== -1 && text[end + 1] !== "*") {
        const content = text.slice(i + 1, end)
        if (content.length > 0 && content.trim().length > 0 && !/^\s/.test(content) && !/\s$/.test(content)) {
          parts.push(<em key={`i${key++}`}>{content}</em>)
          i = end + 1
          continue
        }
      }
    }

    // Preserve actual line breaks instead of allowing HTML whitespace collapse.
    if (text[i] === "\n" || text[i] === "\r") {
      if (text[i] === "\r" && text[i + 1] === "\n") i++
      parts.push(<br key={`br${key++}`} />)
      i++
      continue
    }

    // Plain text up to the next token, formatting marker, or newline.
    let j = i
    while (j < text.length && text[j] !== "[" && text[j] !== "*" && text[j] !== "\n" && text[j] !== "\r") j++
    if (j === i) j = i + 1
    parts.push(<Fragment key={`t${key++}`}>{text.slice(i, j)}</Fragment>)
    i = j
  }

  return <>{parts}</>
}
