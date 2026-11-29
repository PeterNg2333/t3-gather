import type { WorldFacility, WorldRoom } from '@t3-gather/shared'
import { loadCachedImage, roundRectPath, STATUS_COLORS } from '@core/canvas-utils.ts'
import type { ActorRenderState, WorldRenderer } from '@core/engine.ts'

const drawAnimeBubble = (ctx: CanvasRenderingContext2D, x: number, y: number, text: string) => {
  ctx.save()
  ctx.font = '700 11px "Inter", system-ui, sans-serif'
  const clipped = text.slice(0, 32)
  const w = Math.max(54, Math.min(200, ctx.measureText(clipped).width + 20))
  const h = 25
  const bx = Math.max(12, Math.min(948 - w, x - w / 2))
  const by = Math.max(8, y - h)

  ctx.shadowColor = 'rgba(15, 23, 42, 0.22)'
  ctx.shadowBlur = 8
  ctx.shadowOffsetY = 2
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#1e293b'
  ctx.lineWidth = 2
  roundRectPath(ctx, bx, by, w, h, 10)
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0
  ctx.stroke()

  ctx.fillStyle = '#0f172a'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(clipped, bx + w / 2, by + h / 2 + 0.5)
  ctx.restore()
}

const hdTownRenderer: WorldRenderer = {
  drawBackdrop: (ctx, room: WorldRoom, timeSec: number) => {
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'

    const bg = loadCachedImage(room.backgroundImage)
    if (bg) {
      ctx.drawImage(bg, 0, 0, room.width, room.height)
    } else {
      ctx.fillStyle = '#5ab868'
      ctx.fillRect(0, 0, room.width, room.height)
    }

    // Subtle animated sunlit dust motes so the painted 2D world breathes
    for (let i = 0; i < 16; i++) {
      const mx = ((i * 173 + timeSec * 14) % (room.width - 40)) + 20
      const my = ((i * 97 + Math.sin(timeSec * 0.9 + i) * 18) % (room.height - 60)) + 30
      const alpha = 0.25 + Math.sin(timeSec * 2 + i * 1.3) * 0.2
      ctx.fillStyle = `rgba(255, 252, 224, ${Math.max(0.05, alpha).toFixed(2)})`
      ctx.beginPath()
      ctx.arc(mx, my, 2.2, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  },

  drawFacility: (ctx, facility: WorldFacility, timeSec: number, hovered: boolean) => {
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'

    if (facility.spriteUrl) {
      const img = loadCachedImage(facility.spriteUrl)
      if (img) {
        const aspect = img.naturalWidth / img.naturalHeight
        let drawW = facility.w
        let drawH = drawW / aspect
        if (drawH > facility.h) {
          drawH = facility.h
          drawW = drawH * aspect
        }
        const drawX = facility.x + (facility.w - drawW) / 2
        const liftY = hovered ? -3 : 0
        const drawY = facility.y + facility.h - drawH + liftY

        // Soft ambient ground shadow underneath foundation
        ctx.fillStyle = 'rgba(15, 23, 42, 0.24)'
        ctx.beginPath()
        ctx.ellipse(
          facility.x + facility.w / 2,
          facility.y + facility.h - 4,
          drawW * 0.44,
          Math.max(8, drawH * 0.08),
          0,
          0,
          Math.PI * 2,
        )
        ctx.fill()

        if (hovered) {
          ctx.shadowColor = 'rgba(250, 204, 21, 0.95)'
          ctx.shadowBlur = 18
        }
        ctx.drawImage(img, drawX, drawY, drawW, drawH)
        ctx.restore()
        return
      }
    }

    // Pond / Pier interactive water ripple + crisp HD [!] alert badge
    if (facility.kind === 'pond') {
      const cx = facility.x + facility.w / 2
      const cy = facility.y + facility.h / 2
      const ring = 14 + ((timeSec * 12) % 18)
      ctx.strokeStyle = `rgba(224, 242, 254, ${Math.max(0.15, 0.65 - (ring - 14) / 28).toFixed(2)})`
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.ellipse(cx, cy, ring * 1.4, ring * 0.65, 0, 0, Math.PI * 2)
      ctx.stroke()

      if (hovered) {
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.9)'
        ctx.lineWidth = 2.6
        roundRectPath(ctx, facility.x + 4, facility.y + 4, facility.w - 8, facility.h - 8, 22)
        ctx.stroke()
      }

      if (Math.sin(timeSec * 2.2) > 0.25 || hovered) {
        const bx = cx - 12
        const by = facility.y + 6 + Math.sin(timeSec * 4) * 2
        ctx.fillStyle = '#ffffff'
        ctx.strokeStyle = '#1e293b'
        ctx.lineWidth = 2
        roundRectPath(ctx, bx, by, 24, 24, 8)
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = '#e11d48'
        ctx.font = '900 14px "Inter", system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('!', cx, by + 12.5)
      }
    } else if (hovered) {
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.9)'
      ctx.lineWidth = 2.6
      roundRectPath(ctx, facility.x, facility.y, facility.w, facility.h, 14)
      ctx.stroke()
    }

    ctx.restore()
  },

  drawActor: (ctx, actor: ActorRenderState, timeSec: number) => {
    const hop = actor.knockZ > 0
      ? actor.knockZ
      : actor.moving
        ? Math.abs(Math.sin(actor.walkPhase * 2)) * 6.5
        : Math.sin(timeSec * 2.4 + actor.x * 0.02) * 1.2
    const walkTilt = actor.moving && !actor.knockTilt ? Math.sin(actor.walkPhase * 2.5) * 0.045 : 0
    const flipX = actor.facing === 'left' ? -1 : 1

    // Ground shadow + ring
    ctx.save()
    const shScale = Math.max(0.55, 1 - actor.knockZ / 120)
    ctx.fillStyle = actor.isSelf ? 'rgba(225, 29, 72, 0.28)' : 'rgba(15, 23, 42, 0.26)'
    ctx.beginPath()
    ctx.ellipse(actor.x, actor.y, 18 * shScale, 6.8 * shScale, 0, 0, Math.PI * 2)
    ctx.fill()

    if (actor.isSelf || actor.isHovered) {
      ctx.strokeStyle = actor.isSelf ? '#e11d48' : '#fde047'
      ctx.lineWidth = 2.4
      ctx.beginPath()
      ctx.ellipse(actor.x, actor.y, 22, 8.5, 0, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.restore()

    // HD 2D sprite cutout
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.translate(actor.x, actor.y - hop)
    if (actor.knockTilt || walkTilt) ctx.rotate(actor.knockTilt || walkTilt)
    ctx.scale(flipX, 1)

    if (actor.isHovered) {
      ctx.shadowColor = 'rgba(250, 204, 21, 0.92)'
      ctx.shadowBlur = 14
    }

    const url = actor.charred
      ? (actor.avatar.charredSpriteUrl ?? actor.avatar.spriteUrl)
      : actor.avatar.spriteUrl
    const sprite = loadCachedImage(url)
    if (sprite) {
      const targetH = 74
      const targetW = Math.round(targetH * (sprite.naturalWidth / sprite.naturalHeight))
      ctx.drawImage(sprite, -targetW / 2, -targetH + 4, targetW, targetH)
    } else {
      ctx.fillStyle = actor.charred ? '#1f2937' : actor.avatar.primary
      ctx.strokeStyle = '#0f172a'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(0, -32, 16, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()

    // Compact Nameplate underneath
    ctx.save()
    ctx.translate(actor.x, actor.y + 13)
    const label = actor.status === 'dnd' ? `${actor.name} · DND` : actor.name
    ctx.font = '700 10.5px "Inter", system-ui, sans-serif'
    const textWidth = ctx.measureText(label).width
    const pw = textWidth + 20
    roundRectPath(ctx, -pw / 2, -9, pw, 18, 9)
    ctx.fillStyle = actor.isSelf ? 'rgba(225, 29, 72, 0.94)' : 'rgba(255, 255, 255, 0.92)'
    ctx.fill()
    ctx.strokeStyle = actor.isSelf ? '#ffffff' : 'rgba(30, 41, 59, 0.55)'
    ctx.lineWidth = 1.4
    ctx.stroke()

    ctx.fillStyle = STATUS_COLORS[actor.status] ?? '#10b981'
    ctx.beginPath()
    ctx.arc(-pw / 2 + 8, 0, 3.3, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = actor.isSelf ? '#ffffff' : '#0f172a'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, -pw / 2 + 14, 0.5)
    ctx.restore()

    if (actor.bubble) {
      drawAnimeBubble(ctx, actor.x, actor.y - 78 - hop, actor.bubble)
    }
  },

  drawShield: (ctx, x, y, age) => {
    const alpha = Math.max(0, 1 - age)
    const r = 38 + age * 10
    ctx.save()
    ctx.strokeStyle = `rgba(225, 29, 72, ${alpha})`
    ctx.fillStyle = `rgba(56, 189, 248, ${(alpha * 0.24).toFixed(2)})`
    ctx.lineWidth = 3
    ctx.beginPath()
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI * 2 * i) / 6 - Math.PI / 6
      const px = x + Math.cos(ang) * r
      const py = y + Math.sin(ang) * r
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  },
}

export { hdTownRenderer }
