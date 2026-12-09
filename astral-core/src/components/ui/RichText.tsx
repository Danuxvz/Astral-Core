import { Fragment, type ReactNode } from "react"
import Tag from "./Tag"

const TOKEN = /\[\[([^\]|:]+)(?::([^\]|]+))?(?:\|([^\]]+))?\]\]/g

interface RichTextProps {
  text: string
  values?: Record<string, string | number>
}

export default function RichText({ text, values }: RichTextProps) {
  const parts: ReactNode[] = []
  let last = 0
  let match: RegExpExecArray | null
  let i = 0

  TOKEN.lastIndex = 0
  while ((match = TOKEN.exec(text))) {
    if (match.index > last) {
      parts.push(<Fragment key={`t${i++}`}>{text.slice(last, match.index)}</Fragment>)
    }
    const [, slug, value, label] = match
    parts.push(
      <Tag
        key={`tag${i++}`}
        slug={slug}
        value={value}
        values={values}
      >
        {label}
      </Tag>
    )
    last = match.index + match[0].length
  }
  if (last < text.length) {
    parts.push(<Fragment key={`t${i++}`}>{text.slice(last)}</Fragment>)
  }
  return <>{parts}</>
}