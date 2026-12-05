import Phaser from 'phaser'
import type { GameProps, GameRoom, GameServices } from '../../core/games'
import { farmAssets } from './assets'
import { canSteal, changeFarm, crops, growthStage, readyAt } from './game'
import type { CropId, FarmAction, FarmState, Plot } from './game'

export type FarmContext = Pick<GameProps, 'teammates' | 'visit' | 'invite' | 'chat'> & { ownerId: string }
type Panel = 'seeds' | 'basket' | 'friends' | null
type Tool = 'plant' | 'harvest' | 'pick'
type ButtonOptions = { texture?: string; active?: boolean; disabled?: boolean; compact?: boolean; people?: boolean }

const cropIds = Object.keys(crops) as CropId[]
const tileWidth = 164
const tileStepY = 46

export class FarmScene extends Phaser.Scene {
  private readonly services: GameServices
  private readonly room: GameRoom<FarmState>
  private context: FarmContext
  private farmState: FarmState | null = null
  private active = false
  private busy = false
  private selectedSeed: CropId = 'radish'
  private tool: Tool = 'plant'
  private panel: Panel = null
  private friendPage = 0
  private message = ''
  private error = false
  private selectedPlot = 0
  private hoverPlot: string | null = null
  private stageKey = ''
  private lastSecond = -1
  private background!: Phaser.GameObjects.Image
  private field!: Phaser.GameObjects.Container
  private hud!: Phaser.GameObjects.Container
  private panels!: Phaser.GameObjects.Container
  private effects!: Phaser.GameObjects.Container
  private tooltip!: Phaser.GameObjects.Text

  constructor(services: GameServices, roomId: string, context: FarmContext) {
    super({ key: 'farm' })
    this.services = services
    this.room = services.openRoom<FarmState>(roomId)
    this.context = context
    this.tool = this.own ? 'plant' : 'pick'
  }

  setContext(context: FarmContext) {
    const changedOwner = this.context.ownerId !== context.ownerId
    this.context = context
    if (changedOwner) {
      this.tool = this.own ? 'plant' : 'pick'
      this.panel = null
      this.message = ''
      this.error = false
      this.hoverPlot = null
    }
    if (this.active) this.draw()
  }

  preload() {
    for (const [key, url] of Object.entries(farmAssets)) this.load.image(key, url)
  }

