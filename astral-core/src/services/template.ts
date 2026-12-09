export function interpolate(
  template: string,
  values?: Record<string, string | number>
): string {
  if (!values) return template
  return template.replace(/\{(\w+)\}/g, (match, key) => {
    const v = values[key]
    return v !== undefined ? String(v) : match
  })
}