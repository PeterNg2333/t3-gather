import type Phaser from 'phaser'
import type { LobbyEntity } from '@/engine/types.ts'
import type { LobbyNameTagStyle } from '@/shared/lobby/theme.dto.ts'
import { hexToNumber } from './lobby-art.helper.ts'
import { lobbyTopInset } from './lobby-camera.helper.ts'
import { LOBBY_LAYOUT } from './lobby-layout.helper.ts'
import { arenaFrameLabel, type ArenaFrame } from '@/shared/lobby/arena/arena-life.helper.ts'

const CHROME_CONFIG = {
  fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
  defaultNameTag: { color: '#f8fafc', background: '#0f172a' },
  down: { color: '#ffedc2', background: '#611f31', dot: 0xffbb65 },
  revive: { color: '#e0fff9', background: '#064b47', dot: 0x74ffda },
  nameTag: {
    fontSize: '11px',
    alpha: 0.86,
    paddingX: 7,
    paddingY: 3,
    dotRadius: 3,
    dotGap: 5,
    online: 0x22c55e,
    offline: 0x94a3b8,
    gap: 3,
  },
  deskSign: {
    fontSize: '10px',
    color: '#fef3c7',
    fill: 0x1e293b,
    alpha: 0.9,
    stroke: 0xfbbf24,
    strokeAlpha: 0.65,
    paddingX: 6,
    paddingY: 2,
    maxChars: 28,
    gap: 3,
  },
  crown: {
    fontSize: '14px',
    height: 16,
    gap: 2,
  },
  bubble: {
    fontSize: '11px',
    color: '#0f172a',
    fill: 0xffffff,
    alpha: 0.97,
    wrapWidth: 150,
    maxLines: 3,
    maxChars: 90,
    paddingX: 8,
    paddingY: 5,
    radius: 8,
    tail: 5,
    gap: 4,
  },
} as const

interface ChromeNode {
  nameTag: Phaser.GameObjects.Container | null
  nameKey: string
  nameHeight: number
  deskSign: Phaser.GameObjects.Container | null
  deskSignKey: string
  deskSignHeight: number
  crown: Phaser.GameObjects.Text | null
  hasCrown: boolean
  bubble: Phaser.GameObjects.Container | null
  bubbleText: string
}

class LobbyChromeLayer {
  private readonly scene: Phaser.Scene
  private readonly nodes = new Map<string, ChromeNode>()
  private colors: LobbyNameTagStyle = CHROME_CONFIG.defaultNameTag
  private zoom = 1

  constructor(scene: Phaser.Scene) {
    this.scene = scene
  }

  setStyle(nameTag: LobbyNameTagStyle | undefined, zoom: number): void {
    this.colors = nameTag ?? CHROME_CONFIG.defaultNameTag
    this.zoom = zoom
    for (const node of this.nodes.values()) {
      node.nameTag?.destroy()
      node.deskSign?.destroy()
      node.crown?.destroy()
      node.bubble?.destroy()
      Object.assign(node, {
        nameTag: null,
        nameKey: '',
        nameHeight: 0,
        deskSign: null,
        deskSignKey: '',
        deskSignHeight: 0,
        crown: null,
        hasCrown: false,
        bubble: null,
        bubbleText: '',
      })
    }
  }

  sync(entity: LobbyEntity): void {
    let node = this.nodes.get(entity.id)
    if (!node) {
      node = {
        nameTag: null,
        nameKey: '',
        nameHeight: 0,
        deskSign: null,
        deskSignKey: '',
        deskSignHeight: 0,
        crown: null,
        hasCrown: false,
        bubble: null,
        bubbleText: '',
      }
      this.nodes.set(entity.id, node)
    }

    const isOnline = entity.online !== false
    const { arena, arenaFrame } = entity
    const suffix = arenaFrame
      ? arenaFrameLabel(arenaFrame)
      : arena && `${arena.hp}/${arena.maxHp} HP`
    const label = suffix && entity.label ? `${entity.label} · ${suffix}` : suffix || entity.label
    const nameKey = label ? `${isOnline ? 'on' : 'off'}:${label}` : ''
    if (nameKey !== node.nameKey) {
      node.nameTag?.destroy()
      node.nameTag = label ? this.buildNameTag(node, label, isOnline, arenaFrame?.phase) : null
      node.nameKey = nameKey
      if (!label) node.nameHeight = 0
    }

    this.syncDeskSign(node, entity.deskSign)
    this.syncCrown(node, entity.hasCrown === true)
    this.syncBubble(node, entity.bubble?.trim() ?? '', Boolean(entity.isSelf))
  }

