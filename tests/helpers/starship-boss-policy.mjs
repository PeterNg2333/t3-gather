import { makeBossPractice, useMove, useBattleItem, switchBattleCreature, bosses, usableMoves, statsFor } from '../../web/src/games/starship/game.ts'
import { damageFor } from '../../web/src/games/starship/combat.ts'
export function playBoss(id, seed = 12345) {
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  let save = makeBossPractice(id, '2026-12-04')
  let steps = 0
  while (!save.battle.result && steps++ < 1000) {
    const battle = save.battle, p = battle.player, o = battle.opponent, max = statsFor(p).hp
    if (battle.awaitingSwitch) {
      const candidate = Object.entries(battle.team).filter(([key, f]) => Number(key) !== battle.activeId && f.hp > 0).sort((a, b) => b[1].hp - a[1].hp)[0]
      save = switchBattleCreature(save, Number(candidate[0]), '2026-12-04', random); continue
    }
    if (p.hp < max * 0.5 && save.supplies.hpPotions) { save = useBattleItem(save, 'hpPotions', '2026-12-04', random); continue }
    const options = usableMoves(p).filter(m => m.remaining > 0)
    let choice
    const has = id => options.find(m => m.id === id)
    const boosted = Object.values(o.stages ?? {}).some(value => value > 0)
    if (id === 'yunas' && o.hp === 1 && p.speciesId !== 'rios' && !boosted) { save = switchBattleCreature(save, save.roster.find(item => item.speciesId === 'rios').id, '2026-12-04', random); continue }
    if (['cassius-2011','yunas'].includes(id) && p.speciesId === 'tiyas' && !has('10163')) { save = useBattleItem(save, 'ppPotions', '2026-12-04', random); continue }
    if (o.hp === 1 && id === 'yunas') choice = has('10100')
    if (!choice && boosted) choice = options.find(m => m.effects.some(e => e.kind === 'clearBoosts'))
    if (!choice && ['cassius-2011','yunas'].includes(id) && (o.stages?.specialDefense ?? 0) > -6) choice = has('20084')
    if (!choice && ['rey', 'nadolei', 'yunas'].includes(id) && !o.conditions?.some(c => c.kind === 'poison')) choice = has('20020')
    if (!choice && id === 'yunas' && !o.conditions?.some(c => c.kind === 'burn') && o.hp > 1) choice = has('20048')
    if (!choice && id === 'yunas' && (p.stages?.specialAttack ?? 0) < 6 && o.hp > 1) choice = has('20052')
    if (!choice && p.hp < max * 0.7) choice = options.find(m => m.effects.some(e => e.kind === 'heal'))
    if (!choice) choice = options.filter(m => m.category !== 'status' && !m.effects.some(e => e.kind === 'ohko' || e.kind === 'stages' && e.target === 'self' && e.stages < 0)).sort((a,b) => damageFor(p,o,b,240,false,true,battle.turn) - damageFor(p,o,a,240,false,true,battle.turn))[0]
    if (!choice && save.supplies.ppPotions) { save = useBattleItem(save, 'ppPotions', '2026-12-04', random); continue }
    save = useMove(save, (choice ?? options[0]).id, '2026-12-04', random)
  }
  return { save, steps }
}
