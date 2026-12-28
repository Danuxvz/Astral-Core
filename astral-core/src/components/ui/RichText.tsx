import { Fragment, useEffect, type ReactNode } from "react"
import Tag from "./Tag"
import CatalogModuleIcon from "./CatalogModuleIcon"
import { useModuleStore } from "../../db/store/ModuleStore"

interface RichTextProps {
  text: string
  values?: Record<string, string | number>
}

const TAG_RE = /^\[\[([^\]|:]+)(?::([^\]|]+))?(?:\|([^\]]+))?\]\]/
// Module references: [[module:ID]], [[module:ID|optional label]], or {{module:ID}}.
const MODULE_RE = /^(?:\[\[module:([^\]|]+)(?:\|([^\]]+))?\]\]|\{\{module:([^}|]+)(?:\|([^}]+))?\}\})/i

function ModuleReference({ id }: { id: string }) {
  const module = useModuleStore((state) => state.byId[id.trim()])
  const loaded = useModuleStore((state) => state.loaded)
  const load = useModuleStore((state) => state.load)

  useEffect(() => {
    if (!loaded) void load()
  }, [loaded, load])

  if (!module) {
    return <span className="rich-text-module-reference rich-text-module-reference--missing" aria-label={`Unavailable module: ${id}`} title="Unavailable module">◇</span>
  }

  return (
    <span className="rich-text-module-reference" title={module.name} aria-label={module.name}>
      <CatalogModuleIcon module={module} size={18} alt="" />
    </span>
  )
}

export default function RichText({ text, values }: RichTextProps) {
  const parts: ReactNode[] = []
  let i = 0
  let key = 0

  while (i < text.length) {
    const moduleMatch = text.slice(i).match(MODULE_RE)
    if (moduleMatch) {
      const id = moduleMatch[1] ?? moduleMatch[3]
      parts.push(<ModuleReference key={`module${key++}`} id={id} />)
      i += moduleMatch[0].length
      continue
    }

    if (text[i] === "[" && text[i + 1] === "[") {
      const match = text.slice(i).match(TAG_RE)
      if (match) {
        const [, slug, value, label] = match
        parts.push(<Tag key={`tag${key++}`} slug={slug} value={value} values={values}>{label}</Tag>)
        i += match[0].length
        continue
      }
    }

    if (text[i] === "*" && text[i + 1] === "*") {
      const end = text.indexOf("**", i + 2)
      if (end !== -1) {
        parts.push(<strong key={`b${key++}`}>{text.slice(i + 2, end)}</strong>)
        i = end + 2
        continue
      }
    }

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

    if (text[i] === "\n" || text[i] === "\r") {
      if (text[i] === "\r" && text[i + 1] === "\n") i++
      parts.push(<br key={`br${key++}`} />)
      i++
      continue
    }

    let j = i
    while (j < text.length && text[j] !== "[" && text[j] !== "*" && text[j] !== "\n" && text[j] !== "\r") j++
    if (j === i) j = i + 1
    parts.push(<Fragment key={`t${key++}`}>{text.slice(i, j)}</Fragment>)
    i = j
  }

  return <>{parts}</>
}