  create() {
    this.active = true
    this.background = this.add.image(0, 0, 'background').setOrigin(.5)
    this.field = this.add.container(0, 0)
    this.hud = this.add.container(0, 0)
    this.effects = this.add.container(0, 0)
    this.panels = this.add.container(0, 0)
    this.tooltip = this.add.text(0, 0, '', {
      fontFamily: 'Trebuchet MS, Arial, sans-serif', fontSize: '13px', color: '#fdf6df',
      backgroundColor: '#33472beF', padding: { x: 10, y: 8 }, lineSpacing: 4,
    }).setDepth(20).setVisible(false).setResolution(2)
    const off = this.room.subscribe(state => {
      if (!this.active) return
      this.farmState = state
      this.draw()
    }, error => this.notify(error.message, true))
    const resize = () => this.draw()
    this.scale.on('resize', resize)
    this.input.on('pointerdown', () => this.game.canvas.focus())
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => this.moveTooltip(pointer.x, pointer.y))
    const keyboard = (event: KeyboardEvent) => this.onKey(event)
    this.input.keyboard?.on('keydown', keyboard)
    const stop = () => {
      if (!this.active) return
      this.active = false
      off()
      this.scale?.off('resize', resize)
      this.input.keyboard?.off('keydown', keyboard)
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, stop)
    this.events.once(Phaser.Scenes.Events.DESTROY, stop)
    this.draw()
    void this.room.transact((state, turn) => changeFarm(state, { type: 'join' }, turn))
      .catch(error => this.notify(error.message, true))
  }

  update() {
    const second = Math.floor(this.services.now() / 1000)
    if (second === this.lastSecond || !this.active) return
    this.lastSecond = second
    const stageKey = Object.values(this.farm?.plots ?? {}).map(plot => growthStage(plot, this.services.now())).join('/')
    if (stageKey !== this.stageKey) { this.stageKey = stageKey; this.draw() }
    if (this.hoverPlot) this.showTooltip(this.hoverPlot)
  }

  private get own() { return this.context.ownerId === this.services.player.uid }
  private get farm() { return this.farmState?.players?.[this.context.ownerId] }
  private get myFarm() { return this.farmState?.players?.[this.services.player.uid] }
  private get ownerName() {
    return this.own ? this.services.player.name : this.context.teammates.find(player => player.uid === this.context.ownerId)?.name ?? 'Teammate'
  }

  private text(parent: Phaser.GameObjects.Container, x: number, y: number, value: string, size = 14, color = '#49351f') {
    const text = this.add.text(x, y, value, { fontFamily: 'Trebuchet MS, Arial, sans-serif', fontSize: size, color })
      .setResolution(2)
    parent.add(text)
    return text
  }

  private frame(parent: Phaser.GameObjects.Container, x: number, y: number, width: number, height: number, light = false) {
    const graphics = this.add.graphics()
    graphics.fillStyle(0x362416, .35).fillRoundedRect(x, y + 4, width, height, 12)
    graphics.fillStyle(light ? 0xfff0ce : 0x79512d, .97).fillRoundedRect(x, y, width, height, 12)
    graphics.lineStyle(2, light ? 0xb98b4c : 0xd3ad68).strokeRoundedRect(x + 1, y + 1, width - 2, height - 2, 11)
    parent.add(graphics)
  }

  private button(parent: Phaser.GameObjects.Container, x: number, y: number, width: number, height: number,
    label: string, action: () => void, options: ButtonOptions = {}) {
    const button = this.add.container(x, y)
    parent.add(button)
    const background = this.add.graphics()
    const paint = (hover: boolean) => {
      background.clear().fillStyle(options.active ? 0xe6c370 : hover ? 0x9b7544 : 0x76502d)
        .fillRoundedRect(0, 0, width, height, 8).lineStyle(1.5, 0xe0bf7a).strokeRoundedRect(0, 0, width, height, 8)
    }
    paint(false)
    button.add(background)
    if (options.texture) button.add(this.add.image(width / 2, height * .38, options.texture).setDisplaySize(34, 38))
    if (options.people) {
      const icon = this.add.graphics().fillStyle(0xf7df9e)
      icon.fillCircle(width / 2 - 7, 18, 7).fillCircle(width / 2 + 8, 21, 6)
      icon.fillRoundedRect(width / 2 - 18, 26, 23, 15, 6).fillRoundedRect(width / 2 + 2, 28, 19, 13, 5)
      button.add(icon)
    }
    this.text(button, width / 2, options.texture || options.people ? height - 15 : height / 2, label, options.compact ? 11 : 13,
      options.active ? '#48351f' : '#fff5d7').setOrigin(.5)
    if (options.disabled) { button.setAlpha(.5); return button }
    const hit = this.add.zone(width / 2, height / 2, width, height).setInteractive({ useHandCursor: true })
    button.add(hit)
    hit.on('pointerover', () => paint(true)).on('pointerout', () => paint(false))
      .on('pointerup', action)
    return button
  }

  private plotPosition(index: number) {
    const column = index % 3
    const row = Math.floor(index / 3)
    return { x: (column - row) * tileWidth / 2 - tileWidth / 4, y: (column + row) * tileStepY - 45 }
  }

  private draw() {
    if (!this.active) return
    const { width, height } = this.scale
    const texture = this.textures.get('background').getSourceImage() as HTMLImageElement
    this.background.setPosition(width / 2, height / 2).setScale(Math.max(width / texture.width, height / texture.height))
    this.field.removeAll(true)
    this.hud.removeAll(true)
    this.panels.removeAll(true)
    this.hoverPlot = null
    this.tooltip.setVisible(false)
    const scale = Math.max(.3, Math.min((width - (width > 650 ? 180 : 24)) / 460, (height - 180) / 320, 1.7))
    this.field.setPosition(width * (width > 650 ? .46 : .5), height * .53).setScale(scale)
    const plots = Object.entries(this.farm?.plots ?? {})
    for (const [index, [id, plot]] of plots.entries()) this.drawPlot(id, plot, index)
    this.field.sort('depth')
    if (!plots.length) {
      this.text(this.hud, width / 2, height / 2, !this.farmState ? 'Opening the farm…' : `${this.ownerName} hasn’t opened a farm yet.`, 17)
        .setOrigin(.5).setBackgroundColor('#fff0ce').setPadding(12)
    }
    this.drawHud()
    if (this.panel === 'seeds') this.drawSeeds()
    if (this.panel === 'basket') this.drawBasket()
    if (this.panel === 'friends') this.drawFriends()
  }

  private drawPlot(id: string, plot: Plot, index: number) {
    const position = this.plotPosition(index)
    const group = this.add.container(position.x, position.y).setDepth(position.y)
    this.field.add(group)
    const tile = this.add.image(0, 0, 'plot').setDisplaySize(tileWidth, 120)
    group.add(tile)
    let cropSprite: Phaser.GameObjects.Image | undefined
    if (plot.cropId) {
      const stage = growthStage(plot, this.services.now())
      cropSprite = this.add.image(0, -3, `${plot.cropId}-${stage}`).setOrigin(.5, 1).setDisplaySize(88, 118)
        .setInteractive({ pixelPerfect: true, alphaTolerance: 32, useHandCursor: true })
      group.add(cropSprite)
      if (stage === 'mature' && (this.own || canSteal(plot, this.services.player.uid, this.services.now()))) {
        const bubble = this.add.graphics().fillStyle(0xffdf65).fillCircle(39, -57, 11).lineStyle(2, 0xfff3bb).strokeCircle(39, -57, 11)
        group.add(bubble)
        this.text(group, 39, -57, '✓', 14).setOrigin(.5)
      }
    }
    const hit = this.add.zone(0, 0, tileWidth, 120).setInteractive(
      new Phaser.Geom.Polygon([tileWidth / 2, 0, tileWidth, 60, tileWidth / 2, 120, 0, 60]), Phaser.Geom.Polygon.Contains)
    hit.input!.cursor = 'pointer'
    group.add(hit)
    const bindInput = (target: Phaser.GameObjects.Zone | Phaser.GameObjects.Image) => {
      target.on('pointerover', (pointer: Phaser.Input.Pointer) => {
        tile.setTint(0xffefae)
        this.hoverPlot = id
        this.selectedPlot = index
        this.showTooltip(id)
        this.moveTooltip(pointer.x, pointer.y)
      }).on('pointerout', () => { tile.clearTint(); this.hoverPlot = null; this.tooltip.setVisible(false) })
        .on('pointerup', () => { this.selectedPlot = index; void this.usePlot(id, index) })
    }
    bindInput(hit)
    if (cropSprite) bindInput(cropSprite)
  }

  private drawHud() {
    const { width, height } = this.scale
    const compact = width < 600
    const walletWidth = compact ? 100 : 145
    const ownerWidth = Math.min(compact ? 210 : 285, width - walletWidth - 36)
    this.frame(this.hud, 12, 12, ownerWidth, 54, true)
    this.hud.add(this.add.graphics().fillStyle(0x6e9250).fillCircle(39, 39, 17))
    this.text(this.hud, 39, 39, this.ownerName[0].toUpperCase(), 20, '#fff6d9').setOrigin(.5)
    this.text(this.hud, 65, 23, `${this.ownerName.slice(0, compact ? 15 : 23)}’s farm`, compact ? 16 : 19)
    this.text(this.hud, 65, 45, this.own ? 'Your garden' : 'Visiting a teammate', 11, '#79643d')
    this.frame(this.hud, width - walletWidth - 12, 12, walletWidth, 54, true)
    this.hud.add(this.add.image(width - walletWidth + 12, 39, 'coin').setDisplaySize(29, 30))
    this.text(this.hud, width - walletWidth + 35, 39, String(this.myFarm?.coins ?? '…'), 20).setOrigin(0, .5)

    const toolbarWidth = Math.min(width - 24, 430)
    const left = (width - toolbarWidth) / 2
    const toolbarY = height - 105
    this.frame(this.hud, left, toolbarY, toolbarWidth, 91)
    const gap = 8
    const buttonWidth = (toolbarWidth - 30 - 3 * gap) / 4
    const buttons = this.own ? [
      { label: 'Seeds', texture: `${this.selectedSeed}-mature`, active: this.tool === 'plant', run: () => this.openPanel('seeds') },
      { label: 'Harvest', texture: 'basket', active: this.tool === 'harvest', run: () => { this.tool = 'harvest'; this.panel = null; this.message = ''; this.error = false; this.draw() } },
    ] : [
      { label: 'Pick crops', texture: 'basket', active: true, run: () => { this.tool = 'pick'; this.panel = null; this.message = ''; this.draw() } },
      { label: 'My farm', texture: 'radish-mature', active: false, run: () => this.context.visit(this.services.player.uid) },
    ]
    buttons.push(
      { label: 'Basket', texture: 'coin', active: false, run: () => this.openPanel('basket') },
      { label: 'Friends', texture: '', active: false, run: () => this.openPanel('friends') },
    )
    buttons.forEach((button, index) => {
      this.button(this.hud, left + 15 + index * (buttonWidth + gap), toolbarY + 12, buttonWidth, 64,
        button.label, button.run, { texture: button.texture || undefined, active: button.active, compact, people: button.label === 'Friends' })
    })
    const hint = this.busy ? 'Saving…' : this.message || (this.own
      ? this.tool === 'plant' ? `${crops[this.selectedSeed].name} seeds · ${crops[this.selectedSeed].cost} coins. Tap an empty plot.` : 'Tap a ripe crop to harvest.'
      : 'Tap a ripe crop to pick one. Each owner keeps one.')
    this.text(this.hud, width / 2, toolbarY - 14, hint, compact ? 11 : 13, this.error ? '#8b2822' : '#3c4c2d')
      .setOrigin(.5, 1).setBackgroundColor('#fff5dceF').setPadding(8, 5).setWordWrapWidth(width - 40)
    if (!compact) {
      const friends = this.context.teammates.filter(player => player.uid !== this.services.player.uid).slice(0, 4)
      friends.forEach((player, index) => {
        const x = width - 48
        const y = 110 + index * 74
        this.hud.add(this.add.graphics().fillStyle(0x76502d).fillCircle(x, y, 24).lineStyle(2, 0xf0cf82).strokeCircle(x, y, 24)
          .fillStyle(player.online ? 0x8bc36c : 0xa2a793).fillCircle(x + 18, y + 17, 6))
        this.text(this.hud, x, y, player.name[0].toUpperCase(), 24, '#fff0c2').setOrigin(.5)
        this.text(this.hud, x, y + 30, player.name.slice(0, 9), 11, '#fff9dd').setOrigin(.5).setStroke('#42552d', 3)
        this.hud.add(this.add.zone(x, y, 60, 65).setInteractive({ useHandCursor: true }).on('pointerup', () => this.context.visit(player.uid)))
      })
    }
  }

  private openPanel(panel: Panel) { this.panel = panel; this.tooltip.setVisible(false); this.draw() }

  private panelFrame(title: string, desiredWidth: number, desiredHeight: number) {
    const { width, height } = this.scale
    const panelWidth = Math.min(width - 24, desiredWidth)
    const panelHeight = Math.min(height - 24, desiredHeight)
    const shade = this.add.rectangle(width / 2, height / 2, width, height, 0x182a17, .40).setInteractive()
    this.panels.add(shade)
    shade.on('pointerup', () => this.openPanel(null))
    const content = this.add.container((width - panelWidth) / 2, (height - panelHeight) / 2)
    this.panels.add(content)
    content.add(this.add.zone(panelWidth / 2, panelHeight / 2, panelWidth, panelHeight).setInteractive())
    this.frame(content, 0, 0, panelWidth, panelHeight, true)
    this.text(content, 20, 17, title, 22)
    this.button(content, panelWidth - 43, 12, 30, 30, '×', () => this.openPanel(null))
    return { content, width: panelWidth, height: panelHeight }
  }

  private drawSeeds() {
    const panel = this.panelFrame('Choose seeds', 465, 265)
    const cellWidth = (panel.width - 32) / 3
    cropIds.forEach((id, index) => {
      const crop = crops[id]
      const x = 16 + index * cellWidth
      panel.content.add(this.add.image(x + cellWidth / 2, 113, `${id}-mature`).setDisplaySize(64, 86))
      this.text(panel.content, x + cellWidth / 2, 158, crop.name, 14).setOrigin(.5)
      this.text(panel.content, x + cellWidth / 2, 181, `${crop.cost} coins · ${crop.seconds}s`, 11).setOrigin(.5)
      this.button(panel.content, x + 4, 204, cellWidth - 8, 35, 'Select', () => {
        this.selectedSeed = id; this.tool = 'plant'; this.panel = null; this.message = ''; this.error = false; this.draw()
      }, { active: this.selectedSeed === id, disabled: !this.myFarm || this.myFarm.coins < crop.cost })
    })
  }

  private drawBasket() {
    const panel = this.panelFrame('Your basket', 440, 325)
    cropIds.forEach((id, index) => {
      const y = 82 + index * 78
      const count = this.myFarm?.inventory[id] ?? 0
      panel.content.add(this.add.image(44, y + 17, `${id}-mature`).setDisplaySize(44, 59))
      this.text(panel.content, 78, y + 3, crops[id].name, 15)
      this.text(panel.content, 78, y + 25, `${count} crops`, 12)
      this.button(panel.content, panel.width - 145, y, 126, 40, `Sell · ${count * crops[id].price}`, () => {
        void this.act({ type: 'sell', cropId: id })
      }, { disabled: this.busy || count === 0 })
    })
  }

  private drawFriends() {
    const friends = this.context.teammates.filter(player => player.uid !== this.services.player.uid)
    const visibleCount = Math.max(1, Math.min(4, friends.length, Math.floor((this.scale.height - 170) / 86)))
    const pageCount = Math.max(1, Math.ceil(friends.length / visibleCount))
    this.friendPage = Math.min(this.friendPage, pageCount - 1)
    const panel = this.panelFrame('Friends', 460, 100 + visibleCount * 86 + (pageCount > 1 ? 48 : 0))
    if (!friends.length) this.text(panel.content, 20, 80, 'Teammates appear after they join Gather.', 13).setWordWrapWidth(panel.width - 40)
    friends.slice(this.friendPage * visibleCount, (this.friendPage + 1) * visibleCount).forEach((player, index) => {
      const y = 62 + index * 86
      panel.content.add(this.add.graphics().fillStyle(player.online ? 0x7fa54e : 0xa6ae94).fillCircle(29, y + 13, 6))
      this.text(panel.content, 44, y, player.name.slice(0, 30), 15)
      const buttonWidth = (panel.width - 56) / 3
      this.button(panel.content, 20, y + 29, buttonWidth, 32, 'Visit', () => this.context.visit(player.uid), { compact: true })
      this.button(panel.content, 28 + buttonWidth, y + 29, buttonWidth, 32, 'Chat', () => this.context.chat(player.uid), { compact: true })
      this.button(panel.content, 36 + 2 * buttonWidth, y + 29, buttonWidth, 32, 'Invite', () => {
        void this.context.invite(player.uid).then(() => this.notify(`Invited ${player.name}.`)).catch(error => this.notify(error.message, true))
      }, { compact: true })
    })
    if (pageCount > 1) {
      this.button(panel.content, 20, panel.height - 45, 80, 30, 'Previous', () => { this.friendPage--; this.draw() }, { disabled: this.friendPage === 0, compact: true })
      this.text(panel.content, panel.width / 2, panel.height - 30, `${this.friendPage + 1} / ${pageCount}`, 12).setOrigin(.5)
      this.button(panel.content, panel.width - 100, panel.height - 45, 80, 30, 'Next', () => { this.friendPage++; this.draw() }, { disabled: this.friendPage + 1 === pageCount, compact: true })
    }
  }

  private showTooltip(id: string) {
    if (this.panel) return
    const plot = this.farm?.plots[id]
    if (!plot) return
    const seconds = Math.max(0, Math.ceil((readyAt(plot) - this.services.now()) / 1000))
    const detail = !plot.cropId ? `Empty plot\nPlant ${crops[this.selectedSeed].name} · ${crops[this.selectedSeed].cost} coins`
      : seconds ? `${crops[plot.cropId].name}\nReady in ${seconds}s` : `${crops[plot.cropId].name} · ${plot.remaining} crops\n${this.own ? 'Click to harvest' : canSteal(plot, this.services.player.uid, this.services.now()) ? 'Click to pick one' : 'Already visited or reserved for owner'}`
    this.tooltip.setText(detail).setVisible(true)
  }

  private moveTooltip(x: number, y: number) {
    if (!this.tooltip?.visible) return
    this.tooltip.setPosition(Math.max(8, Math.min(x + 16, this.scale.width - this.tooltip.width - 8)), Math.max(75, y - this.tooltip.height - 18))
  }

  private async usePlot(id: string, index: number) {
    if (this.busy || this.panel) return
    const plot = this.farm?.plots[id]
    if (!plot) return
    if (!this.own) {
      if (!canSteal(plot, this.services.player.uid, this.services.now())) { this.notify('Choose a ripe crop you have not visited.'); return }
      await this.act({ type: 'steal', ownerId: this.context.ownerId, plotId: id }, index)
      return
    }
    if (!plot.cropId) {
      if (this.tool === 'harvest') { this.openPanel('seeds'); return }
      await this.act({ type: 'plant', cropId: this.selectedSeed, plotId: id }, index)
      return
    }
    if (this.services.now() < readyAt(plot)) { this.notify(`${crops[plot.cropId].name} is growing. Come back when it is ripe.`); return }
    this.tool = 'harvest'
    await this.act({ type: 'harvest', plotId: id }, index)
  }

  private async act(action: FarmAction, index?: number) {
    if (this.busy) return
    const ownerId = this.context.ownerId
    this.busy = true; this.message = ''; this.error = false; this.draw()
    try {
      await this.room.transact((state, turn) => changeFarm(state, action, turn))
      if (!this.active || ownerId !== this.context.ownerId) return
      this.message = action.type === 'plant' ? 'Planted. Growth continues while you’re away.'
        : action.type === 'sell' ? 'Crops sold.' : action.type === 'steal' ? 'One crop added to your basket.' : 'Harvest added to your basket.'
      if (index !== undefined) this.rewardEffect(index, action.type === 'plant' ? 'Planted' : 'Collected')
    } catch (failure) { this.message = failure instanceof Error ? failure.message : 'Could not save.'; this.error = true }
    finally { this.busy = false; if (this.active) this.draw() }
  }

  private rewardEffect(index: number, message: string) {
    const point = this.plotPosition(index)
    const text = this.text(this.effects, this.field.x + point.x * this.field.scaleX,
      this.field.y + point.y * this.field.scaleY - 50, message, 21, '#fff4b0').setOrigin(.5).setStroke('#42602c', 4)
    this.tweens.add({ targets: text, y: text.y - 70, alpha: 0, duration: 1200, ease: 'Sine.easeOut', onComplete: () => text.destroy() })
  }

  private notify(message: string, error = false) {
    if (!this.active) return
    this.message = message; this.error = error; this.draw()
  }

  private onKey(event: KeyboardEvent) {
    if (document.activeElement !== this.game.canvas) return
    const indexChange: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }
    if (event.key in indexChange) {
      event.preventDefault()
      this.selectedPlot = Phaser.Math.Clamp(this.selectedPlot + indexChange[event.key], 0, 5)
      const id = Object.keys(this.farm?.plots ?? {})[this.selectedPlot]
      if (id) {
        this.hoverPlot = id; this.showTooltip(id)
        const position = this.plotPosition(this.selectedPlot)
        this.moveTooltip(this.field.x + position.x * this.field.scaleX, this.field.y + position.y * this.field.scaleY)
      }
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const id = Object.keys(this.farm?.plots ?? {})[this.selectedPlot]
      if (id) void this.usePlot(id, this.selectedPlot)
    }
    if (event.key === 'Escape') this.openPanel(null)
    if (event.key.toLowerCase() === 'p') this.openPanel('seeds')
    if (event.key.toLowerCase() === 'h') { this.tool = 'harvest'; this.panel = null; this.message = ''; this.draw() }
    if (event.key.toLowerCase() === 'b') this.openPanel('basket')
    if (event.key.toLowerCase() === 'f') this.openPanel('friends')
  }
}
