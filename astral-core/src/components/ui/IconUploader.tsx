import { useRef, useState } from "react"
import ModuleIcon from "./ModuleIcon"
import "../styles/IconUploader.scss"

interface IconUploaderProps {
  value: string
  onChange: (dataUrl: string) => void
  previewColor?: string
  previewTint?: boolean
  size?: number
}

const MAX_FILE_SIZE = 200 * 1024  // 200 KB
const MAX_DIMENSION = 128  // px

async function processFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Debe ser una imagen")
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(
      `Imagen demasiado grande (máx ${MAX_FILE_SIZE / 1024} KB)`
    )
  }

  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement("canvas")
      canvas.width = MAX_DIMENSION
      canvas.height = MAX_DIMENSION
      const ctx = canvas.getContext("2d")
      if (!ctx) {
        reject(new Error("no 2d ctx"))
        return
      }

      const scale = Math.min(
        MAX_DIMENSION / img.width,
        MAX_DIMENSION / img.height
      )
      const w = Math.round(img.width * scale)
      const h = Math.round(img.height * scale)
      const x = Math.round((MAX_DIMENSION - w) / 2)
      const y = Math.round((MAX_DIMENSION - h) / 2)

      ctx.drawImage(img, x, y, w, h)
      resolve(canvas.toDataURL("image/png"))
    }
    img.onerror = () => reject(new Error("No se pudo cargar la imagen"))
    img.src = URL.createObjectURL(file)
  })
}

export default function IconUploader({
  value,
  onChange,
  previewColor,
  previewTint,
  size = 64,
}: IconUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null)
    const file = e.target.files?.[0]
    if (!file) return

    try {
      const dataUrl = await processFile(file)
      onChange(dataUrl)
    } catch (err: any) {
      setError(err.message || "Error al cargar la imagen")
    }
    if (inputRef.current) inputRef.current.value = ""
  }

  const tintColor =
    previewTint && previewColor ? previewColor : undefined

  return (
    <div className="icon-uploader">
      <div className="icon-uploader-box">
        <button
          type="button"
          className="icon-uploader-preview"
          onClick={() => inputRef.current?.click()}
          title={value ? "Cambiar icono" : "Añadir icono"}
        >
          {value ? (
            <ModuleIcon
              icon={value}
              alt=""
              size={size}
              tintColor={tintColor}
            />
          ) : (
            <span className="icon-uploader-placeholder">+</span>
          )}
        </button>

        {value && (
          <button
            type="button"
            className="icon-uploader-clear"
            onClick={(e) => {
              e.stopPropagation()
              onChange("")
            }}
            aria-label="Quitar icono"
            title="Quitar icono"
          >
            ×
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFile}
        style={{ display: "none" }}
      />

      {error && <div className="icon-uploader-error">{error}</div>}
    </div>
  )
}