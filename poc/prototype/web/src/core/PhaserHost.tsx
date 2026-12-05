import { useEffect, useRef, useState } from 'react'
import Phaser from 'phaser'
import './phaser.css'

export function PhaserHost({ scene, label }: { scene: Phaser.Scene; label: string }) {
  const host = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const parent = host.current!
    let game: Phaser.Game
    try {
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent,
        width: Math.max(1, parent.clientWidth),
        height: Math.max(1, parent.clientHeight),
        backgroundColor: '#a7c57e',
        banner: false,
        audio: { noAudio: true },
        scale: { mode: Phaser.Scale.RESIZE },
        scene: [scene],
        callbacks: { postBoot: instance => {
          instance.canvas.tabIndex = 0
          instance.canvas.setAttribute('role', 'application')
          instance.canvas.setAttribute('aria-label', label)
        } },
      })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The game could not start.')
      return
    }
    const resize = new ResizeObserver(() => {
      if (game.isBooted && parent.clientWidth && parent.clientHeight) game.scale.resize(parent.clientWidth, parent.clientHeight)
    })
    resize.observe(parent)
    return () => { resize.disconnect(); game.destroy(true) }
  }, [scene, label])
  return <div className="game-canvas-host" ref={host}>{error && <p role="alert">{error}</p>}</div>
}
