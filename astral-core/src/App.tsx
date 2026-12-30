import { lazy, Suspense } from "react"
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom"
import "./App.css"
import Background from "./components/Background"
import Header from "./components/pages/Header"
import ToastContainer from "./components/ui/ToastContainer"
import { installDevRefresh } from "./db/devRefresh"

// Keep the application shell small. Route-specific screens are downloaded only
// when visited instead of making the browser parse every studio/catalog page
// before the user can open Character Manager.
const Landing = lazy(() => import("./components/pages/Landing/Landing"))
const CatalogPage = lazy(() => import("./components/pages/Catalog/Catalog"))
const ConstellationsCatalog = lazy(() => import("./components/pages/Catalog/constellations/ConstellationsCatalog"))
const ModulesCatalog = lazy(() => import("./components/pages/Catalog/modules/ModulesCatalog"))
const PerksCatalog = lazy(() => import("./components/pages/Catalog/perks/PerksCatalog"))
const JobsCatalog = lazy(() => import("./components/pages/Catalog/jobs/JobsCatalog"))
const SkillListPage = lazy(() => import("./components/pages/Catalog/skills/SkillListPage"))
const ItemListPage = lazy(() => import("./components/pages/Catalog/items/ItemsCatalog"))
const CatalogPlaceholder = lazy(() => import("./components/pages/Catalog/pages/CatalogPlaceholder"))
const CreatorHub = lazy(() => import("./components/pages/Studio/CreatorHub"))
const ModuleStudioPage = lazy(() => import("./components/pages/Studio/modules/ModuleStudioPage"))
const SkillStudioPage = lazy(() => import("./components/pages/Studio/skills/SkillStudioPage"))
const JobStudioPage = lazy(() => import("./components/pages/Studio/jobs/JobStudioPage"))
const TagStudioPage = lazy(() => import("./components/pages/Studio/tags/TagStudioPage"))
const PerkStudioPage = lazy(() => import("./components/pages/Studio/perks/PerkStudioPage"))
const ItemStudioPage = lazy(() => import("./components/pages/Studio/items/ItemStudioPage"))
const AstralCoreStudioPage = lazy(() => import("./components/pages/Studio/astral-cores/AstralCoreStudioPage"))
const StatTreeStudioPage = lazy(() => import("./components/pages/Studio/stat-trees/StatTreeStudioPage"))
const NpcStudioPage = lazy(() => import("./components/pages/Studio/characters/NpcStudioPage"))
const CharacterCatalogPage = lazy(() => import("./components/pages/Catalog/characters/CharacterCatalogPage"))
const ComingSoon = lazy(() => import("./components/pages/ComingSoon"))
const CharacterManagerPage = lazy(() => import("./components/pages/CharacterManager/CharacterManagerPage"))
const TagTest = lazy(() => import("./components/dev/TagTest"))
if (import.meta.env.DEV) installDevRefresh()

function Shell() {
  const location = useLocation()
  const isCharacterManager = location.pathname.startsWith("/characters")

  return (
    <div className={`app-shell${isCharacterManager ? " app-shell-character-manager" : ""}`}>
      {!isCharacterManager && <Background />}
      {!isCharacterManager && <Header />}
      <div className={isCharacterManager ? "app-main app-main-character-manager" : "app-main"}>
        <Suspense fallback={<div className={isCharacterManager ? "character-manager-route-loading" : "app-route-loading"} role="status">Loading…</div>}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/catalogs" element={<CatalogPage />} />
          <Route path="/catalogs/constellations" element={<ConstellationsCatalog />} />
          <Route path="/catalogs/modules" element={<ModulesCatalog />} />
          <Route path="/catalogs/perks" element={<PerksCatalog />} />
          <Route path="/catalogs/jobs" element={<JobsCatalog />} />
          <Route path="/catalogs/skills" element={<SkillListPage />} />
          <Route path="/catalogs/items" element={<ItemListPage />} />
          <Route path="/catalogs/characters" element={<CharacterCatalogPage />} />
          <Route path="/catalogs/:category" element={<CatalogPlaceholder />} />
          <Route path="/characters" element={<CharacterManagerPage />} />
          <Route path="/studio" element={<CreatorHub />} />
          <Route path="/studio/module" element={<ModuleStudioPage />} />
          <Route path="/studio/skill" element={<SkillStudioPage />} />
          <Route path="/studio/tag" element={<TagStudioPage />} />
          <Route path="/studio/job" element={<JobStudioPage />} />
          <Route path="/studio/perk" element={<PerkStudioPage />} />
          <Route path="/studio/item" element={<ItemStudioPage />} />
          <Route path="/studio/astral-core" element={<AstralCoreStudioPage />} />
          <Route path="/studio/stat-tree" element={<StatTreeStudioPage />} />
          <Route path="/studio/npc" element={<NpcStudioPage />} />
          <Route path="/studio/:type/new" element={<ComingSoon title="Content Creator" />} />
          <Route path="/rules" element={<ComingSoon title="Rules" />} />
          <Route path="/wiki/:slug" element={<ComingSoon title="Wiki" />} />
          {import.meta.env.DEV && <Route path="/dev/tags" element={<TagTest />} />}
          <Route path="*" element={<ComingSoon title="Not Found" />} />
        </Routes>
        </Suspense>
      </div>
      <ToastContainer />
    </div>
  )
}

function App() {
  return <BrowserRouter><Shell /></BrowserRouter>
}

export default App
