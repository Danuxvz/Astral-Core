import { useRef, useState } from "react"
import ModuleIcon from "./ModuleIcon"
import "../styles/IconUploader.scss"

interface IconUploaderProps {
  value: string
  onChange: (dataUrl: string) => void
  previewColor?: string
  previewTint?: boolean
  size?: number
  processingPreset?: "icon" | "portrait"
}

const MAX_SOURCE_FILE_SIZE = 12 * 1024 * 1024
const ICON_OUTPUT_BYTES = 180 * 1024
const ICON_OUTPUT_DIMENSIONS = [192, 176, 160, 144]
const ICON_WEBP_QUALITIES = [0.84, 0.8, 0.76, 0.72]
// Character portraits are shown at up to 160px, so retaining a 512px source
// gives them enough detail on high-density screens without storing originals.
const PORTRAIT_OUTPUT_BYTES = 480 * 1024
const PORTRAIT_OUTPUT_DIMENSIONS = [768, 640, 576, 512, 448]
const PORTRAIT_WEBP_QUALITIES = [0.88, 0.85, 0.82, 0.78, 0.74]

function dataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1)
  return Math.floor(base64.length * 3 / 4)
}

function loadImage(file: File): Promise<{ image: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => resolve({ image, objectUrl })
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error("No se pudo abrir la imagen seleccionada."))
    }
    image.src = objectUrl
  })
}

async function processFile(file: File, processingPreset: "icon" | "portrait"): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Selecciona un archivo de imagen válido.")
  }
  if (file.size > MAX_SOURCE_FILE_SIZE) {
    throw new Error("La imagen original supera los 12 MB. Elige una imagen más pequeña.")
  }

  const { image, objectUrl } = await loadImage(file)
  try {
    const canvas = document.createElement("canvas")
    const context = canvas.getContext("2d")
    if (!context) throw new Error("No se pudo procesar la imagen en este navegador.")

    const maxOutputBytes = processingPreset === "portrait" ? PORTRAIT_OUTPUT_BYTES : ICON_OUTPUT_BYTES
    const outputDimensions = processingPreset === "portrait" ? PORTRAIT_OUTPUT_DIMENSIONS : ICON_OUTPUT_DIMENSIONS
    const qualities = processingPreset === "portrait" ? PORTRAIT_WEBP_QUALITIES : ICON_WEBP_QUALITIES

    let smallestCandidate: string | null = null
    for (const dimension of outputDimensions) {
      const scale = Math.min(dimension / image.naturalWidth, dimension / image.naturalHeight, 1)
      const width = Math.max(1, Math.round(image.naturalWidth * scale))
      const height = Math.max(1, Math.round(image.naturalHeight * scale))
      canvas.width = width
      canvas.height = height
      context.clearRect(0, 0, width, height)
      context.drawImage(image, 0, 0, width, height)

      for (const quality of qualities) {
        const webp = canvas.toDataURL("image/webp", quality)
        // Some browsers silently return PNG when WebP encoding is unavailable.
        const candidate = webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png")
        smallestCandidate = candidate
        if (dataUrlBytes(candidate) <= maxOutputBytes) return candidate
        if (!candidate.startsWith("data:image/webp")) break
      }
    }

    if (smallestCandidate && dataUrlBytes(smallestCandidate) <= maxOutputBytes) return smallestCandidate
    throw new Error("La imagen sigue siendo demasiado pesada después de comprimirla. Prueba con otra imagen más simple.")
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export default function IconUploader({
  value,
  onChange,
  previewColor,
  previewTint,
  size = 64,
  processingPreset = "icon",
}: IconUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    setError(null)
    const file = event.target.files?.[0]
    if (!file) return

    setIsProcessing(true)
    try {
      const dataUrl = await processFile(file, processingPreset)
      onChange(dataUrl)
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "No se pudo cargar la imagen.")
    } finally {
      setIsProcessing(false)
      if (inputRef.current) inputRef.current.value = ""
    }
  }

  const tintColor = previewTint && previewColor ? previewColor : undefined

  return (
    <div className={`icon-uploader${error ? " has-error" : ""}`}>
      <div className="icon-uploader-box">
        <button
          type="button"
          className="icon-uploader-preview"
          onClick={() => inputRef.current?.click()}
          title={value ? "Cambiar icono" : "Añadir icono"}
          disabled={isProcessing}
          style={{ width: size, height: size }}
        >
          {value ? (
            <ModuleIcon icon={value} alt="" size={size} tintColor={tintColor} />
          ) : (
            <span className="icon-uploader-placeholder">{isProcessing ? "…" : "+"}</span>
          )}
        </button>

        {value && (
          <button
            type="button"
            className="icon-uploader-clear"
            onClick={(event) => {
              event.stopPropagation()
              onChange("")
            }}
            aria-label="Quitar icono"
            title="Quitar icono"
          >
            ×
          </button>
        )}
        {error && <div className="icon-uploader-error" role="alert">{error}</div>}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFile}
        style={{ display: "none" }}
      />
    </div>
  )
}
