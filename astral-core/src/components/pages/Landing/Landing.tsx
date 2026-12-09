import NavCard from "../../ui/NavCard"
import NavGrid from "../../ui/NavGrid"
import { LANDING_NAV } from "./config"
import "../../styles/Landing.scss"

export default function Landing() {
  return (
    <main className="landing-page">
      <h1 className="landing-title">Astral Core</h1>
      <p className="landing-subtitle" />
      <NavGrid columns={2} maxWidth={700}>
        {LANDING_NAV.map((item) => (
          <NavCard key={item.title} {...item} />
        ))}
      </NavGrid>
    </main>
  )
}