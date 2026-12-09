import { useLocation } from "react-router-dom"
import "../styles/ComingSoon.scss"

interface ComingSoonProps {
  title?: string
}

export default function ComingSoon({ title }: ComingSoonProps) {
  const { pathname } = useLocation()
  return (
    <main className="coming-soon">
      <h1>{title ?? pathname}</h1>
      <p>Coming soon.</p>
    </main>
  )
}