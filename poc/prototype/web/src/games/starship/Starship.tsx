import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import {
  capture, captureAt, captureWinsRequired, dayInJapan, encounterFor, evolve, evolutionOf, lead, makeExample, planetOpen, planets,
  newSave, restoreSave, setLead, source, species, stageStatus, startBattle, statsFor, usableMoves, useMove, xpToNextLevel,
  moves, learnedMoves, equippedMoves, setCreatureMoves, natures, assignStoredXp, bosses, makeBossPractice,
  switchBattleCreature, useBattleItem, resupply, incubate, hatch, exchangeBlackCrystal, battleType,
} from './game.ts'
import type { Battle, Creature, Fighter, Save } from './game.ts'
import artData from './content/art.json'
import arenaData from './content/arenas.json'
import './starship.css'

const saveKey = 't3-gather.starship.v1'
type SpritePose = 'idle' | 'attack' | 'hit'
type SpriteArt = { idle: string; idleAlternate?: string; attack?: string; hit?: string; facing: string; idleMs?: number; heightScale?: number }
const art: Record<string, SpriteArt> = artData
const spriteFiles = import.meta.glob<string>(['./assets/*.webp', '!./assets/ember.webp', '!./assets/owl.webp', '!./assets/mushroom.webp', '!./assets/otter.webp', '!./assets/forest-arena.webp'], { eager: true, query: '?url', import: 'default' })
const spriteUrl = (file: string) => spriteFiles[`./assets/${file}`]
const arenas: Record<string, string> = arenaData

function loadCampaign() {
  try {
    const raw = window.localStorage.getItem(saveKey)
    if (raw && JSON.parse(raw).version === 1 && !window.localStorage.getItem(`${saveKey}.before-original-data`)) {
      window.localStorage.setItem(`${saveKey}.before-original-data`, raw)
    }
    if (raw && JSON.parse(raw).version === 2 && !window.localStorage.getItem(`${saveKey}.before-boss-data`)) {
      window.localStorage.setItem(`${saveKey}.before-boss-data`, raw)
    }
    if (raw && JSON.parse(raw).version === 3 && !window.localStorage.getItem(`${saveKey}.before-boss-expansion`)) {
      window.localStorage.setItem(`${saveKey}.before-boss-expansion`, raw)
    }
    return restoreSave(raw)
  } catch {
    return newSave()
  }
}

function Portrait({ id }: { id: string }) {
  const image = art[species[id].portrait]
  if (image) return <img className="portrait-image" src={spriteUrl(image.idle)} alt="" draggable={false} />
  return <span className={`portrait portrait--${species[id].portrait}`} aria-hidden="true"><i /><b /></span>
}

function BattleCard({ fighter, label, side }: { fighter: Fighter; label: string; side: 'player' | 'opponent' }) {
  const entry = species[fighter.speciesId]
  const stats = statsFor(fighter)
  return <div className={`battle-card battle-card--${side}`}>
    <div className="hud-portrait"><Portrait id={fighter.speciesId} /></div>
    <div className="hud-data">
      <span className="eyebrow">{label} · {battleType(fighter)}</span>
      <div className="creature-name"><strong>{entry.name}</strong><span>Lv. {fighter.level}</span></div>
      {entry.originalName && <span className="muted-text" lang="zh-Hant">{entry.originalName}</span>}
      <div className="hp-row"><span>HP</span><progress aria-label={`${entry.name} HP`} max={stats.hp} value={fighter.hp} /><span>{fighter.hp}/{stats.hp}</span></div>
      <details className="stats">
        <summary>Stats</summary>
        <div>ATK {stats.attack} · DEF {stats.defense} · SP ATK {stats.specialAttack} · SP DEF {stats.specialDefense} · SPD {stats.speed}<br />IV {fighter.iv ?? 0} · {natures[fighter.nature ?? 21].name}<br />{Object.entries(fighter.stages ?? {}).filter(([, value]) => value !== 0).map(([stat, value]) => `${stat} ${value > 0 ? '+' : ''}${value}`).join(' · ')}</div>
      </details>
      {Boolean(fighter.conditions?.length) && <span className="condition-label">{fighter.conditions!.map(condition => `${condition.kind} (${condition.turns})`).join(' · ')}</span>}
    </div>
  </div>
}

