import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom"
import "./App.css"
import Background from "./components/Background"
import Header from "./components/pages/Header"
import Landing from "./components/pages/Landing/Landing"
import CatalogPage from "./components/pages/Catalog/Catalog"
import ConstellationsCatalog from "./components/pages/Catalog/constellations/ConstellationsCatalog"
import ModulesCatalog from "./components/pages/Catalog/modules/ModulesCatalog"
import PerksCatalog from "./components/pages/Catalog/perks/PerksCatalog"
import JobsCatalog from "./components/pages/Catalog/jobs/JobsCatalog"
import SkillListPage from "./components/pages/Catalog/skills/SkillListPage"
import ItemListPage from "./components/pages/Catalog/items/ItemsCatalog"
import CatalogPlaceholder from "./components/pages/Catalog/pages/CatalogPlaceholder"
import CreatorHub from "./components/pages/Studio/CreatorHub"
import ModuleStudioPage from "./components/pages/Studio/modules/ModuleStudioPage"
import SkillStudioPage from "./components/pages/Studio/skills/SkillStudioPage"
import JobStudioPage from "./components/pages/Studio/jobs/JobStudioPage"
import TagStudioPage from "./components/pages/Studio/tags/TagStudioPage"
import PerkStudioPage from "./components/pages/Studio/perks/PerkStudioPage"
import ItemStudioPage from "./components/pages/Studio/items/ItemStudioPage"
import AstralCoreStudioPage from "./components/pages/Studio/astral-cores/AstralCoreStudioPage"
import StatTreeStudioPage from "./components/pages/Studio/stat-trees/StatTreeStudioPage"
import ComingSoon from "./components/pages/ComingSoon"
import CharacterManagerPage from "./components/pages/CharacterManager/CharacterManagerPage"
import TagTest from "./components/dev/TagTest"
import ToastContainer from "./components/ui/ToastContainer"
import { installDevRefresh } from "./db/devRefresh"

if (import.meta.env.DEV) installDevRefresh()

function Shell() {
  const location = useLocation()
  const isCharacterManager = location.pathname.startsWith("/characters")

  return (
    <div className={`app-shell${isCharacterManager ? " app-shell-character-manager" : ""}`}>
      {!isCharacterManager && <Background />}
      {!isCharacterManager && <Header />}
      <div className={isCharacterManager ? "app-main app-main-character-manager" : "app-main"}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/catalogs" element={<CatalogPage />} />
          <Route path="/catalogs/constellations" element={<ConstellationsCatalog />} />
          <Route path="/catalogs/modules" element={<ModulesCatalog />} />
          <Route path="/catalogs/perks" element={<PerksCatalog />} />
          <Route path="/catalogs/jobs" element={<JobsCatalog />} />
          <Route path="/catalogs/skills" element={<SkillListPage />} />
          <Route path="/catalogs/items" element={<ItemListPage />} />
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
          <Route path="/studio/:type/new" element={<ComingSoon title="Content Creator" />} />
          <Route path="/rules" element={<ComingSoon title="Rules" />} />
          <Route path="/wiki/:slug" element={<ComingSoon title="Wiki" />} />
          {import.meta.env.DEV && <Route path="/dev/tags" element={<TagTest />} />}
          <Route path="*" element={<ComingSoon title="Not Found" />} />
        </Routes>
      </div>
      <ToastContainer />
    </div>
  )
}

function App() {
  return <BrowserRouter><Shell /></BrowserRouter>
}

export default App
