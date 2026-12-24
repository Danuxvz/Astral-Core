import type { SVGProps } from "react"

export default function MagicalSkillIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      {...props}
    >
      <path d="m12 2.5 2.1 6.1 6.1 2.1-6.1 2.1-2.1 6.1-2.1-6.1-6.1-2.1 6.1-2.1L12 2.5Z" />
      <path d="M19.2 16.2v4.3m-2.1-2.1h4.2M4.8 3.5v3.2M3.2 5.1h3.2" />
    </svg>
  )
}
