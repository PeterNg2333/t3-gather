import { useEffect, useMemo } from 'react'
import type { GameProps } from '../../core/games'
import { PhaserHost } from '../../core/PhaserHost'
import { FarmScene } from './FarmScene'
import './farm.css'

const canvasLabel = 'Farm game. Arrow keys select a plot, Enter uses it. P opens seeds, H selects harvest, B opens your basket, F opens friends, Escape closes a panel.'

export function Farm({ services, location, teammates, visit, invite, chat }: GameProps) {
  const ownerId = location.playerId ?? services.player.uid
  const scene = useMemo(() => new FarmScene(services, location.roomId, { ownerId, teammates, visit, invite, chat }),
    [services, location.roomId])
  useEffect(() => { scene.setContext({ ownerId, teammates, visit, invite, chat }) }, [scene, ownerId, teammates, visit, invite, chat])
  return <section className="farm-game-canvas"><PhaserHost scene={scene} label={canvasLabel} /></section>
}
