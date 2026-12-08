import clsx from 'clsx'
import type { Teammate } from '@/kernel/sdk.ts'
import { avatarColor, avatarInitial } from '@/ui/avatar.helper.ts'
import { useReadable, useShell } from '@/ui/shell.hooks.ts'

const SelfChip = () => {
  const { kernel, auth } = useShell()
  const self = useReadable(kernel.team).find((teammate) => teammate.isSelf)
  const { user } = useReadable(auth)
  const profile: Pick<Teammate, 'uid' | 'displayName' | 'statusText' | 'avatar' | 'online'> =
    self ?? {
      uid: user?.uid ?? '',
      displayName: user?.displayName ?? 'You',
      avatar: { presetId: 'default' },
      online: false,
    }

  return (
    <section
      aria-label="Your profile"
      className="flex shrink-0 items-center gap-2 py-1 pr-1 pl-1 sm:pr-2"
    >
      <span
        aria-hidden
        className="relative grid size-10 place-items-center rounded-full text-lg font-bold text-white shadow-inner sm:size-11"
        style={{ backgroundColor: avatarColor(profile) }}
      >
        {avatarInitial(profile.displayName)}
        <span
          className={clsx(
            'absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-[#1c2035]',
            profile.online ? 'bg-emerald-400' : 'bg-slate-500',
          )}
        />
      </span>
      <span className="min-w-0">
        <span className="sr-only sm:not-sr-only sm:block sm:max-w-36 sm:truncate sm:text-base sm:font-semibold sm:text-white">
          {profile.displayName}
        </span>
        <span className="sr-only">{profile.online ? 'Online' : 'Connecting…'}</span>
        {profile.statusText && (
          <span
            aria-label="Your personal status"
            title={profile.statusText}
            className="block max-w-44 truncate text-xs opacity-70"
          >
            {profile.statusText}
          </span>
        )}
      </span>
    </section>
  )
}

export { SelfChip }
