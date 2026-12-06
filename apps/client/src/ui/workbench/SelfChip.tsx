import clsx from 'clsx'
import type { Teammate } from '@/kernel/sdk.ts'
import { avatarColor, avatarInitial } from '@/ui/avatar.helper.ts'
import { useReadable, useShell } from '@/ui/shell.hooks.ts'

const SelfChip = () => {
  const { kernel, auth } = useShell()
  const self = useReadable(kernel.team).find((teammate) => teammate.isSelf)
  const { user } = useReadable(auth)
  const profile: Pick<Teammate, 'uid' | 'displayName' | 'avatar' | 'online'> = self ?? {
    uid: user?.uid ?? '',
    displayName: user?.displayName ?? 'You',
    avatar: { presetId: 'default' },
    online: false,
  }

  return (
    <section aria-label="Your profile" className="flex items-center gap-2.5 py-1 pr-2 pl-1.5">
      <span
        aria-hidden
        className="relative grid size-9 place-items-center rounded-full text-sm font-bold text-white shadow-inner"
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
      <span className="flex flex-col leading-tight">
        <span className="max-w-36 truncate text-sm font-semibold text-white">
          {profile.displayName}
        </span>
        <span className="text-[11px] text-white/55">
          {profile.online ? 'Online' : 'Connecting…'}
        </span>
      </span>
    </section>
  )
}

export { SelfChip }
