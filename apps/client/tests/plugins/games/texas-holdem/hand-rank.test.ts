import { describe, expect, it } from 'vitest'
import {
  bestScore,
  compareScores,
  describeScore,
} from '@/plugins/games/texas-holdem/model/hand-rank.helper.ts'

const card = (label: string) => {
  const ranks = '23456789TJQKA'
  const suits = 'cdhs'
  return ranks.indexOf(label[0]) * 4 + suits.indexOf(label[1])
}
const hand = (labels: string) => labels.split(' ').map(card)
const score = (labels: string) => bestScore(hand(labels))

describe('texas holdem hand ranking', () => {
  it('names every category', () => {
    expect(describeScore(score('As Ks Qs Js Ts 2c 3d'))).toBe('Straight flush, Ace high')
    expect(describeScore(score('9c 9d 9h 9s 2c 3d 4h'))).toBe('Four of a kind, Nines')
    expect(describeScore(score('6c 6d 6h Ks Kd 2c 3d'))).toBe('Full house, Sixes full of Kings')
    expect(describeScore(score('2h 7h 9h Jh Kh 3c 4d'))).toBe('Flush, King high')
    expect(describeScore(score('5c 6d 7h 8s 9c Kd 2h'))).toBe('Straight, Nine high')
    expect(describeScore(score('Qc Qd Qh 2s 7c 9d 4h'))).toBe('Three of a kind, Queens')
    expect(describeScore(score('Jc Jd 4h 4s Ac 9d 2h'))).toBe('Two pair, Jacks')
    expect(describeScore(score('Tc Td 4h 6s Ac 9d 2h'))).toBe('One pair, Tens')
    expect(describeScore(score('Ac Jd 4h 6s 8c 9d 2h'))).toBe('High card, Ace')
  })

  it('treats A-2-3-4-5 as a five-high straight that loses to 6-high', () => {
    const wheel = score('Ac 2d 3h 4s 5c Kd Kh')
    expect(describeScore(wheel)).toBe('Straight, Five high')
    expect(compareScores(score('2c 3d 4h 5s 6c Kd Kh'), wheel)).toBeGreaterThan(0)
  })

  it('uses kickers and detects exact ties', () => {
    const board = '2c 7d 9h Js Qc'
    expect(compareScores(score(`As Kd ${board}`), score(`Ah 8d ${board}`))).toBeGreaterThan(0)
    expect(compareScores(score(`3s 4d ${board}`), score(`3h 4c ${board}`))).toBe(0)
  })

  it('picks the best five of seven cards', () => {
    expect(score('2c 2d 2h 2s Ac Ad Ah')[0]).toBe(7)
    expect(() => bestScore(hand('2c 3c 4c 5c'))).toThrow()
  })
})
