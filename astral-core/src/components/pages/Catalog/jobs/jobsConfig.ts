import type {
  CatalogBrowserConfig,
  FilterDef,
  FilterOption,
  Catalog,
} from "../../../../types/Types"
import type { Job } from "../../../../types/Types"
import { fetchJobs } from "../../../../services/JobService"
import JobItemCard from "./JobItemCard"
import JobDetail from "./JobDetail"

/** Sentinel value for jobs with no constellation ("Origen"). */
const ORIGEN_SLUG = "__origen__"

type CatalogById = Record<string, Catalog>

/* ---- Filter option builders ---- */

function constellationOptions(
  items: Job[],
  catalogById: CatalogById
): FilterOption[] {
  const seen = new Set<string>()
  let hasOrigen = false

  for (const job of items) {
    if (!job.catalog_id) {
      hasOrigen = true
      continue
    }
    if (catalogById[job.catalog_id]) seen.add(job.catalog_id)
  }

  const options: FilterOption[] = [...seen]
    .map((id) => ({ value: id, label: catalogById[id].name }))
    .sort((a, b) => a.label.localeCompare(b.label))

  if (hasOrigen) {
    options.push({ value: ORIGEN_SLUG, label: "Origen" })
  }

  return options
}

/* ---- Sort helpers ---- */

const SORT_LAST = "\uffff"

function constellationName(job: Job, catalogById: CatalogById): string {
  if (!job.catalog_id) return SORT_LAST
  return catalogById[job.catalog_id]?.name ?? SORT_LAST
}

function byConstellationThenName(
  a: Job,
  b: Job,
  catalogById: CatalogById
): number {
  const aName = constellationName(a, catalogById)
  const bName = constellationName(b, catalogById)

  const byConst = aName.localeCompare(bName)
  if (byConst !== 0) return byConst

  return a.name.localeCompare(b.name)
}

function alphabeticalJob(a: Job, b: Job): number {
  return a.name.localeCompare(b.name)
}

/** Filters reusable by the studio page. */
export function buildJobFilters(): FilterDef<Job, CatalogById>[] {
  return [
    {
      key: "constellation",
      label: "Constelación",
      options: constellationOptions,
      match: (job, values) => {
        if (!job.catalog_id) return values.includes(ORIGEN_SLUG)
        return values.includes(job.catalog_id)
      },
    },
  ]
}

/* ---- Config ---- */

export const jobsConfig: CatalogBrowserConfig<Job, CatalogById> = {
  collection: "jobs",
  title: "Oficios",
  subtitle: "Explora todos los oficios disponibles en Astral Core.",

  load: fetchJobs,
  getId: (j) => j.id,

  searchMatch: (j, q) =>
    j.name.toLowerCase().includes(q) ||
    j.description.toLowerCase().includes(q) ||
    j.effects.toLowerCase().includes(q),

  sortModes: [
    {
      key: "constellation",
      label: "Constelación",
      sort: byConstellationThenName,
    },
    {
      key: "alpha",
      label: "Alfabético",
      sort: alphabeticalJob,
    },
  ],

  filters: buildJobFilters(),

  ItemCard: JobItemCard,
  DetailView: JobDetail,
}