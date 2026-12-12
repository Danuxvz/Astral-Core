import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom"
import "./App.css"
import Background from "./components/Background"
import Header from "./components/pages/Header"
import Landing from "./components/pages/Landing/Landing"
import CatalogPage from "./components/pages/Catalog/Catalog"
import ModulesCatalog from "./components/pages/Catalog/modules/ModulesCatalog"
import CatalogPlaceholder from "./components/pages/Catalog/pages/CatalogPlaceholder"
import ComingSoon from "./components/pages/ComingSoon"
import TagTest from "./components/dev/TagTest"
import { useTagStore } from "./db/store/TagStore"
import type { Tag as TagModel } from "./types/Types"

/* ─── DEV ONLY: seed mock tags so Tag/RichText render without Supabase ─── */
if (import.meta.env.DEV) {
  const MOCK_TAGS: TagModel[] = [
    // ── Default (no category) ─────────────────────────────
    {
      id: "mock-mig",
      slug: "mig",
      name: "MIG",
      description: "Might — raw physical power",
      bg_color: "#c0392b",
      text_color: "#ffffff",
      wiki_slug: "might",
      created_by: "system",
    },
    {
      id: "mock-dex",
      slug: "dex",
      name: "DEX",
      description: "Dexterity — agility and reflexes",
      bg_color: "#2c6e91",
      text_color: "#ffffff",
      wiki_slug: "dexterity",
      created_by: "system",
    },
    {
      id: "mock-impr",
      slug: "impr",
      name: "IMPR",
      description: "Improvisation — creative problem solving",
      bg_color: "#b34180",
      text_color: "#ffffff",
      wiki_slug: "improvisation",
      created_by: "system",
    },
    {
      id: "mock-range",
      slug: "range",
      name: "Range",
      description: "Effective at {value} units",
      bg_color: "#d4a017",
      text_color: "#000000",
      wiki_slug: "range",
      created_by: "system",
    },

    // ── cost (default category, used in the spec example) ─
    {
      id: "mock-cost",
      slug: "cost",
      name: "Cost",
      description:
        "A type of restriction that requires you to pay {value} in order to activate the module. The cost must be paid first. If the cost is not paid, the skill that contains this module can still be activated, omitting the effect of the module.",
      wiki_slug: "cost",
      created_by: "system",
    },

    // ── Category: reaction ────────────────────────────────
    {
      id: "mock-reaction",
      slug: "reaction",
      name: "Reaction",
      description: "Allows user to act out of turn.",
      category: "reaction",
      wiki_slug: "reaction",
      created_by: "system",
    },

    // ── Category: restriction ─────────────────────────────
    {
      id: "mock-restriction",
      slug: "restriction",
      name: "Restriction",
      description:
        "Can't be activated unless the following requirements are met: {requirement}",
      category: "restriction",
      wiki_slug: "restriction",
      created_by: "system",
    },

    // ── Category: requirement ─────────────────────────────
    {
      id: "mock-requirement",
      slug: "requirement",
      name: "Requirement",
      description:
        "This won't be activated unless the following cost is paid: {cost}",
      category: "requirement",
      wiki_slug: "requirement",
      created_by: "system",
    },
  ]

  const map: Record<string, TagModel> = {}
  for (const t of MOCK_TAGS) map[t.slug] = t

  useTagStore.setState({
    tagsBySlug: map,
    loaded: true,
    isLoading: false,
    error: null,
  })
}

/* ─── Page title derivation — handles static + dynamic routes ───────── */
function getPageTitle(pathname: string): string {
  if (pathname === "/") return ""
  if (pathname === "/catalogs") return "Catalogs"
  if (pathname.startsWith("/catalogs/")) {
    const sub = pathname.replace("/catalogs/", "")
    return `Catalogs / ${sub.charAt(0).toUpperCase() + sub.slice(1)}`
  }
  if (pathname.startsWith("/dev/")) {
    return `Dev / ${pathname.replace("/dev/", "")}`
  }
  return ""
}

function Shell() {
  const { pathname } = useLocation()
  return (
    <>
      <Background />
      <Header pageTitle={getPageTitle(pathname)} />
      <Routes>
        <Route path="/" element={<Landing />} />

        <Route path="/catalogs" element={<CatalogPage />} />
        <Route path="/catalogs/modules" element={<ModulesCatalog />} />
        <Route path="/catalogs/:category" element={<CatalogPlaceholder />} />

        <Route path="/characters" element={<ComingSoon title="Character Manager" />} />
        <Route path="/studio" element={<ComingSoon title="Creation Studio" />} />
        <Route path="/rules" element={<ComingSoon title="Rules" />} />

        <Route path="/wiki/:slug" element={<ComingSoon title="Wiki" />} />

        {import.meta.env.DEV && (
          <Route path="/dev/tags" element={<TagTest />} />
        )}

        <Route path="*" element={<ComingSoon title="Not Found" />} />
      </Routes>
    </>
  )
}

function App() {
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  )
}

export default App