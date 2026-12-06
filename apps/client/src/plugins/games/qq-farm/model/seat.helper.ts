const seatBit = (seat: number): number => 2 ** seat

const hasSeat = (seats: number, seat: number): boolean =>
  Math.floor(seats / seatBit(seat)) % 2 === 1

const withSeat = (seats: number, seat: number): number =>
  hasSeat(seats, seat) ? seats : seats + seatBit(seat)

export { hasSeat, withSeat }
