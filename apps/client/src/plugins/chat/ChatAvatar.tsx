import clsx from 'clsx'

interface ChatAvatarProps {
  name: string
  tint?: string
  online?: boolean
  size?: 'sm' | 'md'
}

const AVATAR_COLORS = ['#7c6cf2', '#2fb4a5', '#e9805b', '#d65c8f', '#4f8ef7', '#c2a233']

const ChatAvatar = ({ name, tint, online, size = 'md' }: ChatAvatarProps) => {
  const letters = [...name.trim()]
  const background =
    tint ??
    AVATAR_COLORS[
      letters.reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % AVATAR_COLORS.length
    ]
  return (
    <span className="relative inline-flex shrink-0">
      <span
        className={clsx(
          'inline-flex items-center justify-center rounded-full font-semibold text-white',
          size === 'sm' ? 'h-7 w-7 text-xs' : 'h-9 w-9 text-sm',
        )}
        style={{ background }}
        aria-hidden="true"
      >
        {(letters[0] ?? '?').toUpperCase()}
      </span>
      {online !== undefined && (
        <span
          className={clsx(
            'absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-[#1c2038]',
            online ? 'bg-[#3ddc97]' : 'bg-[#5b6185]',
          )}
        />
      )}
    </span>
  )
}

export { ChatAvatar }
