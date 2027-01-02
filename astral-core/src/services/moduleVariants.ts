import type { ItemModuleVariant, Module, ModuleVariant, ModuleVariantOverrides } from "../types/Types"

export function resolveModuleVariant(module: Module, catalogId?: string | null): Module {
  const variant = catalogId
    ? (module.variants ?? []).find((entry) => entry.catalog_id === catalogId)
    : undefined
  if (!variant) return { ...module, icon_tint: true, source_catalog_id: catalogId ?? null, source_item_variant: false }

  const removed = new Set(variant.removed_tags ?? [])
  const overrides = { ...(variant.overrides ?? {}) }
  // Existing saved variants may contain legacy icon overrides. Icons now
  // always come from the base module, so ignore those values when resolving.
  delete overrides.icon
  const tags = [
    ...(module.tags ?? []).filter((tag) => !removed.has(tag)),
    ...(variant.extra_tags ?? []),
  ]
  return {
    ...module,
    ...overrides,
    // Icon color is always inherited from the selected constellation. Legacy
    // icon_tint values and per-constellation overrides are intentionally ignored.
    icon_tint: true,
    tags: [...new Set(tags)],
    variants: module.variants,
    source_catalog_id: catalogId ?? null,
    source_item_variant: false,
  }
}

/** Resolve the standalone item-only overlay, without consulting a Catalog. */
export function resolveItemModuleVariant(module: Module): Module {
  const variant = module.item_only_variant
  if (!variant) return { ...module, source_catalog_id: null, source_item_variant: true }

  const removed = new Set(variant.removed_tags ?? [])
  const overrides = { ...(variant.overrides ?? {}) }
  // The icon belongs to the canonical module and cannot be changed by an overlay.
  delete overrides.icon
  delete overrides.icon_tint
  return {
    ...module,
    ...overrides,
    tags: [...new Set([
      ...(module.tags ?? []).filter((tag) => !removed.has(tag)),
      ...(variant.extra_tags ?? []),
    ])],
    variants: module.variants,
    item_only_variant: variant,
    source_catalog_id: null,
    source_item_variant: true,
  }
}

export function getModuleVariant(module: Module, catalogId: string): ModuleVariant | undefined {
  return (module.variants ?? []).find((variant) => variant.catalog_id === catalogId)
}

export function buildModuleVariantDiff(
  base: Module,
  edited: Module,
): { overrides: ModuleVariantOverrides; extra_tags: string[]; removed_tags: string[] } {
  const fields: (keyof ModuleVariantOverrides)[] = [
    "name", "description", "tier", "module_type",
    "cost_tag", "cost_value", "range_type", "range_value", "duration",
    "element", "timing", "status",
  ]
  const overrides: ModuleVariantOverrides = {}
  for (const field of fields) {
    if (edited[field] !== base[field]) {
      ;(overrides as Record<string, unknown>)[field] = edited[field]
    }
  }
  const baseTags = new Set(base.tags ?? [])
  const editedTags = new Set(edited.tags ?? [])
  return {
    overrides,
    extra_tags: [...editedTags].filter((tag) => !baseTags.has(tag)),
    removed_tags: [...baseTags].filter((tag) => !editedTags.has(tag)),
  }
}

export function moduleWithVariantRows(module: Module, rows: any[], itemOnlyRow?: any | null): Module {
  const itemOnlyVariant: ItemModuleVariant | null = itemOnlyRow ? {
    module_id: itemOnlyRow.module_id,
    overrides: (itemOnlyRow.overrides ?? {}) as ModuleVariantOverrides,
    extra_tags: Array.isArray(itemOnlyRow.extra_tags) ? itemOnlyRow.extra_tags : [],
    removed_tags: Array.isArray(itemOnlyRow.removed_tags) ? itemOnlyRow.removed_tags : [],
    updated_at: itemOnlyRow.updated_at,
  } : null
  return {
    ...module,
    item_only_variant: itemOnlyVariant,
    variants: rows.map((row) => ({
      module_id: row.module_id,
      catalog_id: row.catalog_id,
      overrides: (row.overrides ?? {}) as ModuleVariantOverrides,
      extra_tags: Array.isArray(row.extra_tags) ? row.extra_tags : [],
      removed_tags: Array.isArray(row.removed_tags) ? row.removed_tags : [],
      updated_at: row.updated_at,
    })),
  }
}
