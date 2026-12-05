// Canvas rendering for the 1080×1350 share card. Pure-ish drawing code; the text fitting and
// formatting it relies on lives in text.ts and is unit-tested there.
import type { ShareCardData } from './cardData'
import { collapseLines, fittingCount, truncateText, wrapText } from './text'

export const SHARE_WIDTH = 1080
export const SHARE_HEIGHT = 1350

const PAD = 72
const FONT_FAMILY = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
const COLORS = {
  bg: '#09090b',
  surface: '#18181b',
  border: '#3f3f46',
  text: '#fafafa',
  muted: '#a1a1aa',
  accent: '#a3e635',
  warning: '#fbbf24',
}

const font = (size: number, weight = 400) => `${weight} ${size}px ${FONT_FAMILY}`

function fillRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fillStyle = color
  ctx.fill()
}

function strokeRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string, width = 2) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

export function drawShareCard(ctx: CanvasRenderingContext2D, data: ShareCardData): void {
  const width = SHARE_WIDTH
  const contentWidth = width - PAD * 2
  ctx.textBaseline = 'alphabetic'

  // Background + a soft lime glow in the corner.
  ctx.fillStyle = COLORS.bg
  ctx.fillRect(0, 0, SHARE_WIDTH, SHARE_HEIGHT)
  const glow = ctx.createRadialGradient(width - 60, 20, 10, width - 60, 20, 430)
  glow.addColorStop(0, 'rgba(163, 230, 53, 0.16)')
  glow.addColorStop(1, 'rgba(163, 230, 53, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, width, 560)

  // Accent bar + section kicker.
  fillRoundRect(ctx, PAD, 84, 84, 8, 4, COLORS.accent)
  ctx.font = font(26, 600)
  ctx.fillStyle = COLORS.muted
  ctx.fillText('WORKOUT', PAD, 154)

  // Title, up to two lines.
  ctx.font = font(76, 700)
  ctx.fillStyle = COLORS.text
  const titleLines = collapseLines(wrapText(data.title, contentWidth, (text) => ctx.measureText(text).width), 2)
  let y = 238
  for (const line of titleLines) {
    ctx.fillText(line, PAD, y)
    y += 84
  }

  ctx.font = font(32, 400)
  ctx.fillStyle = COLORS.muted
  ctx.fillText(data.date, PAD, y + 2)
  y += 62

  // Stats card.
  const statHeight = 154
  fillRoundRect(ctx, PAD, y, contentWidth, statHeight, 26, COLORS.surface)
  strokeRoundRect(ctx, PAD, y, contentWidth, statHeight, 26, `${COLORS.border}80`)
  const columnWidth = contentWidth / 3
  data.stats.slice(0, 3).forEach((stat, i) => {
    const x = PAD + 32 + columnWidth * i
    ctx.font = font(44, 700)
    ctx.fillStyle = COLORS.text
    const value = truncateText(stat.value, columnWidth - 64, (text) => ctx.measureText(text).width)
    ctx.fillText(value, x, y + 72)
    ctx.font = font(24, 500)
    ctx.fillStyle = COLORS.muted
    ctx.fillText(stat.label, x, y + 112)
  })
  y += statHeight + 56

  // PRs: one compact line per exercise that had one.
  if (data.prs.length > 0) {
    ctx.font = font(24, 700)
    ctx.fillStyle = COLORS.warning
    ctx.fillText('PERSONAL RECORDS', PAD, y)
    y += 48

    const maxGroups = 4
    const shown = data.prs.slice(0, maxGroups)
    const nameMax = contentWidth * 0.46
    for (const pr of shown) {
      ctx.font = font(28, 600)
      ctx.fillStyle = COLORS.text
      const name = truncateText(pr.name, nameMax, (text) => ctx.measureText(text).width)
      ctx.fillText(name, PAD, y)
      const detailX = PAD + ctx.measureText(name).width + 18
      ctx.font = font(26, 400)
      ctx.fillStyle = COLORS.muted
      const detail = truncateText(pr.detail, PAD + contentWidth - detailX, (text) => ctx.measureText(text).width)
      ctx.fillText(detail, detailX, y)
      y += 44
    }
    if (data.prs.length > maxGroups) {
      ctx.font = font(26, 500)
      ctx.fillStyle = COLORS.muted
      ctx.fillText(`+${data.prs.length - maxGroups} more`, PAD, y)
      y += 40
    }
    y += 30
  }

  // Exercises: name + compact sets, fitted above the footer.
  ctx.font = font(24, 700)
  ctx.fillStyle = COLORS.muted
  ctx.fillText('EXERCISES', PAD, y)
  y += 48

  const footerTop = SHARE_HEIGHT - 112
  const available = footerTop - y - 24
  const items = data.exercises.map((exercise) => {
    ctx.font = font(34, 600)
    const name = truncateText(exercise.name, contentWidth, (text) => ctx.measureText(text).width)
    ctx.font = font(27, 400)
    const lines = collapseLines(wrapText(exercise.sets, contentWidth, (text) => ctx.measureText(text).width), 2)
    return { name, lines, height: 38 + lines.length * 32 + 8 }
  })

  const heights = items.map((item) => item.height)
  let count = fittingCount(heights, available)
  if (count < items.length) {
    const moreHeight = 44
    while (count > 0 && sum(heights.slice(0, count)) + moreHeight > available) count--
  }

  for (const item of items.slice(0, count)) {
    ctx.font = font(34, 600)
    ctx.fillStyle = COLORS.text
    ctx.fillText(item.name, PAD, y + 28)
    y += 38
    ctx.font = font(27, 400)
    ctx.fillStyle = COLORS.muted
    for (const line of item.lines) {
      ctx.fillText(line, PAD, y + 22)
      y += 32
    }
    y += 8
  }

  if (count < items.length) {
    ctx.font = font(27, 500)
    ctx.fillStyle = COLORS.muted
    const more = items.length - count
    ctx.fillText(`+${more} more ${more === 1 ? 'exercise' : 'exercises'}`, PAD, y + 24)
  }

  // Footer.
  ctx.strokeStyle = `${COLORS.border}80`
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(PAD, SHARE_HEIGHT - 92)
  ctx.lineTo(width - PAD, SHARE_HEIGHT - 92)
  ctx.stroke()
  fillRoundRect(ctx, PAD, SHARE_HEIGHT - 62, 18, 18, 5, COLORS.accent)
  ctx.font = font(28, 600)
  ctx.fillStyle = COLORS.muted
  ctx.fillText('Lift Tracker', PAD + 32, SHARE_HEIGHT - 44)
}

/** Creates the 1080×1350 canvas and paints the card. */
export function renderShareCanvas(data: ShareCardData): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = SHARE_WIDTH
  canvas.height = SHARE_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D is not available')
  drawShareCard(ctx, data)
  return canvas
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Could not render the share image'))
    }, 'image/png')
  })
}

/** Browser download fallback for devices without file sharing. */
export function downloadPng(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