  place(entity: LobbyEntity, x: number, headY: number, focusY: number): void {
    const node = this.nodes.get(entity.id)
    if (!node) {
      return
    }

    const scale = 1 / this.zoom
    const row = entity.motion.py
    const nameBottom = headY - CHROME_CONFIG.nameTag.gap * scale
    const camera = this.scene.cameras.main
    const top = entity.isSelf
      ? focusY - (camera.height / 2 - lobbyTopInset(camera.width)) / camera.zoom
      : -Infinity
    const bubbleHeight = (node.bubble?.height ?? 0) * scale
    const nameHeight = node.nameHeight * scale
    const stackHeight = this.measureStackHeight(node, scale)
    const crowded = nameBottom - stackHeight < top
    const hideName = !entity.arena && crowded && (node.bubble !== null || !!entity.motion.mount)
    node.nameTag
      ?.setVisible(!hideName)
      .setPosition(x, Math.max(nameBottom, top + nameHeight))
      .setDepth(LOBBY_LAYOUT.depth.nameTags + row)
    let cursorY =
      node.nameTag && !hideName
        ? nameBottom - nameHeight - CHROME_CONFIG.bubble.gap * scale
        : nameBottom
    cursorY = this.placeDeskSign(node, x, cursorY, top, scale, row, hideName)
    cursorY = this.placeCrown(node, x, cursorY, top, scale, row)
    node.bubble
      ?.setVisible(!entity.arena || !crowded)
      .setPosition(x, Math.max(cursorY, top + bubbleHeight))
      .setDepth(LOBBY_LAYOUT.depth.bubbles + row)
  }

  private measureStackHeight(node: ChromeNode, scale: number): number {
    let total = node.nameHeight * scale
    if (node.deskSign) total += (CHROME_CONFIG.deskSign.gap + node.deskSignHeight) * scale
    if (node.crown) total += (CHROME_CONFIG.crown.gap + CHROME_CONFIG.crown.height) * scale
    if (node.bubble) total += (CHROME_CONFIG.bubble.gap + node.bubble.height) * scale
    return total
  }

  private placeDeskSign(
    node: ChromeNode,
    x: number,
    cursorY: number,
    top: number,
    scale: number,
    row: number,
    hideName: boolean,
  ): number {
    if (!node.deskSign) return cursorY
    const deskSignHeight = node.deskSignHeight * scale
    node.deskSign
      .setVisible(!hideName)
      .setPosition(x, Math.max(cursorY, top + deskSignHeight))
      .setDepth(LOBBY_LAYOUT.depth.nameTags + row + 0.1)
    return hideName ? cursorY : cursorY - (node.deskSignHeight + CHROME_CONFIG.deskSign.gap) * scale
  }

  private placeCrown(
    node: ChromeNode,
    x: number,
    cursorY: number,
    top: number,
    scale: number,
    row: number,
  ): number {
    if (!node.crown) return cursorY
    const crownHeight = CHROME_CONFIG.crown.height * scale
    node.crown
      .setVisible(true)
      .setPosition(x, Math.max(cursorY, top + crownHeight))
      .setDepth(LOBBY_LAYOUT.depth.nameTags + row + 0.2)
    return cursorY - (CHROME_CONFIG.crown.height + CHROME_CONFIG.crown.gap) * scale
  }

  setVisible(entityId: string, visible: boolean): void {
    const node = this.nodes.get(entityId)
    node?.nameTag?.setVisible(visible)
    node?.deskSign?.setVisible(visible)
    node?.crown?.setVisible(visible)
    node?.bubble?.setVisible(visible)
  }

  remove(entityId: string): void {
    const node = this.nodes.get(entityId)
    node?.nameTag?.destroy()
    node?.deskSign?.destroy()
    node?.crown?.destroy()
    node?.bubble?.destroy()
    this.nodes.delete(entityId)
  }

  destroy(): void {
    for (const entityId of [...this.nodes.keys()]) {
      this.remove(entityId)
    }
  }

