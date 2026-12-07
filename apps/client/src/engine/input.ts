import type Phaser from 'phaser'
import type { Dispose } from '@/shared/types.ts'
import { moveDirection, type MoveDirection } from './movement.helper.ts'
import type { DirectionInputContract } from './types.ts'

const INPUT_CONFIG = {
  shutdownEvent: 'shutdown',
  editableTags: new Set<string>(['INPUT', 'TEXTAREA', 'SELECT']),
  directionKeys: {
    arrowup: 'up',
    w: 'up',
    arrowdown: 'down',
    s: 'down',
    arrowleft: 'left',
    a: 'left',
    arrowright: 'right',
    d: 'right',
  },
} as const

type DirectionKey = keyof typeof INPUT_CONFIG.directionKeys

interface KeyboardEventSource {
  addEventListener(type: string, listener: EventListener): void
  removeEventListener(type: string, listener: EventListener): void
}

interface EditableElementCandidate {
  tagName?: string
  isContentEditable?: boolean
}

class DirectionInput implements DirectionInputContract {
  private readonly scene: Phaser.Scene
  private readonly eventSource: KeyboardEventSource
  private readonly heldDirectionKeys: string[] = []
  private readonly pressListeners = new Map<string, Set<() => void>>()
  private isDestroyed = false

  private readonly handleKeyDownListener: EventListener
  private readonly handleKeyUpListener: EventListener
  private readonly handleBlurListener: EventListener
  private readonly handleSceneShutdown: () => void

  constructor(scene: Phaser.Scene, eventSource: KeyboardEventSource = window) {
    this.scene = scene
    this.eventSource = eventSource

    this.scene.input?.keyboard?.disableGlobalCapture()

    this.handleKeyDownListener = (event) => this.handleKeyDown(event as KeyboardEvent)
    this.handleKeyUpListener = (event) => this.handleKeyUp(event as KeyboardEvent)
    this.handleBlurListener = () => this.clearHeldDirections()
    this.handleSceneShutdown = () => this.destroy()

    this.eventSource.addEventListener('keydown', this.handleKeyDownListener)
    this.eventSource.addEventListener('keyup', this.handleKeyUpListener)
    this.eventSource.addEventListener('blur', this.handleBlurListener)
    this.scene.events.once(INPUT_CONFIG.shutdownEvent, this.handleSceneShutdown)
  }

  direction(): MoveDirection | null {
    const held = new Set(
      this.heldDirectionKeys.map((key) => INPUT_CONFIG.directionKeys[key as DirectionKey]),
    )
    return moveDirection({
      x: Number(held.has('right')) - Number(held.has('left')),
      y: Number(held.has('down')) - Number(held.has('up')),
    })
  }

  onPress(key: string, listener: () => void): Dispose {
    const normalizedKey = key.toLowerCase()
    let keyListeners = this.pressListeners.get(normalizedKey)
    if (!keyListeners) {
      keyListeners = new Set()
      this.pressListeners.set(normalizedKey, keyListeners)
    }

    keyListeners.add(listener)
    return () => {
      keyListeners.delete(listener)
    }
  }

  destroy(): void {
    if (this.isDestroyed) {
      return
    }
    this.isDestroyed = true

    this.eventSource.removeEventListener('keydown', this.handleKeyDownListener)
    this.eventSource.removeEventListener('keyup', this.handleKeyUpListener)
    this.eventSource.removeEventListener('blur', this.handleBlurListener)
    this.scene.events.off(INPUT_CONFIG.shutdownEvent, this.handleSceneShutdown)

    this.clearHeldDirections()
    this.pressListeners.clear()
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (this.isDestroyed || this.isEditableTarget(event.target)) {
      return
    }

    const normalizedKey = event.key.toLowerCase()
    if (normalizedKey in INPUT_CONFIG.directionKeys) {
      this.recordDirectionKeyDown(normalizedKey)
    }

    if (!event.repeat) {
      this.notifyPressListeners(normalizedKey)
    }
  }

  private handleKeyUp(event: KeyboardEvent): void {
    if (this.isDestroyed) {
      return
    }

    const normalizedKey = event.key.toLowerCase()
    const index = this.heldDirectionKeys.indexOf(normalizedKey)
    if (index !== -1) {
      this.heldDirectionKeys.splice(index, 1)
    }
  }

  private recordDirectionKeyDown(normalizedKey: string): void {
    if (this.heldDirectionKeys.includes(normalizedKey)) {
      return
    }
    this.heldDirectionKeys.push(normalizedKey)
  }

  private notifyPressListeners(normalizedKey: string): void {
    const listeners = this.pressListeners.get(normalizedKey)
    if (!listeners || listeners.size === 0) {
      return
    }

    for (const listener of Array.from(listeners)) {
      listener()
    }
  }

  private clearHeldDirections(): void {
    this.heldDirectionKeys.length = 0
  }

  private isEditableTarget(target: EventTarget | null): boolean {
    if (this.isEditableElement(target)) {
      return true
    }

    if (typeof document !== 'undefined') {
      return this.isEditableElement(document.activeElement)
    }

    return false
  }

  private isEditableElement(candidate: unknown): boolean {
    if (typeof candidate !== 'object' || candidate === null) {
      return false
    }

    const element = candidate as EditableElementCandidate
    if (element.isContentEditable === true) {
      return true
    }

    if (typeof element.tagName === 'string') {
      return INPUT_CONFIG.editableTags.has(element.tagName.toUpperCase())
    }

    return false
  }
}

export { DirectionInput }
export type { KeyboardEventSource }
