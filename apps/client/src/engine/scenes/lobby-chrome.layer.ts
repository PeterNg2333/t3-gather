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
      node.bubble?.destroy()
      Object.assign(node, {
        nameTag: null,
        nameKey: '',
        nameHeight: 0,
        bubble: null,
        bubbleText: '',
      })
    }
  }

  sync(entity: LobbyEntity): void {
    let node = this.nodes.get(entity.id)
    if (!node) {
      node = { nameTag: null, nameKey: '', nameHeight: 0, bubble: null, bubbleText: '' }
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
    const stackHeight =
      nameHeight + (node.bubble ? CHROME_CONFIG.bubble.gap * scale + bubbleHeight : 0)
    const crowded = nameBottom - stackHeight < top
    const hideName = !entity.arena && crowded && (node.bubble !== null || !!entity.motion.mount)
    node.nameTag
      ?.setVisible(!hideName)
      .setPosition(x, Math.max(nameBottom, top + nameHeight))
      .setDepth(LOBBY_LAYOUT.depth.nameTags + row)
    const bubbleBottom =
      node.nameTag && !hideName
        ? nameBottom - nameHeight - CHROME_CONFIG.bubble.gap * scale
        : nameBottom
    node.bubble
      ?.setVisible(!entity.arena || !crowded)
      .setPosition(x, Math.max(bubbleBottom, top + bubbleHeight))
      .setDepth(LOBBY_LAYOUT.depth.bubbles + row)
  }

  setVisible(entityId: string, visible: boolean): void {
    const node = this.nodes.get(entityId)
    node?.nameTag?.setVisible(visible)
    node?.bubble?.setVisible(visible)
  }

  remove(entityId: string): void {
    const node = this.nodes.get(entityId)
    node?.nameTag?.destroy()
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