  private buildNameTag(
    node: ChromeNode,
    label: string,
    isOnline: boolean,
    phase?: ArenaFrame['phase'],
  ): Phaser.GameObjects.Container {
    const config = CHROME_CONFIG.nameTag
    const palette = phase ? CHROME_CONFIG[phase] : this.colors
    const text = this.scene.add
      .text(0, 0, label, {
        fontFamily: CHROME_CONFIG.fontFamily,
        fontSize: config.fontSize,
        color: palette.color,
        fontStyle: phase ? 'bold' : 'normal',
        resolution: phase ? 2 : 1,
      })
      .setOrigin(0, 0.5)

    const dotSpace = config.dotRadius * 2 + config.dotGap
    const width = text.width + dotSpace + config.paddingX * 2
    const height = text.height + config.paddingY * 2
    const left = -width / 2
    text.setPosition(left + config.paddingX + dotSpace, -height / 2)

    const background = this.scene.add.graphics()
    background.fillStyle(hexToNumber(palette.background), phase ? 0.97 : config.alpha)
    background.fillRoundedRect(left, -height, width, height, height / 2)
    const dotColor = phase ? CHROME_CONFIG[phase].dot : config[isOnline ? 'online' : 'offline']
    background.fillStyle(dotColor)
    background.fillCircle(left + config.paddingX + config.dotRadius, -height / 2, config.dotRadius)

    node.nameHeight = height
    return this.scene.add.container(0, 0, [background, text]).setScale(1 / this.zoom)
  }

  private syncDeskSign(node: ChromeNode, deskSign: LobbyEntity['deskSign']): void {
    const raw = deskSign ? `${deskSign.emoji} ${deskSign.text}`.trim() : ''
    const { maxChars } = CHROME_CONFIG.deskSign
    const signText = raw.length > maxChars ? `${raw.slice(0, maxChars - 1).trimEnd()}…` : raw
    if (signText === node.deskSignKey) {
      return
    }
    node.deskSign?.destroy()
    node.deskSign = signText ? this.buildDeskSign(node, signText) : null
    node.deskSignKey = signText
    if (!signText) node.deskSignHeight = 0
  }

  private buildDeskSign(node: ChromeNode, label: string): Phaser.GameObjects.Container {
    const config = CHROME_CONFIG.deskSign
    const text = this.scene.add
      .text(0, 0, label, {
        fontFamily: CHROME_CONFIG.fontFamily,
        fontSize: config.fontSize,
        color: config.color,
      })
      .setOrigin(0.5, 0.5)

    const width = text.width + config.paddingX * 2
    const height = text.height + config.paddingY * 2
    text.setPosition(0, -height / 2)

    const background = this.scene.add.graphics()
    background.fillStyle(config.fill, config.alpha)
    background.fillRoundedRect(-width / 2, -height, width, height, height / 2)
    background.lineStyle(1, config.stroke, config.strokeAlpha)
    background.strokeRoundedRect(-width / 2, -height, width, height, height / 2)

    node.deskSignHeight = height
    return this.scene.add.container(0, 0, [background, text]).setScale(1 / this.zoom)
  }

  private syncCrown(node: ChromeNode, hasCrown: boolean): void {
    if (hasCrown === node.hasCrown) {
      return
    }
    node.crown?.destroy()
    node.crown = hasCrown
      ? this.scene.add
          .text(0, 0, '👑', {
            fontFamily: CHROME_CONFIG.fontFamily,
            fontSize: CHROME_CONFIG.crown.fontSize,
          })
          .setOrigin(0.5, 1)
          .setScale(1 / this.zoom)
      : null
    node.hasCrown = hasCrown
  }

  private syncBubble(node: ChromeNode, rawText: string, self: boolean): void {
    const { maxChars } = CHROME_CONFIG.bubble
    const bubbleText =
      rawText.length > maxChars ? `${rawText.slice(0, maxChars - 1).trimEnd()}…` : rawText
    if (bubbleText === node.bubbleText) {
      return
    }

    node.bubble?.destroy()
    node.bubble = bubbleText ? this.buildBubble(bubbleText, self) : null
    node.bubbleText = bubbleText
  }

  private buildBubble(message: string, self: boolean): Phaser.GameObjects.Container {
    const config = CHROME_CONFIG.bubble
    const paddingY = self ? 3 : config.paddingY
    const text = this.scene.add
      .text(0, -config.tail - paddingY, message, {
        fontFamily: CHROME_CONFIG.fontFamily,
        fontSize: config.fontSize,
        color: config.color,
        align: 'center',
        maxLines: config.maxLines,
        wordWrap: { width: self ? 250 : config.wrapWidth, useAdvancedWrap: true },
      })
      .setOrigin(0.5, 1)

    const width = text.width + config.paddingX * 2
    const height = text.height + paddingY * 2
    const background = this.scene.add.graphics()
    background.fillStyle(config.fill, config.alpha)
    background.fillRoundedRect(-width / 2, -config.tail - height, width, height, config.radius)
    background.fillTriangle(-config.tail, -config.tail, config.tail, -config.tail, 0, 0)

    return this.scene.add
      .container(0, 0, [background, text])
      .setSize(width, height + config.tail)
      .setScale(1 / this.zoom)
  }
}

export { LobbyChromeLayer }
