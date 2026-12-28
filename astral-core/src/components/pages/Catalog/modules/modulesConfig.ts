import type { CatalogBrowserConfig, FilterDef, FilterOption, Catalog, Module, FilterValue } from "../../../../types/Types"
import { fetchModules } from "../../../../services/ModuleService"
import { resolveModuleVariant } from "../../../../services/moduleVariants"
import TagFilterOption from "../../../ui/FilterOption"
import ModuleItemCard from "./ModuleItemCard"
import ModuleDetail from "./ModuleDetail"
import { extractRichTextTagSlugs } from "../../../../services/richTextTags"

const SORT_LAST = "\uffff"
const MODULE_TYPE_ORDER: Record<string, number> = { effect: 0, range: 1, special: 2 }

function defaultVersion(module: Module): Module {
  return resolveModuleVariant(module, module.origin_catalog_id ?? null)
}
function tagSlugs(module: Module): string[] {
  const tags = new Set<string>([...(module.tags ?? []), ...extractRichTextTagSlugs(module.description)])
  // Filters/search span every constellation version. A tag removed by one
  // overlay must remain discoverable when it is still present on the base or
  // another constellation's version.
  for (const variant of module.variants ?? []) {
    for (const tag of variant.extra_tags ?? []) tags.add(tag)
    const description = variant.overrides.description
    if (typeof description === "string") {
      for (const tag of extractRichTextTagSlugs(description)) tags.add(tag)
    }
  }
  return [...tags]
}
function searchValues(module: Module): string[] {
  const values = [module.name, module.description, ...tagSlugs(module)]
  for (const variant of module.variants ?? []) {
    if (variant.overrides.name) values.push(variant.overrides.name)
    if (variant.overrides.description) values.push(variant.overrides.description)
  }
  return values
}
function tierOptions(items: Module[]): FilterOption[] {
  return [...new Set(items.map((module) => defaultVersion(module).tier))].sort((a,b)=>a-b).map((tier)=>({value:tier,label:`Tier ${tier}`}))
}
function typeOptions(items: Module[]): FilterOption[] {
  const labels: Record<string,string> = { effect:"Efecto",range:"Rango",special:"Especial" }
  return [...new Set(items.map((module) => defaultVersion(module).module_type))].sort().map((type)=>({value:type,label:labels[type]??type}))
}
function constellationOptions(items: Module[], moduleToCatalogs: Record<string,Catalog[]>): FilterOption[] {
  const options = new Map<string,string>()
  for (const module of items) for (const catalog of moduleToCatalogs[module.id] ?? []) options.set(catalog.id,catalog.name)
  return [...options].sort((a,b)=>a[1].localeCompare(b[1])).map(([value,label])=>({value,label}))
}
function tagOptions(items: Module[]): FilterOption[] {
  return [...new Set(items.flatMap(tagSlugs))].sort().map((slug)=>({value:slug,label:slug}))
}
function tagMatches(module: Module, values: FilterValue[]): boolean {
  const tags = new Set(tagSlugs(module))
  return values.some((value)=>tags.has(String(value)))
}
function catalogName(module: Module, links: Record<string,Catalog[]>): string {
  const origin = module.origin_catalog_id
    ? (links[module.id] ?? []).find((catalog)=>catalog.id===module.origin_catalog_id)
    : undefined
  return origin?.name ?? (links[module.id] ?? []).filter((catalog)=>!catalog.is_central).map((catalog)=>catalog.name).sort((a,b)=>a.localeCompare(b))[0] ?? SORT_LAST
}
function sortType(a:Module,b:Module,links:Record<string,Catalog[]>):number {
  const av=defaultVersion(a), bv=defaultVersion(b)
  return av.tier-bv.tier || (MODULE_TYPE_ORDER[av.module_type]??9)-(MODULE_TYPE_ORDER[bv.module_type]??9) || catalogName(a,links).localeCompare(catalogName(b,links)) || av.name.localeCompare(bv.name)
}
function sortCatalog(a:Module,b:Module,links:Record<string,Catalog[]>):number {
  const av=defaultVersion(a), bv=defaultVersion(b)
  return av.tier-bv.tier || catalogName(a,links).localeCompare(catalogName(b,links)) || (MODULE_TYPE_ORDER[av.module_type]??9)-(MODULE_TYPE_ORDER[bv.module_type]??9) || av.name.localeCompare(bv.name)
}
function sortAlpha(a:Module,b:Module):number {
  const av=defaultVersion(a), bv=defaultVersion(b)
  return av.tier-bv.tier || av.name.localeCompare(bv.name)
}

export function buildModuleFilters(): FilterDef<Module,Record<string,Catalog[]>>[] {
  return [
    { key:"tier",label:"Tier",options:(items)=>tierOptions(items),match:(module,values)=>values.includes(defaultVersion(module).tier) },
    { key:"module_type",label:"Tipo",options:(items)=>typeOptions(items),match:(module,values)=>values.includes(defaultVersion(module).module_type) },
    { key:"constellation",label:"Constelación",options:constellationOptions,match:(module,values,links)=>(links[module.id]??[]).some((catalog)=>values.includes(catalog.id)) },
    { key:"tags",label:"Etiquetas",layout:"tags",options:(items)=>tagOptions(items),match:(module,values)=>tagMatches(module,values),renderOption:TagFilterOption },
  ]
}

export const modulesConfig: CatalogBrowserConfig<Module,Record<string,Catalog[]>> = {
  collection:"módulos",title:"Módulos",subtitle:"Explora todos los módulos de Astral Core.",load:fetchModules,getId:(module)=>module.id,
  searchMatch:(module,query)=>searchValues(module).some((value)=>value.toLowerCase().includes(query)),
  sortModes:[
    {key:"type",label:"Tipo",sort:sortType,groupBy:(module)=>`Tier ${defaultVersion(module).tier}`},
    {key:"catalog",label:"Constelación",sort:sortCatalog,groupBy:(module)=>`Tier ${defaultVersion(module).tier}`},
    {key:"alpha",label:"Alfabético",sort:sortAlpha,groupBy:(module)=>`Tier ${defaultVersion(module).tier}`},
  ],
  filters:buildModuleFilters(),ItemCard:ModuleItemCard,DetailView:ModuleDetail,
}
