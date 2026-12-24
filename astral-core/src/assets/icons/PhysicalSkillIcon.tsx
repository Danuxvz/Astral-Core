import type { SVGProps } from "react"

export default function PhysicalSkillIcon(props: SVGProps<SVGSVGElement>) {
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
      <path d="M19.6 3.2c-3.1-.2-5.1.7-7.1 2.7L7.2 11.2l5.6 5.6 5.3-5.3c2-2 2.9-4 2.7-7.1l-1.2-1.2Z" />
      <path d="m7.2 11.2-2.1 2.1m5.6 1.4-2.1 2.1m-4.2-4.2-2.1 2.1 5.6 5.6 2.1-2.1" />
      <path d="m14.8 9.2.1.1" />
    </svg>
  )
}
