import type { WorldFacility, WorldRoom } from '@t3-gather/shared'
import { loadCachedImage, roundRectPath, STATUS_COLORS } from '@core/canvas-utils.ts'
import type { ActorRenderState, WorldRenderer } from '@core/engine.ts'

const drawLabBackdrop = (ctx: CanvasRenderingContext2D, room: WorldRoom) => {
  const { width: W, height: H } = room

  // Metallic upper bulkhead wall
  const wallGrad = ctx.createLinearGradient(0, 0, 0, 225)
  wallGrad.addColorStop(0, '#cfc2a6')
  wallGrad.addColorStop(1, '#eee5cf')
  ctx.fillStyle = wallGrad
  ctx.fillRect(0, 0, W, 225)

  // Vertical riveted struts
  for (let px = 88; px < W; px += 220) {
    const pillar = ctx.createLinearGradient(px, 0, px + 26, 0)
    pillar.addColorStop(0, '#8d8067')
    pillar.addColorStop(0.5, '#f0e7cf')
    pillar.addColorStop(1, '#776c55')
    ctx.fillStyle = pillar
    ctx.strokeStyle = '#1f2937'
    ctx.lineWidth = 2.5
    ctx.fillRect(px, 0, 26, 222)
    ctx.strokeRect(px, -2, 26, 224)
    ctx.fillStyle = '#4b5563'
    for (let ry = 28; ry <= 190; ry += 54) {
      ctx.beginPath()
      ctx.arc(px + 13, ry, 2.8, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Cyan base trim stripe
  ctx.fillStyle = '#0ea5e9'
  ctx.fillRect(0, 215, W, 10)
  ctx.fillStyle = '#1e293b'
  ctx.fillRect(0, 223, W, 4)

  // Steel lab deck floor
  const floorGrad = ctx.createLinearGradient(0, 226, 0, H)
  floorGrad.addColorStop(0, '#7e8fa6')
  floorGrad.addColorStop(1, '#607086')
  ctx.fillStyle = floorGrad
  ctx.fillRect(0, 226, W, H - 226)

  // Subtle seam grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)'
  ctx.lineWidth = 1.5
  for (let gx = 120; gx < W; gx += 120) {
    ctx.beginPath()
    ctx.moveTo(gx, 227)
    ctx.lineTo(gx, H)
    ctx.stroke()
  }

  // Glowing cyan trapezoidal floor arena outline
  ctx.strokeStyle = '#0f3652'
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.moveTo(148, 240)
  ctx.lineTo(812, 240)
  ctx.lineTo(918, 496)
  ctx.lineTo(42, 496)
  ctx.closePath()
  ctx.stroke()

  ctx.strokeStyle = '#38bdf8'
  ctx.lineWidth = 2.6
  ctx.stroke()

  // Center Seer-inspired robot emblem watermark on the floor
  ctx.save()
  ctx.translate(480, 366)
  ctx.fillStyle = 'rgba(226, 241, 255, 0.17)'
  ctx.strokeStyle = 'rgba(226, 241, 255, 0.24)'
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.arc(0, 0, 92, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(-28, -22, 16, 0, Math.PI * 2)
  ctx.arc(28, -22, 16, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineWidth = 10
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(0, 8, 44, 0.2 * Math.PI, 0.8 * Math.PI)
  ctx.stroke()
  ctx.restore()
}

const drawStationBackdrop = (ctx: CanvasRenderingContext2D, room: WorldRoom, timeSec: number) => {
  const { width: W, height: H } = room

  // Panoramic deep-space viewport
  const spaceGrad = ctx.createLinearGradient(0, 0, 0, 236)
  spaceGrad.addColorStop(0, '#040b1a')
  spaceGrad.addColorStop(1, '#102750')
  ctx.fillStyle = spaceGrad
  ctx.fillRect(0, 0, W, 236)

  // Procedural starfield
  for (let i = 0; i < 42; i++) {
    const sx = (i * 197 + 41) % (W - 20) + 10
    const sy = (i * 93 + 17) % 195 + 12
    const alpha = 0.45 + Math.sin(timeSec * 2.2 + i) * 0.35
    ctx.fillStyle = `rgba(224, 242, 254, ${alpha.toFixed(2)})`
    ctx.beginPath()
    ctx.arc(sx, sy, (i % 3) + 1, 0, Math.PI * 2)
    ctx.fill()
  }

  // Distant luminous nebula planet arc
  const planetGrad = ctx.createRadialGradient(480, 120, 10, 480, 120, 130)
  planetGrad.addColorStop(0, 'rgba(56, 189, 248, 0.45)')
  planetGrad.addColorStop(0.6, 'rgba(37, 99, 235, 0.2)')
  planetGrad.addColorStop(1, 'rgba(15, 23, 42, 0)')
  ctx.fillStyle = planetGrad
  ctx.beginPath()
  ctx.arc(480, 120, 130, 0, Math.PI * 2)
  ctx.fill()

  // Hull window ribs
  for (let px = 140; px < W; px += 220) {
    ctx.fillStyle = '#334155'
    ctx.fillRect(px, 0, 22, 224)
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 2
    ctx.strokeRect(px, -1, 22, 225)
  }

  // Station deck floor
  const floorGrad = ctx.createLinearGradient(0, 226, 0, H)
  floorGrad.addColorStop(0, '#334c70')
  floorGrad.addColorStop(1, '#1e2f4b')
  ctx.fillStyle = floorGrad
  ctx.fillRect(0, 226, W, H - 226)

  ctx.strokeStyle = '#22d3ee'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(120, 242)
  ctx.lineTo(840, 242)
  ctx.lineTo(925, 496)
  ctx.lineTo(35, 496)
  ctx.closePath()
  ctx.stroke()

  // Orbital energy core rings on floor
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.3)'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.ellipse(480, 368, 130, 48, 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.3)'
  ctx.beginPath()
  ctx.ellipse(480, 368, 86, 30, 0, 0, Math.PI * 2)
  ctx.stroke()
}

const drawCommsUnit = (ctx: CanvasRenderingContext2D, f: WorldFacility, timeSec: number) => {
  ctx.fillStyle = '#cbd5e1'
  ctx.strokeStyle = '#1e293b'
  ctx.lineWidth = 2.8
  roundRectPath(ctx, f.x, f.y + 68, f.w, 54, 12)
  ctx.fill()
  ctx.stroke()

  roundRectPath(ctx, f.x + 14, f.y, f.w - 28, 76, 12)
  ctx.fill()
  ctx.stroke()

  const screen = ctx.createLinearGradient(f.x + 22, f.y + 8, f.x + f.w - 22, f.y + 66)
  screen.addColorStop(0, '#0ea5e9')
  screen.addColorStop(1, '#67e8f9')
  ctx.fillStyle = screen
  roundRectPath(ctx, f.x + 22, f.y + 10, f.w - 44, 56, 8)
  ctx.fill()
  ctx.stroke()

  // Floating message bars inside screen
  const bob = Math.sin(timeSec * 3) * 2
  ctx.fillStyle = '#ffffff'
  ctx.lineWidth = 1.6
  roundRectPath(ctx, f.x + 30, f.y + 18 + bob, 36, 11, 5)
  ctx.fill()
  ctx.stroke()
  roundRectPath(ctx, f.x + 56, f.y + 33 - bob, 40, 11, 5)
  ctx.fill()
  ctx.stroke()
  roundRectPath(ctx, f.x + 34, f.y + 48 + bob * 0.5, 28, 10, 5)
  ctx.fill()
  ctx.stroke()

  // Mail icon drawer & indicator LEDs
  ctx.fillStyle = '#0f3652'
  roundRectPath(ctx, f.x + 12, f.y + 82, 50, 26, 6)
  ctx.fill()
  ctx.strokeStyle = '#7dd3fc'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(f.x + 16, f.y + 86)
  ctx.lineTo(f.x + 37, f.y + 98)
  ctx.lineTo(f.x + 58, f.y + 86)
  ctx.stroke()

  ctx.fillStyle = '#fbbf24'
  ctx.beginPath()
  ctx.arc(f.x + 98, f.y + 95, 5, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#22c55e'
  ctx.beginPath()
  ctx.arc(f.x + 114, f.y + 95, 5, 0, Math.PI * 2)
  ctx.fill()
}

const drawRadarUnit = (ctx: CanvasRenderingContext2D, f: WorldFacility, timeSec: number) => {
  ctx.fillStyle = '#cbd5e1'
  ctx.strokeStyle = '#1e293b'
  ctx.lineWidth = 3
  roundRectPath(ctx, f.x + 12, f.y + 12, f.w - 24, f.h - 22, 16)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#0c2340'
  roundRectPath(ctx, f.x + 28, f.y + 24, f.w - 56, f.h - 60, 10)
  ctx.fill()
  ctx.stroke()

  const cx = f.x + f.w / 2
  const cy = f.y + 70
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(cx, cy, 34, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, cy, 18, 0, Math.PI * 2)
  ctx.stroke()

  ctx.strokeStyle = '#4ade80'
  ctx.lineWidth = 2.6
  ctx.beginPath()
  ctx.moveTo(cx, cy)
  ctx.lineTo(cx + Math.cos(timeSec * 1.9) * 32, cy + Math.sin(timeSec * 1.9) * 32)
  ctx.stroke()

  ctx.fillStyle = '#94a3b8'
  roundRectPath(ctx, f.x + 36, f.y, f.w - 72, 18, 8)
  ctx.fill()
  ctx.strokeStyle = '#1e293b'
  ctx.stroke()

  const cols = ['#38bdf8', '#22c55e', '#fbbf24']
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = cols[i]
    ctx.beginPath()
    ctx.arc(cx - 22 + i * 22, f.y + 9, 4, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.fillStyle = '#38bdf8'
  roundRectPath(ctx, f.x + 42, f.y + f.h - 26, f.w - 84, 10, 5)
  ctx.fill()
}

const drawPortalUnit = (ctx: CanvasRenderingContext2D, f: WorldFacility, timeSec: number) => {
  const cx = f.x + f.w / 2
  const padY = f.y + f.h - 32

  // Glowing floor pad
  ctx.fillStyle = '#cbd5e1'
  ctx.strokeStyle = '#1e293b'
  ctx.lineWidth = 2.8
  ctx.beginPath()
  ctx.ellipse(cx, padY, 72, 24, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#0ea5e9'
  ctx.beginPath()
  ctx.ellipse(cx, padY - 3, 52, 15, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#a5f3fc'
  ctx.beginPath()
  ctx.ellipse(cx, padY - 4, 30 + Math.sin(timeSec * 3.5) * 4, 9, 0, 0, Math.PI * 2)
  ctx.fill()

  // Holographic console display above pad
  ctx.fillStyle = '#d6c8ad'
  ctx.strokeStyle = '#1e293b'
  ctx.lineWidth = 3
  roundRectPath(ctx, f.x + 10, f.y, f.w - 20, 118, 16)
  ctx.fill()
  ctx.stroke()

  const screen = ctx.createRadialGradient(cx, f.y + 58, 10, cx, f.y + 58, 70)
  screen.addColorStop(0, '#a5f3fc')
  screen.addColorStop(0.45, '#0284c7')
  screen.addColorStop(1, '#082f49')
  ctx.fillStyle = screen
  roundRectPath(ctx, f.x + 22, f.y + 12, f.w - 44, 94, 10)
  ctx.fill()
  ctx.stroke()

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)'
  ctx.lineWidth = 2.2
  ctx.beginPath()
  ctx.arc(cx, f.y + 58, 30, timeSec, timeSec + 2.2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(cx, f.y + 58, 18, -timeSec * 1.5, -timeSec * 1.5 + 2.5)
  ctx.stroke()

  // Status beacon
  ctx.fillStyle = '#f59e0b'
  ctx.beginPath()
  ctx.arc(f.x + f.w - 14, f.y + 16, 7, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2
  ctx.stroke()
}

const drawArcadeUnit = (ctx: CanvasRenderingContext2D, f: WorldFacility, timeSec: number) => {
  const cx = f.x + f.w / 2
  const cy = f.y + 62

  ctx.fillStyle = '#d6c8ad'
  ctx.strokeStyle = '#1e293b'
  ctx.lineWidth = 2.8
  ctx.beginPath()
  ctx.ellipse(cx, cy, 68, 36, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#f59e0b'
  ctx.beginPath()
  ctx.ellipse(cx, cy - 2, 48, 25, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  const pulse = ctx.createRadialGradient(cx, cy - 2, 2, cx, cy - 2, 34)
  pulse.addColorStop(0, '#e0f2fe')
  pulse.addColorStop(1, '#0284c7')
  ctx.fillStyle = pulse
  ctx.beginPath()
  ctx.ellipse(cx, cy - 2, 34, 17, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  const pods = [
    [cx - 42, cy - 20],
    [cx, cy - 36],
    [cx + 42, cy - 20],
  ]
  for (const [px, py] of pods) {
    ctx.fillStyle = '#e2e8f0'
    ctx.strokeStyle = '#1e293b'
    ctx.lineWidth = 2.2
    roundRectPath(ctx, px - 10, py - 16, 20, 24, 5)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = '#0f172a'
    ctx.fillRect(px - 6, py - 11, 12, 10)

    ctx.fillStyle = Math.sin(timeSec * 4 + px) > 0 ? '#fbbf24' : '#f59e0b'
    ctx.beginPath()
    ctx.arc(px, py - 21, 5.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
}

const drawSpeechBubble = (ctx: CanvasRenderingContext2D, x: number, y: number, text: string) => {
  ctx.save()
  ctx.font = '700 11px "Inter", system-ui, sans-serif'
  const paddingX = 10
  const textWidth = Math.min(190, ctx.measureText(text).width)
  const w = textWidth + paddingX * 2
  const h = 24
  const bx = Math.max(12, Math.min(948 - w, x - w / 2))
  const by = Math.max(8, y - h)

  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 2
  roundRectPath(ctx, bx, by, w, h, 9)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#0f172a'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text.slice(0, 32), bx + w / 2, by + h / 2 + 0.5)
  ctx.restore()
}

const seerRenderer: WorldRenderer = {
  drawBackdrop: (ctx, room, timeSec) => {
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    const customBg = loadCachedImage(room.backgroundImage)
    if (customBg) {
      ctx.drawImage(customBg, 0, 0, room.width, room.height)
    } else if (room.backdropPreset === 'seer-station') {
      drawStationBackdrop(ctx, room, timeSec)
    } else {
      drawLabBackdrop(ctx, room)
    }

    // Subtle animated holographic starship motes so the deck breathes
    for (let i = 0; i < 14; i++) {
      const mx = ((i * 181 + timeSec * 12) % (room.width - 40)) + 20
      const my = ((i * 103 + Math.sin(timeSec * 1.1 + i) * 16) % (room.height - 60)) + 30
      const alpha = 0.2 + Math.sin(timeSec * 2.2 + i * 1.4) * 0.16
      ctx.fillStyle = i % 3 === 0 ? `rgba(251, 191, 36, ${Math.max(0.05, alpha).toFixed(2)})` : `rgba(125, 211, 252, ${Math.max(0.05, alpha).toFixed(2)})`
      ctx.beginPath()
      ctx.arc(mx, my, 2, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  },

  drawFacility: (ctx, facility, timeSec, hovered) => {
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

        ctx.fillStyle = 'rgba(8, 20, 42, 0.34)'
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
          ctx.shadowColor = 'rgba(250, 204, 21, 0.92)'
          ctx.shadowBlur = 18
        }
        ctx.drawImage(img, drawX, drawY, drawW, drawH)
        ctx.restore()
        return
      }
    }

    if (hovered) {
      ctx.shadowColor = 'rgba(250, 204, 21, 0.92)'
      ctx.shadowBlur = 18
    }

    if (facility.visual === 'seer-comms') drawCommsUnit(ctx, facility, timeSec)
    else if (facility.visual === 'seer-radar') drawRadarUnit(ctx, facility, timeSec)
    else if (facility.visual === 'seer-arcade') drawArcadeUnit(ctx, facility, timeSec)
    else drawPortalUnit(ctx, facility, timeSec)

    if (hovered) {
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)'
      ctx.lineWidth = 2.4
      roundRectPath(ctx, facility.x - 4, facility.y - 4, facility.w + 8, facility.h + 8, 16)
      ctx.stroke()
    }
    ctx.restore()
  },

  drawActor: (ctx, actor: ActorRenderState, timeSec: number) => {
    const palette = actor.charred
      ? { primary: '#1f2937', secondary: '#374151', accent: '#6b7280', visor: '#090d16' }
      : {
          primary: actor.avatar.primary,
          secondary: actor.avatar.secondary,
          accent: actor.avatar.accent,
          visor: actor.avatar.visor ?? '#0f172a',
        }

    const flipX = actor.facing === 'left' ? -1 : 1
    const hop = actor.knockZ > 0
      ? actor.knockZ
      : actor.moving
        ? Math.abs(Math.sin(actor.walkPhase * 2)) * 7
        : Math.sin(timeSec * 2.6 + actor.x * 0.02) * 1.4
    const walkTilt = actor.moving && !actor.knockTilt ? Math.sin(actor.walkPhase * 2.5) * 0.045 : 0

    // Ground shadow
    ctx.save()
    const shScale = Math.max(0.55, 1 - actor.knockZ / 120)
    ctx.fillStyle = actor.isSelf ? 'rgba(14, 165, 233, 0.35)' : 'rgba(10, 22, 42, 0.32)'
    ctx.beginPath()
    ctx.ellipse(actor.x, actor.y, 20 * shScale, 7.5 * shScale, 0, 0, Math.PI * 2)
    ctx.fill()

    if (actor.isSelf || actor.isHovered) {
      ctx.strokeStyle = actor.isSelf ? '#22d3ee' : '#fde047'
      ctx.lineWidth = 2.4
      ctx.beginPath()
      ctx.ellipse(actor.x, actor.y, 24, 9.5, 0, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.restore()

    // Sprite body
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.translate(actor.x, actor.y - hop)

    const spriteUrl = actor.charred
      ? (actor.avatar.charredSpriteUrl ?? actor.avatar.spriteUrl)
      : actor.avatar.spriteUrl
    const customSprite = loadCachedImage(spriteUrl)

    if (customSprite) {
      if (actor.knockTilt || walkTilt) ctx.rotate(actor.knockTilt || walkTilt)
      ctx.scale(flipX, 1)
      if (actor.isHovered) {
        ctx.shadowColor = 'rgba(250, 204, 21, 0.92)'
        ctx.shadowBlur = 14
      }
      const targetH = 74
      const targetW = Math.round(targetH * (customSprite.naturalWidth / customSprite.naturalHeight))
      ctx.drawImage(customSprite, -targetW / 2, -targetH + 4, targetW, targetH)
    } else {
      const squashX = actor.moving ? 1 + Math.sin(actor.walkPhase * 4) * 0.055 : 1
      const squashY = actor.moving ? 1 - Math.sin(actor.walkPhase * 4) * 0.055 : 1
      if (actor.knockTilt) ctx.rotate(actor.knockTilt)
      ctx.scale(flipX * squashX, squashY)
      if (actor.isHovered) {
        ctx.shadowColor = 'rgba(250, 204, 21, 0.9)'
        ctx.shadowBlur = 12
      }
      const outline = '#111827'
      const stride = actor.moving ? Math.sin(actor.walkPhase * 2.5) * 4.5 : 0

      // Spring legs
      ctx.strokeStyle = outline
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.moveTo(-10, -24)
      ctx.lineTo(-10 + stride * 0.4, -7)
      ctx.moveTo(10, -24)
      ctx.lineTo(10 - stride * 0.4, -7)
      ctx.stroke()
      ctx.strokeStyle = '#94a3b8'
      ctx.lineWidth = 2.4
      ctx.stroke()

      // Boots
      ctx.fillStyle = palette.primary
      ctx.strokeStyle = outline
      ctx.lineWidth = 2.4
      roundRectPath(ctx, -20 + stride * 0.4, -10, 17, 11, 5)
      ctx.fill()
      ctx.stroke()
      roundRectPath(ctx, 3 - stride * 0.4, -10, 17, 11, 5)
      ctx.fill()
      ctx.stroke()

      // Boot golden trim
      ctx.fillStyle = palette.accent
      ctx.fillRect(-17 + stride * 0.4, -8, 11, 3)
      ctx.fillRect(6 - stride * 0.4, -8, 11, 3)

      // Top plunger antenna
      ctx.fillStyle = '#64748b'
      ctx.fillRect(-3.5, -78, 7, 10)
      ctx.strokeRect(-3.5, -78, 7, 10)
      ctx.fillStyle = palette.secondary
      roundRectPath(ctx, -11, -85, 22, 9, 4)
      ctx.fill()
      ctx.stroke()

      // Main rounded dome helmet
      const domeGrad = ctx.createLinearGradient(-22, -68, 22, -26)
      domeGrad.addColorStop(0, palette.secondary)
      domeGrad.addColorStop(0.55, palette.primary)
      domeGrad.addColorStop(1, palette.primary)
      ctx.fillStyle = domeGrad
      ctx.beginPath()
      ctx.arc(0, -45, 23, Math.PI, 0)
      ctx.lineTo(23, -27)
      ctx.lineTo(-23, -27)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()

      // Glossy highlight arc
      if (!actor.charred) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)'
        ctx.lineWidth = 3
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.arc(0, -45, 18, Math.PI * 1.15, Math.PI * 1.48)
        ctx.stroke()
      }

      // Studded waist belt
      ctx.fillStyle = palette.accent
      ctx.strokeStyle = outline
      ctx.lineWidth = 2.4
      roundRectPath(ctx, -25, -30, 50, 10, 5)
      ctx.fill()
      ctx.stroke()

      ctx.fillStyle = '#94a3b8'
      for (const sx of [-16, 0, 16]) {
        ctx.beginPath()
        ctx.arc(sx, -25, 2.5, 0, Math.PI * 2)
        ctx.fill()
      }

      // Visor window
      ctx.fillStyle = palette.visor
      ctx.strokeStyle = '#e2e8f0'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(actor.facing === 'up' ? 0 : 2, -45, 13.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()

      // Expressive "00" Seer eyes (or back visor reflection when facing up)
      if (actor.facing !== 'up') {
        const eyeShiftX = actor.facing === 'right' ? 3 : 2
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.ellipse(eyeShiftX - 4.2, -45, 4.1, 7.2, 0, 0, Math.PI * 2)
        ctx.ellipse(eyeShiftX + 4.2, -45, 4.1, 7.2, 0, 0, Math.PI * 2)
        ctx.fill()

        ctx.fillStyle = '#0f172a'
        ctx.beginPath()
        ctx.arc(eyeShiftX - 3.6, -44.5, 1.3, 0, Math.PI * 2)
        ctx.arc(eyeShiftX + 4.8, -44.5, 1.3, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.restore()

    // Compact Nameplate underneath
    ctx.save()
    ctx.translate(actor.x, actor.y + 15)
    const label = actor.status === 'dnd' ? `${actor.name} · DND` : actor.name
    ctx.font = '700 10.5px "Inter", system-ui, sans-serif'
    const textWidth = ctx.measureText(label).width
    const pw = textWidth + 20
    roundRectPath(ctx, -pw / 2, -9, pw, 18, 9)
    ctx.fillStyle = actor.isSelf ? 'rgba(14, 165, 233, 0.94)' : 'rgba(11, 27, 52, 0.85)'
    ctx.fill()
    ctx.strokeStyle = actor.isSelf ? 'rgba(224, 242, 254, 0.85)' : 'rgba(125, 211, 252, 0.38)'
    ctx.lineWidth = 1.2
    ctx.stroke()

    ctx.fillStyle = STATUS_COLORS[actor.status] ?? '#10b981'
    ctx.beginPath()
    ctx.arc(-pw / 2 + 8, 0, 3.2, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = '#f8fafc'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, -pw / 2 + 14, 0.5)
    ctx.restore()

    if (actor.bubble) {
      drawSpeechBubble(ctx, actor.x, actor.y - 80 - hop, actor.bubble)
    }
  },

  drawShield: (ctx, x, y, age) => {
    const alpha = Math.max(0, 1 - age)
    const r = 38 + age * 10
    ctx.save()
    ctx.strokeStyle = `rgba(34, 211, 238, ${alpha})`
    ctx.fillStyle = `rgba(56, 189, 248, ${(alpha * 0.26).toFixed(2)})`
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

export { seerRenderer }
