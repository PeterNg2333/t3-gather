import { Clock3 } from 'lucide-react'

const ArenaClock = ({ seconds }: { seconds: number }) => (
  <span
    className="water-arena-clock"
    role="timer"
    data-urgent={seconds <= 10}
    aria-label={`${seconds} seconds remaining`}
  >
    <Clock3 size={16} aria-hidden="true" />
    {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
  </span>
)

export { ArenaClock }
