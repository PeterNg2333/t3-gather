import type Phaser from 'phaser'
import type { FootVoteOverlay, WorldMap } from '@/engine/types.ts'
import { FOOT_VOTE_ZONES } from '@/shared/data/office.dto.ts'
import { boundingRect, LOBBY_LAYOUT } from './lobby-layout.helper.ts'

const DECOR_CONFIG = {
  placeholder: {
    top: 0xb08b66,
    front: 0x7a5a3f,
    edge: 0x3f2c1d,
    flat: 0x94a3b8,
    flatAlpha: 0.35,
    frontShare: 0.35,
    radius: 6,
  },
  zone: {
    fill: 0xffffff,
    fillAlpha: 0.05,
    lineAlpha: 0.16,
    inset: 2,
    radius: 10,
  },
  label: {
    fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    fontSize: '11px',
    color: '#e2e8f0',
    pill: 0x0f172a,
    pillAlpha: 0.62,
    paddingX: 8,
    paddingY: 3,
    marginTop: 6,
  },
} as const

const OFFICE_DECOR_STYLE = {
  fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
  labelSize: '11px',
  labelPaddingX: 8,
  labelPaddingY: 3,
  labelMarginTop: 6,
  portalBadge: {
    color: '#fef2f2',
    pill: 0x7f1d1d,
    pillAlpha: 0.9,
    stroke: 0xfca5a5,
    strokeAlpha: 0.75,
    offsetY: 6,
  },
  footVote: {
    zoneA: {
      fill: 0x6ba3d6,
      fillAlpha: 0.28,
      line: 0x3b6e9c,
      lineAlpha: 0.85,
      pill: 0xfff8e6,
      pillAlpha: 0.96,
      color: '#2b547e',
    },
    zoneB: {
      fill: 0xe07a3d,
      fillAlpha: 0.28,
      line: 0xb35420,
      lineAlpha: 0.85,
      pill: 0xfff8e6,
      pillAlpha: 0.96,
      color: '#9c4218',
    },
    inset: 2,
    radius: 10,
    maxOptionChars: 18,
  },
} as const

const buildPortalBadgeObjects = (
  scene: Phaser.Scene,
  world: WorldMap,
  tileSize: number,
  zoom: number,
  badges: Readonly<Record<string, string>>,
): Phaser.GameObjects.GameObject[] => {
  const created: Phaser.GameObjects.GameObject[] = []
  const style = OFFICE_DECOR_STYLE.portalBadge
  for (const [portalId, rawText] of Object.entries(badges)) {
    const label = rawText.trim()
    if (!label) continue
    const portal = world.portals.find((item) => item.id === portalId)
    if (!portal) continue
    const rect = boundingRect(portal.tiles)
    const text = scene.add
      .text(0, 0, label, {
        fontFamily: OFFICE_DECOR_STYLE.fontFamily,
        fontSize: OFFICE_DECOR_STYLE.labelSize,
        color: style.color,
      })
      .setOrigin(0.5, 0.5)
    const pillWidth = text.width + OFFICE_DECOR_STYLE.labelPaddingX * 2
    const pillHeight = text.height + OFFICE_DECOR_STYLE.labelPaddingY * 2
    const pill = scene.add.graphics()
    pill.fillStyle(style.pill, style.pillAlpha)
    pill.fillRoundedRect(-pillWidth / 2, -pillHeight / 2, pillWidth, pillHeight, pillHeight / 2)
    pill.lineStyle(1, style.stroke, style.strokeAlpha)
    pill.strokeRoundedRect(-pillWidth / 2, -pillHeight / 2, pillWidth, pillHeight, pillHeight / 2)
    const badge = scene.add
      .container(
        (rect.x + rect.w / 2) * tileSize,
        rect.y * tileSize - (style.offsetY + pillHeight / 2) / zoom,
        [pill, text],
      )
      .setScale(1 / zoom)
      .setDepth(LOBBY_LAYOUT.depth.zoneLabels)
    created.push(badge)
  }
  return created
}

const buildFootVoteZoneObjects = (
  scene: Phaser.Scene,
  tileSize: number,
  zoom: number,
  overlay: FootVoteOverlay,
): Phaser.GameObjects.GameObject[] => {
  const created: Phaser.GameObjects.GameObject[] = []
  const { footVote } = OFFICE_DECOR_STYLE
  const truncate = (value: string) =>
    value.length > footVote.maxOptionChars
      ? `${value.slice(0, footVote.maxOptionChars - 1).trimEnd()}…`
      : value
  const pads = [
    {
      rect: FOOT_VOTE_ZONES.zoneA,
      palette: footVote.zoneA,
      text: `A: ${truncate(overlay.optionA)} (${overlay.countA})`,
    },
    {
      rect: FOOT_VOTE_ZONES.zoneB,
      palette: footVote.zoneB,
      text: `B: ${truncate(overlay.optionB)} (${overlay.countB})`,
    },
  ] as const

  for (const pad of pads) {
    const left = pad.rect.x * tileSize + footVote.inset
    const top = pad.rect.y * tileSize + footVote.inset
    const width = pad.rect.w * tileSize - footVote.inset * 2
    const height = pad.rect.h * tileSize - footVote.inset * 2
    const area = scene.add.graphics().setDepth(LOBBY_LAYOUT.depth.zoneArea)
    area
      .fillStyle(pad.palette.fill, pad.palette.fillAlpha)
      .fillRoundedRect(left, top, width, height, footVote.radius)
    area
      .lineStyle(2, pad.palette.line, pad.palette.lineAlpha)
      .strokeRoundedRect(left, top, width, height, footVote.radius)

    const text = scene.add
      .text(0, 0, pad.text, {
        fontFamily: OFFICE_DECOR_STYLE.fontFamily,
        fontSize: OFFICE_DECOR_STYLE.labelSize,
        color: pad.palette.color,
      })
      .setOrigin(0.5, 0.5)
    const pillWidth = text.width + OFFICE_DECOR_STYLE.labelPaddingX * 2
    const pillHeight = text.height + OFFICE_DECOR_STYLE.labelPaddingY * 2
    const pill = scene.add.graphics()
    pill.fillStyle(pad.palette.pill, pad.palette.pillAlpha)
    pill.fillRoundedRect(-pillWidth / 2, -pillHeight / 2, pillWidth, pillHeight, pillHeight / 2)
    pill.lineStyle(1, pad.palette.line, 0.7)
    pill.strokeRoundedRect(-pillWidth / 2, -pillHeight / 2, pillWidth, pillHeight, pillHeight / 2)

    const badge = scene.add
      .container(
        left + width / 2,
        top + (OFFICE_DECOR_STYLE.labelMarginTop + pillHeight / 2) / zoom,
        [pill, text],
      )
      .setScale(1 / zoom)
      .setDepth(LOBBY_LAYOUT.depth.zoneLabels)
    created.push(area, badge)
  }
  return created
}

export { buildFootVoteZoneObjects, buildPortalBadgeObjects, DECOR_CONFIG }
