import { useEffect, useMemo, useState } from "react"
import type { AstralCore, Catalog, Module } from "../../../../types/Types"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { useModuleStore } from "../../../../db/store/ModuleStore"
import ConstellationWheel from "./ConstellationWheel"
import ConstellationView from "./ConstellationView"
import "../../../styles/ConstellationsCatalog.scss"
import "../../../styles/CatalogVariantControls.scss"

export default function ConstellationsCatalog() {
  const loaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const catalogs = useCatalogStore((state) => state.catalogs)
  const coresByCatalog = useCatalogStore((state) => state.coresByCatalog)
  const catalogById = useCatalogStore((state) => state.catalogById)
  const modulesLoaded = useModuleStore((state) => state.loaded)
  const loadModules = useModuleStore((state) => state.load)
  const moduleById = useModuleStore((state) => state.byId)

  useEffect(() => {
    if (!loaded) void loadCatalogs()
    if (!modulesLoaded) void loadModules()
  }, [loaded, loadCatalogs, modulesLoaded, loadModules])

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const ringCatalogs = useMemo(() => catalogs
    .filter((catalog) => !catalog.is_central)
    .sort((a, b) => (a.alignment_position ?? 999) - (b.alignment_position ?? 999) || a.name.localeCompare(b.name)), [catalogs])
  const selectedCatalog: Catalog | undefined = selectedId ? catalogById[selectedId] : undefined
  const modulesForSelected: Module[] = useMemo(() => {
    if (!selectedCatalog) return []
    return (selectedCatalog.modules ?? [])
      .map((id) => moduleById[id])
      .filter((module): module is Module => Boolean(module))
  }, [selectedCatalog, moduleById])
  const coresForSelected: AstralCore[] = selectedCatalog ? coresByCatalog[selectedCatalog.id] ?? [] : []
  const handleSelect = (catalog: Catalog) => setSelectedId(catalog.id)
  const handleBack = () => setSelectedId(null)
  const handleNav = (delta: 1 | -1) => {
    if (!selectedCatalog || selectedCatalog.is_central) return
    const currentIndex = ringCatalogs.findIndex((catalog) => catalog.id === selectedCatalog.id)
    if (currentIndex < 0 || ringCatalogs.length === 0) return
    setSelectedId(ringCatalogs[(currentIndex + delta + ringCatalogs.length) % ringCatalogs.length].id)
  }

  if (!loaded) return <main className="constellations-page"><div className="constellations-loading">Cargando…</div></main>
  if (catalogs.length === 0) return <main className="constellations-page"><div className="constellations-empty">No hay constelaciones todavía.</div></main>

  return <main className="constellations-page">
    {selectedCatalog ? <ConstellationView
      catalog={selectedCatalog}
      cores={coresForSelected}
      modules={modulesForSelected}
      onBack={handleBack}
      onPrevious={() => handleNav(-1)}
      onNext={() => handleNav(1)}
    /> : <>
      <header className="constellations-page-header">
        <h1>Rueda de Constelaciones</h1>
      </header>
      <ConstellationWheel
        catalogs={catalogs}
        coresByCatalog={coresByCatalog}
        modulesById={moduleById}
        showModuleIcons
        onSelect={handleSelect}
      />
    </>}
  </main>
}
