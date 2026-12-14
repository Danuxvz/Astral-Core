export function installDevRefresh() {
  if (!import.meta.env.DEV) return

  ;(window as any).refreshAstralContent = () => {
    localStorage.removeItem("astral_tags_last_fetch")
    localStorage.removeItem("astral_modules_last_fetch")
    localStorage.removeItem("astral_catalogs_last_fetch")
    localStorage.removeItem("astral_perks_last_fetch")
    localStorage.removeItem("astral_astral_cores_last_fetch")
    console.log("🔄 Content caches cleared — reloading…")
    window.location.reload()
  }

  console.log(
    "💡 Dev helper available: run `refreshAstralContent()` in the console " +
      "after changing Supabase data."
  )
}