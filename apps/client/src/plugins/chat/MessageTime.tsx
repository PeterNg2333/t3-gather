import { formatShortTime } from '@/shared/helpers/index.ts'

interface MessageTimeProps {
  at: number
  className?: string
}

const MessageTime = ({ at, className }: MessageTimeProps) => (
  <time dateTime={new Date(at).toISOString()} className={className}>
    {formatShortTime(at)}
  </time>
)

export { MessageTime }
