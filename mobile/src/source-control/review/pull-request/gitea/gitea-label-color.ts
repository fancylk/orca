import type { MobileColorScheme } from '../../../../theme/mobile-theme'

export type GiteaLabelColors = {
  backgroundColor: string
  borderColor: string
  textColor: string
}

type Rgb = readonly [number, number, number]

const DARK_SURFACE: Rgb = [38, 38, 38]
const LIGHT_SURFACE: Rgb = [255, 255, 255]
const DARK_TARGET: Rgb = [255, 255, 255]
const LIGHT_TARGET: Rgb = [17, 17, 17]
const MIN_CONTRAST_RATIO = 4.5

function parseHexColor(raw: string): Rgb | null {
  const cleaned = raw.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return [
      Number.parseInt(cleaned[0] + cleaned[0], 16),
      Number.parseInt(cleaned[1] + cleaned[1], 16),
      Number.parseInt(cleaned[2] + cleaned[2], 16)
    ]
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return [
      Number.parseInt(cleaned.slice(0, 2), 16),
      Number.parseInt(cleaned.slice(2, 4), 16),
      Number.parseInt(cleaned.slice(4, 6), 16)
    ]
  }
  return null
}

function channelLuminance(channel: number): number {
  const s = channel / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

export function relativeLuminance(rgb: Rgb): number {
  return (
    0.2126 * channelLuminance(rgb[0]) +
    0.7152 * channelLuminance(rgb[1]) +
    0.0722 * channelLuminance(rgb[2])
  )
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

function mixRgb(from: Rgb, to: Rgb, factor: number): Rgb {
  return [
    Math.round(from[0] + (to[0] - from[0]) * factor),
    Math.round(from[1] + (to[1] - from[1]) * factor),
    Math.round(from[2] + (to[2] - from[2]) * factor)
  ]
}

function toHex([r, g, b]: Rgb): string {
  const hex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0')
  return `#${hex(r)}${hex(g)}${hex(b)}`
}

/**
 * Adapt a Gitea label hex color to light or dark surfaces while preserving hue and enforcing WCAG AA contrast.
 */
export function resolveGiteaLabelColors(
  hex: string,
  scheme: MobileColorScheme
): GiteaLabelColors | null {
  const rgb = parseHexColor(hex)
  if (!rgb) {
    return null
  }
  const surface = scheme === 'dark' ? DARK_SURFACE : LIGHT_SURFACE
  const target = scheme === 'dark' ? DARK_TARGET : LIGHT_TARGET
  const bgAlpha = scheme === 'dark' ? 0.18 : 0.14
  const effectiveBg = mixRgb(surface, rgb, bgAlpha)

  let textRgb = rgb
  if (contrastRatio(textRgb, effectiveBg) < MIN_CONTRAST_RATIO) {
    let low = 0
    let high = 1
    for (let step = 0; step < 12; step += 1) {
      const mid = (low + high) / 2
      if (contrastRatio(mixRgb(rgb, target, mid), effectiveBg) >= MIN_CONTRAST_RATIO) {
        high = mid
      } else {
        low = mid
      }
    }
    textRgb = mixRgb(rgb, target, high)
  }

  return {
    backgroundColor: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${bgAlpha})`,
    borderColor: `rgba(${textRgb[0]}, ${textRgb[1]}, ${textRgb[2]}, 0.45)`,
    textColor: toHex(textRgb)
  }
}
