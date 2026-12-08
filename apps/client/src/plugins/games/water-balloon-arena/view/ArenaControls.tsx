import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Droplet } from 'lucide-react'
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import type { Input, Move } from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import { DIRECTIONS } from '@/plugins/games/water-balloon-arena/model/constants.ts'

const MOVES = {
  up: { label: 'Move up', Icon: ArrowUp, keys: ['ArrowUp', 'w'] },
  left: { label: 'Move left', Icon: ArrowLeft, keys: ['ArrowLeft', 'a'] },
  right: { label: 'Move right', Icon: ArrowRight, keys: ['ArrowRight', 'd'] },
  down: { label: 'Move down', Icon: ArrowDown, keys: ['ArrowDown', 's'] },
}

/* @bypass maintainable/single-use-helper -- Maps a key event to an arena command. */
const keyCommand = (event: KeyboardEvent<HTMLElement>, down: boolean): Move | 'place' | null => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return null
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
  if (down && key === ' ' && event.target === event.currentTarget) return 'place'
  return DIRECTIONS.find((direction) => MOVES[direction].keys.includes(key)) ?? null
}

const ArenaControls = ({
  active,
  send,
  children,
}: {
  active: boolean
  send: (input: Input) => void
  children: ReactNode
}) => {
  const focus = useRef<HTMLElement>(null)
  const held = useRef<Move[]>([])
  const release = () => {
    held.current = []
    send({ kind: 'move', direction: null })
  }

  useEffect(() => {
    if (active) focus.current?.focus({ preventScroll: true })
  }, [active])

  const handleKey = (event: KeyboardEvent<HTMLElement>, down: boolean) => {
    const command = active ? keyCommand(event, down) : null
    if (!command) return
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat) return
    if (command === 'place') {
      send({ kind: 'place' })
      return
    }
    held.current = held.current.filter((direction) => direction !== command)
    if (down) held.current.push(command)
    send({ kind: 'move', direction: held.current.at(-1) ?? null })
  }

  return (
    <section
      ref={focus}
      className="water-arena-field"
      aria-label="Arena controls"
      tabIndex={active ? 0 : undefined}
      onKeyDown={(event) => handleKey(event, true)}
      onKeyUp={(event) => handleKey(event, false)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) release()
      }}
    >
      {children}
      {active && (
        <>
          <p className="water-arena-hint">Arrow keys or WASD to move. Space to place a balloon.</p>
          <div className="water-arena-actions">
            {DIRECTIONS.map((direction) => {
              const { Icon, label } = MOVES[direction]
              return (
                <button
                  key={direction}
                  type="button"
                  aria-label={label}
                  title={label}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return
                    event.currentTarget.setPointerCapture(event.pointerId)
                    send({ kind: 'move', direction })
                  }}
                  onLostPointerCapture={release}
                  onClick={(event) => {
                    if (event.detail === 0) {
                      send({ kind: 'move', direction })
                      release()
                    }
                  }}
                >
                  <Icon size={20} aria-hidden="true" />
                </button>
              )
            })}
            <button type="button" data-primary onClick={() => send({ kind: 'place' })}>
              <Droplet size={17} aria-hidden="true" /> Place balloon
            </button>
          </div>
        </>
      )}
    </section>
  )
}

export { ArenaControls }