function BattleSprite({ battle, side }: { battle: Battle; side: 'player' | 'opponent' }) {
  const [pose, setPose] = useState<SpritePose>('idle')
  const entry = species[battle[side].speciesId]
  const swing = battle.impacts?.findIndex(impact => impact.from === side) ?? -1
  const received = battle.impacts?.findIndex(impact => impact.from !== side) ?? -1
  const captured = side === 'opponent' && battle.result === 'caught'
  const fainted = battle[side].hp === 0
  const image = art[entry.portrait]
  const mirrored = image && image.facing !== (side === 'player' ? 'right' : 'left')
  const timing = { '--swing-delay': `${swing * 240}ms`, '--hit-delay': `${received * 240 + 170}ms`, '--idle-duration': `${image?.idleMs ?? 1400}ms`, '--art-height': `${(image?.heightScale ?? 1) * 100}%` } as CSSProperties

  useEffect(() => {
    for (const file of [image?.attack, image?.hit]) {
      if (file) new Image().src = spriteUrl(file)
    }
    if (captured || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timers: number[] = []
    function queue(next: SpritePose, delay: number, duration: number) {
      timers.push(window.setTimeout(() => setPose(next), delay))
      if (!(fainted && next === 'hit')) {
        timers.push(window.setTimeout(() => setPose(current => current === next ? 'idle' : current), delay + duration))
      }
    }
    if (image?.attack && swing >= 0) queue('attack', swing * 240, 230)
    if (image?.hit && received >= 0) queue('hit', received * 240 + 170, 200)
    return () => timers.forEach(window.clearTimeout)
  }, [captured, fainted, image, received, swing])

  return <div className={`arena-sprite arena-sprite--${side}${swing >= 0 ? ' arena-sprite--attack' : ''}`} style={timing}>
    <div className={`sprite-motion${received >= 0 ? ' sprite-motion--hit' : ''}${captured ? ' sprite-motion--captured' : ''}${fainted ? ' sprite-motion--fainted' : ''}`}>
      {image ? <div className={`sprite-art${mirrored ? ' sprite-art--mirrored' : ''}${pose === 'idle' && image.idleAlternate ? ' sprite-art--idle' : ''}`} data-pose={pose}>
        <img className="sprite-frame" src={spriteUrl(image[pose] ?? image.idle)} alt="" draggable={false} />
        {pose === 'idle' && image.idleAlternate && <img className="sprite-frame sprite-frame--alternate" src={spriteUrl(image.idleAlternate)} alt="" draggable={false} />}
      </div> : <Portrait id={battle[side].speciesId} />}
    </div>
  </div>
}

function Encounter({ battle, capsules, wins, roster, supplies, act, flee }: {
  battle: Battle
  capsules: number
  wins: number
  roster: Creature[]
  supplies: Save['supplies']
  act: (action: (save: Save) => Save) => void
  flee: () => void
}) {
  const [animating, setAnimating] = useState(false)
  const [panel, setPanel] = useState<'moves' | 'capture' | 'items' | 'squad'>('moves')
  const animationTimer = useRef<number | undefined>(undefined)
  useEffect(() => { if (battle.awaitingSwitch) setPanel('squad') }, [battle.awaitingSwitch])
  const encounter = encounterFor(battle)
  const threshold = captureAt(battle)
  const captureUnlocked = wins >= captureWinsRequired
  const frameKey = `${battle.turn}-${battle.result ?? ''}`
  const terrain = planets.find(planet => planet.id === (encounter.locationPlanetId ?? battle.planetId))!.terrain
  const arenaStyle = { '--arena-art': `url("${spriteUrl(arenas[terrain])}")` } as CSSProperties
  const availableMoves = usableMoves(battle.player)
  const captureMessage = threshold === undefined ? 'Boss creatures cannot be captured.'
    : !captureUnlocked ? `${wins}/${captureWinsRequired} wild ${species[battle.opponent.speciesId].name} defeats. Win ${captureWinsRequired} battles to unlock capture.`
    : capsules < 1 ? 'Clear a new stage to earn a capsule.' : `Capture ready. Weaken the target to ${threshold} HP or below.`

  useEffect(() => () => window.clearTimeout(animationTimer.current), [])
  useEffect(() => { if (!battle.result) setPanel('moves') }, [battle.result])

  function animate(action: (save: Save) => Save) {
    if (animating) return
    setAnimating(true)
    act(action)
    animationTimer.current = window.setTimeout(() => setAnimating(false), window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 170 : 900)
  }

  return <>
    <div className="battlefield" style={arenaStyle}>
      <div className="arena-hud">
        <BattleCard fighter={battle.player} label="Your lead" side="player" />
        <BattleCard fighter={battle.opponent} label={encounter.boss ? 'Boss' : 'Wild'} side="opponent" />
      </div>
      <div className="battle-round">{battle.result === 'won' ? 'VICTORY' : battle.result === 'caught' ? 'CAPTURED' : battle.result === 'lost' ? 'DEFEAT' : `ROUND ${battle.turn}`}</div>
      <div className={`arena-characters${battle.turn === 1 && !battle.impacts?.length && !battle.result ? ' arena-characters--enter' : ''}`} key={frameKey} aria-hidden="true">
        <BattleSprite battle={battle} side="player" />
        <BattleSprite battle={battle} side="opponent" />
      </div>
      <div className="combat-fx" key={`fx-${frameKey}`} aria-hidden="true">
        {battle.impacts?.map((impact, index) => <div className={`combat-impact combat-impact--${impact.from} combat-impact--${impact.type}`}
          key={impact.from} style={{ animationDelay: `${index * 240}ms` }}><b>{impact.label ?? `−${impact.damage}`}</b></div>)}
        {battle.result === 'caught' && <><div className="capsule-flight" /><div className="capture-fx"><i /><b /><span /></div></>}
      </div>
    </div>
    <div className="battle-dock">
      <div className="battle-log" aria-live="polite"><h2>Battle log</h2><div>{battle.log.slice(-4).map((line, index) => <p key={`${index}-${line}`}>{line}</p>)}</div></div>
      <div className="tactics">
        <div className="tactics-heading"><Portrait id={battle.player.speciesId} /><div><strong>{species[battle.player.speciesId].name}</strong><small>{species[battle.player.speciesId].originalName} · {panel === 'moves' ? 'Select a move' : panel === 'squad' ? 'Your team' : 'Inventory'}</small></div></div>
        {battle.result ? <div className="battle-outcome"><strong>{battle.result === 'won' ? 'Victory!' : battle.result === 'caught' ? 'New teammate!' : 'Try again'}</strong><p>{battle.result === 'caught' ? `${species[battle.opponent.speciesId].name} joined your squad.` : battle.result === 'won' ? 'Rewards added to your squad.' : 'Your lead will recover for the next encounter.'}</p></div>
          : panel === 'moves' ? <div className="moves" aria-label="Moves">
            {availableMoves.map(move => <button key={move.id} className={`move move--${move.type}`} type="button" disabled={!move.remaining || animating || battle.awaitingSwitch || !battle.player.hp}
              title={`${move.name} · ${move.category} · Accuracy ${move.alwaysHit ? 'always' : `${move.accuracy}%`} · Priority ${move.priority} · ${move.description}`}
              onClick={() => animate(current => useMove(current, move.id, dayInJapan()))}>
              <strong lang="zh-Hans">{move.originalName}</strong><span className="move-type" aria-label={move.type}>{move.type.slice(0, 1).toUpperCase()}</span>
              <small>{move.category === 'status' ? 'Status' : `Power ${move.power}`}{move.priority > 0 ? ` · +${move.priority}` : ''}<b>{move.id === 'struggle' ? '∞' : `${move.remaining}/${move.pp}`}</b></small>
            </button>)}
            {Array.from({ length: Math.max(0, 4 - availableMoves.length) }, (_, index) => <div className="move move--empty" key={`empty-${index}`} aria-hidden="true">—</div>)}
          </div> : panel === 'squad' ? <div className="dock-squad"><p>{battle.awaitingSwitch ? 'Choose a teammate to continue.' : 'Switching gives the opponent a turn.'}</p><div>{roster.filter(creature => battle.team?.[creature.id]).map(creature => <button type="button" key={creature.id} disabled={animating || creature.id === battle.activeId || !battle.team?.[creature.id]?.hp} onClick={() => animate(current => switchBattleCreature(current, creature.id, dayInJapan()))}><Portrait id={creature.speciesId} /><span>{species[creature.speciesId].name}<small>Lv. {creature.level} - HP {creature.id === battle.activeId ? battle.player.hp : battle.team?.[creature.id]?.hp}</small></span></button>)}</div></div>
            : <div className="capture-action"><p>{panel === 'items' ? `Capture capsules in bag: ${capsules}` : captureMessage}</p>
              <button className="primary" type="button" disabled={animating || !battle.player.hp || battle.awaitingSwitch || threshold === undefined || !captureUnlocked || battle.opponent.hp > (threshold ?? 0) || capsules < 1}
                onClick={() => animate(current => capture(current, dayInJapan()))}>Throw capsule · {capsules}</button>
              {panel === 'items' && <small>{captureMessage}</small>}
              {panel === 'items' && <div className="battle-medicine">
                <button type="button" disabled={animating || !supplies.hpPotions || battle.awaitingSwitch} onClick={() => animate(current => useBattleItem(current, 'hpPotions', dayInJapan()))}>Restore 100 HP · {supplies.hpPotions}</button>
                <button type="button" disabled={animating || !supplies.ppPotions || battle.awaitingSwitch} onClick={() => animate(current => useBattleItem(current, 'ppPotions', dayInJapan()))}>Restore 10 PP · {supplies.ppPotions}</button>
              </div>}
            </div>}
      </div>
      <div className="command-pad" aria-label="Battle commands">
        <button className="command command--capture" aria-pressed={panel === 'capture'} disabled={Boolean(battle.result)} onClick={() => setPanel('capture')}><i aria-hidden="true">◎</i>Capture</button>
        <button className="command command--items" aria-pressed={panel === 'items'} disabled={Boolean(battle.result)} onClick={() => setPanel('items')}><i aria-hidden="true">▣</i>Items</button>
        <button className="command command--fight" aria-pressed={panel === 'moves'} disabled={Boolean(battle.result) || battle.awaitingSwitch} onClick={() => setPanel('moves')}>Fight</button>
        <button className="command command--squad" aria-pressed={panel === 'squad'} disabled={Boolean(battle.result)} onClick={() => setPanel('squad')}><i aria-hidden="true">♟</i>Squad</button>
        <button className="command command--flee" disabled={animating} onClick={flee}><i aria-hidden="true">↗</i>{battle.result ? 'Map' : 'Run'}</button>
      </div>
    </div>
    {!battle.result && <div className="battle-hint"><span>{battle.awaitingSwitch ? 'Choose Squad' : animating ? 'Resolving turn…' : 'Your command'}</span>{bosses[encounter.bossId ?? '']?.guide ?? captureMessage}</div>}
  </>
}

export function Starship() {
  const [campaign, setCampaign] = useState(loadCampaign)
  const [practice, setPractice] = useState<Save | null>(null)
  const [showBattle, setShowBattle] = useState(Boolean(campaign.battle))
  const [planetId, setPlanetId] = useState(campaign.battle?.planetId ?? planets[0].id)
  const [stage, setStage] = useState(campaign.battle?.stage ?? 1)
  const [day, setDay] = useState(dayInJapan)
  const [saveError, setSaveError] = useState(false)
  const [xpAmount, setXpAmount] = useState('100')
  const [now, setNow] = useState(Date.now)
  const save = practice ?? campaign
  const planet = planets.find(item => item.id === planetId) ?? planets[0]
  const encounter = planet.stages[stage - 1]
  const prerequisite = planet.requires && planets.find(item => item.id === planet.requires?.planetId)
  const active = lead(save)
  const status = stageStatus(save, planet, stage, day)
  const battle = save.battle
  const battleOpen = Boolean(battle && !battle.result)
  const target = evolutionOf(active)

  useEffect(() => {
    document.title = 'Starship · T3 Gather'
    const clock = window.setInterval(() => { setDay(dayInJapan()); setNow(Date.now()) }, 2_000)
    return () => window.clearInterval(clock)
  }, [])

  useEffect(() => {
    try {
      window.localStorage.setItem(saveKey, JSON.stringify(campaign))
      setSaveError(false)
    } catch {
      setSaveError(true)
    }
  }, [campaign])

  function act(action: (current: Save) => Save) {
    if (practice) setPractice(current => current && action(current))
    else setCampaign(action)
    setDay(dayInJapan())
  }

  function openPlanet(id: string, progress = save) {
    const next = planets.find(item => item.id === id)
    if (!next) return
    setPlanetId(id)
    setStage(Math.max(1, Math.min(next.stages.length, (progress.cleared[id] ?? 0) + 1)))
    setShowBattle(false)
  }

  function playExample(key: 'capture' | 'boss' | 'ocean') {
    const example = makeExample(key, dayInJapan())
    if (!example.battle) return
    setPractice(example)
    setPlanetId(example.battle.planetId)
    setStage(example.battle.stage)
    setShowBattle(true)
  }

  function returnToCampaign() {
    setPractice(null)
    openPlanet(campaign.battle?.planetId ?? planets[0].id, campaign)
    setShowBattle(Boolean(campaign.battle && !campaign.battle.result))
  }

  function practiceBoss(id: string) {
    const next = makeBossPractice(id, dayInJapan())
    if (!next.battle) return
    setPractice(next); setPlanetId(next.battle.planetId); setStage(next.battle.stage); setShowBattle(true)
  }

  const pausedBattle = battleOpen && !showBattle

  return <main className="starship">
    <header className="starship-header">
      <div className="brand"><span className="brand-mark" aria-hidden="true">✦</span><div>STARSHIP<span>SEER FIELD MISSIONS · T3 GATHER</span></div></div>
      <nav aria-label="Game navigation"><span className="day-status"><i /> {practice ? 'Practice' : save.lastClearDay === day ? 'Daily clear complete' : 'Daily clear available'}{!practice && ' · JST'}</span><a href="?">Gather chat ↗</a></nav>
    </header>

    {saveError && <p className="save-error" role="status">Local storage is unavailable. Campaign progress is held in this window.</p>}
    {showBattle && battle ? (() => {
      const currentEncounter = encounterFor(battle)
      const location = planets.find(item => item.id === (currentEncounter.locationPlanetId ?? battle.planetId)) ?? planets[0]
      const wins = save.wildWins[battle.opponent.speciesId] ?? 0
      const unlocked = battle.result === 'won' && battle.firstClear && currentEncounter.boss
        ? planets.find(item => item.requires?.planetId === battle.planetId && item.requires.stage === battle.stage && planetOpen(save, item))
        : undefined
      return <section className={`console encounter terrain--${location.terrain}`} aria-label="Encounter">
        <div className="encounter-header">
          <div><span className="eyebrow">{location.name} / Stage {battle.stage}</span><h1>{currentEncounter.name}</h1></div>
          <span className="status-tag">{battle.result === 'won' ? 'Victory' : battle.result === 'caught' ? 'Captured' : battle.result === 'lost' ? 'Defeat' : `Turn ${battle.turn}`}</span>
        </div>
        <Encounter battle={battle} capsules={save.capsules} wins={wins} roster={save.roster} supplies={save.supplies} act={act} flee={() => {
          act(current => ({ ...current, battle: undefined }))
          openPlanet(battle.planetId)
        }} />
        <div className="battle-footer">
          <button className="quiet-button" type="button" onClick={() => openPlanet(battle.planetId)}>{battle.result ? 'Back to star map' : 'Pause and view map'}</button>
          {unlocked && <button className="primary" type="button" onClick={() => openPlanet(unlocked.id)}>{unlocked.name} unlocked →</button>}
          {battle.result === 'won' && !currentEncounter.boss && <button className="primary" type="button"
            onClick={() => act(current => startBattle(current, location, battle.stage, dayInJapan()))}>
            Fight another · {Math.min(wins, captureWinsRequired)}/{captureWinsRequired}
          </button>}
          {practice && <button className="quiet-button" type="button" onClick={returnToCampaign}>Return to campaign</button>}
        </div>
      </section>
    })() : <div className="starship-grid">
      <section className="console map-menu" aria-labelledby="map-title">
        <h2 id="map-title">Star map</h2>
        {planets.map(item => <button key={item.id} type="button" aria-pressed={item.id === planet.id}
          className="planet-select" onClick={() => openPlanet(item.id)}>
          <span className={`planet-dot planet-dot--${item.terrain}`} aria-hidden="true" />
          <span><strong>{item.name}</strong><small lang="zh-Hant">{item.originalName}</small></span>
          <span className="planet-progress">{item.stages.length === 0 ? 'Planned' : planetOpen(save, item) ? `${save.cleared[item.id] ?? 0}/${item.stages.length}` : 'Locked'}</span>
        </button>)}
        {practice && <button className="quiet-button" type="button" onClick={returnToCampaign}>Return to campaign</button>}
      </section>

      <section className="console planet-detail" aria-labelledby="planet-title">
        <div className={`planet-hero terrain--${planet.terrain}`}>
          <div className="planet-copy"><h1 id="planet-title">{planet.name}</h1><span className="planet-original" lang="zh-Hant">{planet.originalName}</span></div>
          <p>{planet.summary}</p>
        </div>
        <div className="route">
          {planet.stages.length > 0 ? <>
            <h2>Stages</h2>
            <div className="stage-buttons" aria-label="Stages">{planet.stages.map((item, index) => {
              const number = index + 1
              const entry = stageStatus(save, planet, number, day)
              return <button key={item.name} type="button" className={`stage-number stage-number--${entry}`}
                aria-label={`Stage ${number}${item.boss ? ' boss' : ''}: ${entry.replace('-', ' ')}`} aria-pressed={stage === number}
                onClick={() => setStage(number)}>{number}{item.boss && <small aria-hidden="true">✦</small>}</button>
            })}</div>
          </> : <p className="muted-text">White Planet is a future campaign destination.</p>}
          {encounter && <div className="stage-card">
            <div><span className="eyebrow">Stage {stage}{encounter.boss ? ' · Boss' : ''}</span><h3>{encounter.name}</h3>
              <p>{species[encounter.creatureId].name} · Lv. {encounter.level} · documented level</p></div>
            {pausedBattle ? <button className="primary" type="button" onClick={() => setShowBattle(true)}>Resume encounter</button>
              : <button className="primary" type="button" disabled={status === 'locked' || status === 'daily-limit'} onClick={() => {
                act(current => startBattle(current, planet, stage, dayInJapan()))
                setShowBattle(true)
              }}>{status === 'locked' ? 'Locked' : status === 'daily-limit' ? 'Next day' : status === 'cleared' ? 'Fight again' : 'Fight →'}</button>}
          </div>}
          {!encounter && pausedBattle && <button className="primary" type="button" onClick={() => setShowBattle(true)}>Resume encounter</button>}
          {status === 'daily-limit' && <p className="muted-text">One first clear per JST day. Cleared stages can still be replayed.</p>}
          {status === 'locked' && encounter && <p className="muted-text">{prerequisite && planet.requires && !planetOpen(save, planet)
            ? `Clear ${prerequisite.name} stage ${planet.requires.stage} to unlock this planet.`
            : 'Clear the previous stage to continue.'}</p>}
          {pausedBattle && <button className="quiet-button abandon" type="button" onClick={() => act(current => ({ ...current, battle: undefined }))}>Leave paused encounter</button>}
        </div>
      </section>

      <aside className="console squad" aria-labelledby="squad-title">
        <h2 id="squad-title">Squad <small>{save.roster.length}</small></h2>
        {save.roster.map(creature => <button className="squad-member" type="button" aria-pressed={creature.id === active.id}
          key={creature.id} disabled={battleOpen} onClick={() => act(current => setLead(current, creature.id))}>
          <Portrait id={creature.speciesId} /><span><strong>{species[creature.speciesId].name}</strong><small lang="zh-Hant">{species[creature.speciesId].originalName}</small><small>Lv. {creature.level} · {species[creature.speciesId].type}</small></span>
        </button>)}
        <div className="xp"><span>Lead XP</span><progress aria-label="Lead experience" max={xpToNextLevel(active) || 1} value={active.level === 100 ? 1 : active.xp} /><span>{active.level === 100 ? 'MAX' : `${active.xp}/${xpToNextLevel(active)}`}</span></div>
        <details className="stored-experience"><summary>Stored experience · {save.storedXp}</summary>
          <p>Novice task: defeat Mo Gu Guai for 3,000 stored XP, once. Assign it to your selected lead between battles.</p>
          <label>XP to assign<input type="number" min="1" max={save.storedXp} step="1" value={xpAmount} disabled={battleOpen} onChange={event => setXpAmount(event.target.value)} /></label>
          <button className="quiet-button" type="button" disabled={battleOpen || active.level >= 100 || !Number.isSafeInteger(Number(xpAmount)) || Number(xpAmount) <= 0 || Number(xpAmount) > save.storedXp}
            onClick={() => act(current => assignStoredXp(current, active.id, Number(xpAmount)))}>Assign to lead</button>
        </details>
        <details className="move-manager"><summary>Moves and training</summary>
          <p>IV {active.iv ?? 0}/31 · {natures[active.nature ?? 21].name}<br />EV total {Object.values(active.evs ?? {}).reduce((sum, value) => sum + value, 0)}/510</p>
          <p>Equip up to four learned moves between battles.</p>
          {learnedMoves(active).map(id => {
            const selected = equippedMoves(active)
            const checked = selected.includes(id)
            const move = moves[id]
            return <label key={id} title={move.description}><input type="checkbox" checked={checked} disabled={battleOpen || (checked ? selected.length === 1 : selected.length >= 4)} onChange={() => act(current => setCreatureMoves(current, active.id, checked ? selected.filter(item => item !== id) : [...selected, id]))} /><span>{move.originalName} <small>{move.name} · {move.category} · {move.type}<br />{move.category === 'status' ? 'Status' : `Power ${move.power}`} · PP {move.pp} · Hit {move.alwaysHit ? 'always' : `${move.accuracy}%`} · Priority {move.priority}<br />{move.description}</small></span></label>
          })}
        </details>
        {target && <button className="primary" type="button" disabled={battleOpen} onClick={() => act(current => evolve(current, active.id))}>Evolve into {species[target].name}</button>}
        <div className="supply"><span>Capture capsules</span><strong>{save.capsules}</strong></div>
        <button className="quiet-button" type="button" disabled={battleOpen} onClick={() => act(resupply)}>Mission resupply · 20 HP / 10 PP potions</button>
      </aside>
    </div>}

    {!showBattle && <section className="console boss-challenges" aria-label="SPT boss challenges">
      <h2>SPT boss challenges</h2><p>Fight any boss now with a temporary Lv.100 squad of six. Campaign routes unlock through their ten stages.</p>
      <div className="boss-challenge-grid">{Object.entries(bosses).map(([id, entry]) => <article key={id}>
        <Portrait id={entry.speciesId} /><strong>{species[entry.speciesId].name}</strong><span lang="zh-Hans">{species[entry.speciesId].originalName}</span>
        <small>Lv. {entry.level} · {entry.statOverrides.hp} HP<br />{entry.edition ?? 'Classic web game'}</small>
        <button type="button" className="quiet-button" onClick={() => practiceBoss(id)}>Practice {species[entry.speciesId].name}</button>
      </article>)}</div>
    </section>}

    {!showBattle && <section className="console molecular-converter" aria-label="Molecular converter">
      <h2>Molecular converter</h2><p>Incubate a boss essence for 24 hours, then hatch its original Lv.1 form. Three converter slots.</p>
      {!save.essences.length && <p>Defeat SPT bosses to collect their essences.</p>}
      {save.essences.map(egg => <div className="essence-row" key={egg.id}><Portrait id={egg.speciesId} /><span>{species[egg.speciesId].name}<small>{egg.readyAt === undefined ? egg.labClaim ? 'Laboratory collection available' : 'Ready to incubate' : egg.readyAt <= now ? 'Ready to hatch' : `${Math.ceil((egg.readyAt - now) / 60_000)} minutes remaining`}</small></span>
        <button className="quiet-button" type="button" disabled={battleOpen || (egg.readyAt !== undefined && egg.readyAt > now) || (egg.readyAt === undefined && save.essences.filter(item => item.readyAt !== undefined).length >= 3)} onClick={() => act(current => egg.readyAt === undefined ? incubate(current, egg.id) : hatch(current, egg.id))}>{egg.readyAt === undefined ? egg.labClaim ? 'Collect and incubate' : 'Incubate' : 'Hatch'}</button></div>)}
      {(save.items['black-crystal'] ?? 0) > 0 && <button className="quiet-button" type="button" disabled={battleOpen} onClick={() => act(exchangeBlackCrystal)}>Exchange Black Crystal for Black Warrior suit</button>}
      {(save.items['black-warrior-suit'] ?? 0) > 0 && <p>Black Warrior suit collected.</p>}
    </section>}

    {!practice && !showBattle && <section className="console practice" aria-labelledby="practice-title">
      <div><h2 id="practice-title">Try an example</h2><p>Practice runs use a temporary squad and leave your campaign progress intact.</p></div>
      <button type="button" className="example" onClick={() => playExample('capture')}><strong>Catch Pippi ↗</strong><span>Defeat {captureWinsRequired} Pippi, then weaken the next one with your original moves and throw a capsule.</span></button>
      <button type="button" className="example" onClick={() => playExample('boss')}><strong>Challenge the boss ↗</strong><span>Lie Huo Hou versus Mo Gu Guai on Cross Star.</span></button>
      <button type="button" className="example" onClick={() => playExample('ocean')}><strong>Visit Ocean Star ↗</strong><span>Meet Bei Er in the shallows.</span></button>
    </section>}

    {!showBattle && <details className="console field-guide"><summary>Creature field guide <span>{Object.keys(species).length} species</span></summary><div className="field-guide-grid">{Object.entries(species).map(([id, entry]) => <article key={id}><Portrait id={id} /><strong>{entry.name}</strong><span lang="zh-Hant">{entry.originalName}</span><small>{entry.type}{entry.evolution ? ` · Evolves at Lv. ${entry.evolution.level}` : ''}</small><details className="canonical-entry"><summary>Base stats and learnset</summary><p>HP {entry.stats.hp} · ATK {entry.stats.attack} · DEF {entry.stats.defense}<br />SP ATK {entry.stats.specialAttack} · SP DEF {entry.stats.specialDefense} · SPD {entry.stats.speed}</p>{entry.learnset.map(skill => <p key={skill.moveId}>Lv.{skill.level} {moves[skill.moveId].originalName}<br />Power {moves[skill.moveId].power} · PP {moves[skill.moveId].pp}</p>)}{entry.evolution && !entry.evolvesTo && <p>Next form #{entry.evolution.number} is not yet in this catalog.</p>}<a href={entry.sourceUrl} target="_blank" rel="noreferrer">Species source ↗</a></details></article>)}</div></details>}

    <footer className="starship-footer"><span>Original Seer species and move data. Campaign rules: one new clear per JST day; {captureWinsRequired} defeats unlock weakened-target capture.</span><a href="https://seerh5.61.com/resource/config/xml/monsters.json" target="_blank" rel="noreferrer">Original data ↗</a><a href={source.url} target="_blank" rel="noreferrer">Encounter levels ↗</a></footer>
  </main>
}
