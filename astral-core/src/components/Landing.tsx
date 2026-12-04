import './styles/Landig.scss'

const cards = [
  {
    title: 'Character Manager',
    description: 'Create, edit, and sync your characters',
    color: '#c0392b',
    link: '/characters',
  },
  {
    title: 'Creation Studio',
    description: 'Design custom modules, perks, and skills',
    color: '#d4a017',
    link: '/studio',
  },
  {
    title: 'Catalogs',
    description: 'Browse all Astral Core content',
    color: '#2c6e91',
    link: '/catalogs',
  },
  {
    title: 'Rules',
    description: 'Read the rulebook and reference guide',
    color: '#b34180',
    link: '/rules',
  },
]

export default function Landing() {
  const handleClick = (link: string) => {
    // For now, just log – will replace with navigation later
    console.log(`Navigate to ${link}`)
    // window.location.href = link
  }

  return (
    <main className="landing-page">
      <h1 className="landing-title">Astral Core</h1>
      <p className="landing-subtitle">Choose your path</p>
      <div className="landing-grid">
        {cards.map((card) => (
          <button
            key={card.title}
            className="landing-card"
            style={{ '--card-color': card.color } as React.CSSProperties}
            onClick={() => handleClick(card.link)}
          >
            <h2 className="card-title">{card.title}</h2>
            <p className="card-description">{card.description}</p>
          </button>
        ))}
      </div>
    </main>
  )
}