import { useEffect, useMemo, useState } from "react"
import type { AstralCore, Catalog, Module } from "../../../../types/Types"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { useModuleStore } from "../../../../db/store/ModuleStore"
import ConstellationWheel from "./ConstellationWheel"
import ConstellationView from "./ConstellationView"
import "../../../styles/ConstellationsCatalog.scss"

export default function ConstellationsCatalog() {
  const loaded = useCatalogStore((s) => s.loaded)
  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const catalogs = useCatalogStore((s) => s.catalogs)
  const coresByCatalog = useCatalogStore((s) => s.coresByCatalog)
  const catalogById = useCatalogStore((s) => s.catalogById)

  const modulesLoaded = useModuleStore((s) => s.loaded)
  const loadModules = useModuleStore((s) => s.load)
  const moduleById = useModuleStore((s) => s.byId)

  useEffect(() => {
    if (!loaded) loadCatalogs()
    if (!modulesLoaded) loadModules()
  }, [loaded, loadCatalogs, modulesLoaded, loadModules])

  const [selectedId, setSelectedId] = useState<string | null>(null)

  // Ring catalogs (excludes central hub)
  const ringCatalogs = useMemo(() => {
    return catalogs
      .filter((c) => !c.is_central)
      .sort((a, b) => {
        const ap = a.alignment_position ?? 999
        const bp = b.alignment_position ?? 999
        if (ap !== bp) return ap - bp
        return a.name.localeCompare(b.name)
      })
  }, [catalogs])

  const selectedCatalog: Catalog | undefined = selectedId
    ? catalogById[selectedId]
    : undefined

  const modulesForSelected: Module[] = useMemo(() => {
    if (!selectedCatalog) return []
    const ids = selectedCatalog.modules ?? []
    return ids
      .map((id) => moduleById[id])
      .filter((m): m is Module => Boolean(m))
  }, [selectedCatalog, moduleById])

  const coresForSelected: AstralCore[] = selectedCatalog
    ? coresByCatalog[selectedCatalog.id] ?? []
    : []

  const handleSelect = (catalog: Catalog) => {
    setSelectedId(catalog.id)
  }

  const handleBack = () => setSelectedId(null)

  // Navigate only through ring catalogs (skip Abyssal)
  const handleNav = (delta: 1 | -1) => {
    if (!selectedCatalog) return
    if (selectedCatalog.is_central) return

    const currentIdx = ringCatalogs.findIndex(
      (c) => c.id === selectedCatalog.id
    )
    if (currentIdx === -1) return

    const nextIdx =
      (currentIdx + delta + ringCatalogs.length) % ringCatalogs.length
    setSelectedId(ringCatalogs[nextIdx].id)
  }

  if (!loaded) {
    return (
      <main className="constellations-page">
        <div className="constellations-loading">Cargando…</div>
      </main>
    )
  }

  if (catalogs.length === 0) {
    return (
      <main className="constellations-page">
        <div className="constellations-empty">
          No hay constelaciones todavía.
        </div>
      </main>
    )
  }

  return (
    <main className="constellations-page">
      {selectedCatalog ? (
        <ConstellationView
          catalog={selectedCatalog}
          cores={coresForSelected}
          modules={modulesForSelected}
          onBack={handleBack}
          onPrevious={() => handleNav(-1)}
          onNext={() => handleNav(1)}
        />
      ) : (
        <>
          <header className="constellations-page-header">
            <h1>Rueda de Constelaciones</h1>
            <p>
              Selecciona una constelación para explorar sus módulos y
              astral cores.
            </p>
          </header>
          <ConstellationWheel
            catalogs={catalogs}
            coresByCatalog={coresByCatalog}
            onSelect={handleSelect}
          />
        </>
      )}
    </main>
  )
}