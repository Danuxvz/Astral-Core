/**
 * Tints an image's white pixels to a color, keeping black pixels black.
 * Uses a luminance curve: L^2 lerp between black and target color.
 * Results are kept at the source image resolution so small UI renders retain detail.
 * Results cached by (src, color) for fast re-renders.
 */

const tintCache = new Map<string, string>()

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "")
  return [
    parseInt(clean.substring(0, 2), 16),
    parseInt(clean.substring(2, 4), 16),
    parseInt(clean.substring(4, 6), 16),
  ]
}

export function tintImage(
  src: string,
  color: string
): Promise<string> {
  const key = `${src}|${color}`
  const cached = tintCache.get(key)
  if (cached) return Promise.resolve(cached)

  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = "anonymous"
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas")
        // Tint at the image's native resolution. The browser handles display
        // scaling; generating a 24px canvas here permanently discards detail.
        const width = img.naturalWidth || img.width
        const height = img.naturalHeight || img.height
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext("2d")
        if (!ctx) {
          reject(new Error("no 2d ctx"))
          return
        }

        // Fit image preserving aspect
        ctx.drawImage(img, 0, 0, width, height)

        const imageData = ctx.getImageData(0, 0, width, height)
        const data = imageData.data
        const [tr, tg, tb] = hexToRgb(color)

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i]
          const g = data[i + 1]
          const b = data[i + 2]
          const a = data[i + 3]
          if (a === 0) continue

          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
          // Curve: black → 0, white → 1, sharper transition near white
          const t = Math.pow(lum, 2)

          data[i] = Math.round(tr * t)
          data[i + 1] = Math.round(tg * t)
          data[i + 2] = Math.round(tb * t)
        }

        ctx.putImageData(imageData, 0, 0)
        const result = canvas.toDataURL("image/png")
        tintCache.set(key, result)
        resolve(result)
      } catch (err) {
        reject(err)
      }
    }
    img.onerror = () => reject(new Error("Failed to load image"))
    img.src = src
  })
}