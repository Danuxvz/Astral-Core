import { Fragment, type ReactNode } from "react"
import Tag from "./Tag"

interface RichTextProps {
  text: string
  values?: Record<string, string | number>
}

const TAG_RE = /^\[\[([^\]|:]+)(?::([^\]|]+))?(?:\|([^\]]+))?\]\]/


export default function RichText({ text, values }: RichTextProps) {
  const parts: ReactNode[] = []
  let i = 0
  let key = 0

  while (i < text.length) {
    // ── Tag: [[...]] ─────────────────────────────────────────
    if (text[i] === "[" && text[i + 1] === "[") {
      const m = text.slice(i).match(TAG_RE)
      if (m) {
        const [, slug, value, label] = m
        parts.push(
          <Tag
            key={`tag${key++}`}
            slug={slug}
            value={value}
            values={values}
          >
            {label}
          </Tag>
        )
        i += m[0].length
        continue
      }
    }

    // ── Bold: **...** ────────────────────────────────────────
    if (text[i] === "*" && text[i + 1] === "*") {
      const end = text.indexOf("**", i + 2)
      if (end !== -1) {
        parts.push(
          <strong key={`b${key++}`}>{text.slice(i + 2, end)}</strong>
        )
        i = end + 2
        continue
      }
    }

    // ── Italic: *...* ────────────────────────────────────────
    if (text[i] === "*" && text[i + 1] !== "*") {
      const end = text.indexOf("*", i + 1)
      if (end !== -1 && text[end + 1] !== "*") {
        const content = text.slice(i + 1, end)
        // Guard against false positives like "2 * 3 = 6"
        if (
          content.length > 0 &&
          content.trim().length > 0 &&
          !/^\s/.test(content) &&
          !/\s$/.test(content)
        ) {
          parts.push(<em key={`i${key++}`}>{content}</em>)
          i = end + 1
          continue
        }
      }
    }

    // ── Plain text chunk ─────────────────────────────────────
    let j = i
    while (j < text.length && text[j] !== "[" && text[j] !== "*") j++
    if (j === i) j = i + 1 // safety net
    parts.push(<Fragment key={`t${key++}`}>{text.slice(i, j)}</Fragment>)
    i = j
  }

  return <>{parts}</>
}