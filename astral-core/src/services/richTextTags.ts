/**
 * Extract the tag slugs referenced in RichText tokens.
 * Handles [[slug]], [[slug:value]], and [[slug:value|label]].
 */
export function extractRichTextTagSlugs(description: string | null | undefined): string[] {
  if (!description) return []
  const matches = description.matchAll(/\[\[([^\]|:]+)(?::[^\]|]+)?(?:\|[^\]]+)?\]\]/g)
  return Array.from(new Set(Array.from(matches, (match) => match[1].trim()).filter(Boolean)))
}
