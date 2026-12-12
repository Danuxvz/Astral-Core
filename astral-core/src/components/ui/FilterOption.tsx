import Tag from "./Tag"
import type { FilterOptionRenderProps } from "../../types/Types"

export default function TagFilterOption({
  option,
  isActive,
}: FilterOptionRenderProps) {
  return (
    <Tag
      slug={String(option.value)}
      nonInteractive
      className={isActive ? "is-active" : ""}
    />
  )
}