import type {
  InputHTMLAttributes,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react"
import "../styles/FormControls.scss"

function controlClass(base: string, className?: string) {
  return [base, className].filter(Boolean).join(" ")
}

export function FormInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={controlClass("form-control-input", className)} />
}

export function FormSelect({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={controlClass("form-control-select", className)}>
      {children}
    </select>
  )
}

export function FormTextarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={controlClass("form-control-textarea", className)} />
}
