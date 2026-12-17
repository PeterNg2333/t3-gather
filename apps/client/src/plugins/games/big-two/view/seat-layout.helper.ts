import { MAX_SEATS } from '@/plugins/games/big-two/model/constants.ts'

const SEAT_POSITIONS = ['bottom', 'right', 'top', 'left'] as const

type SeatPosition = (typeof SEAT_POSITIONS)[number]

const seatPosition = (seatIndex: number, mySeat: number): SeatPosition => {
  const anchor = mySeat >= 0 ? mySeat : 0
  return SEAT_POSITIONS[(((seatIndex - anchor) % MAX_SEATS) + MAX_SEATS) % MAX_SEATS]
}

export { SEAT_POSITIONS, seatPosition }
export type { SeatPosition }
