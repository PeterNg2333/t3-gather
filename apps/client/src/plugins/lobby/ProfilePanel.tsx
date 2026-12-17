import { useMemo, useState, useSyncExternalStore } from 'react'
import { Images, Palette, WandSparkles } from 'lucide-react'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { LobbyService } from './lobby.service.ts'
import { ProfileForm } from './ProfileForm.tsx'
import { AppearanceGallery } from './AppearanceGallery.tsx'
import { AppearanceSize } from './AppearanceSize.tsx'
import { CharacterStudioDialog } from './CharacterStudioDialog.tsx'
import { CreatorWizard } from '@/plugins/lobby/animation-editor/CreatorWizard.tsx'

const ProfilePanel = ({ ctx, lobby }: { ctx: KernelContext; lobby: LobbyService }) => {
  const session = useSyncExternalStore(ctx.session.subscribe, ctx.session.get)
  const skinId = useSyncExternalStore(ctx.host.subscribe, () => ctx.host.getState().skinId)
  const skins = useSyncExternalStore(ctx.host.subscribe, () => ctx.host.getState().skins)
  const themes = useMemo(() => [skins[skinId]?.lobby, skins.default?.lobby], [skinId, skins])
  const [editing, setEditing] = useState(false)
  const [dialog, setDialog] = useState<'creator' | 'gallery' | 'studio' | null>(null)

  if (!session) return null

  return (
    <section
      aria-label="Profile"
      className="flex h-full flex-col gap-3 overflow-y-auto bg-(--surface) p-4 text-(--text)"
    >
      <h2 className="text-sm font-semibold">{session.me.displayName}</h2>
      {session.me.statusText && <p className="text-sm opacity-70">{session.me.statusText}</p>}
      {editing ? (
        <ProfileForm
          key={`profile:${session.me.uid}`}
          user={session.me}
          session={session}
          themes={themes}
          onSaved={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/15"
        >
          Edit profile
        </button>
      )}
      <section aria-label="Appearance" className="space-y-3 rounded-xl bg-white/5 p-3">
        <h3 className="text-sm font-semibold">Appearance</h3>
        <p className="text-sm opacity-70">
          Create an animated appearance or choose one from your gallery.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-label="Open character studio"
            onClick={() => setDialog('studio')}
            className="flex items-center gap-2 rounded-lg bg-amber-300/20 px-3 py-2 text-sm text-amber-100 hover:bg-amber-300/30"
          >
            <Palette size={18} aria-hidden />
            Customize
          </button>
          <button
            type="button"
            aria-label="Open Creator wizard"
            onClick={() => setDialog('creator')}
            className="flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/15"
          >
            <WandSparkles size={18} aria-hidden />
            Creator
          </button>
          <button
            type="button"
            aria-label="Open appearance gallery"
            onClick={() => setDialog('gallery')}
            className="flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/15"
          >
            <Images size={18} aria-hidden />
            Gallery
          </button>
        </div>
        <AppearanceSize key={`size:${session.me.uid}`} session={session} />
      </section>
      {dialog === 'studio' && (
        <CharacterStudioDialog
          key={`studio:${session.me.uid}`}
          session={session}
          themes={themes}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'creator' && (
        <CreatorWizard
          key={`creator:${session.me.uid}`}
          uid={session.me.uid}
          ctx={ctx}
          lobby={lobby}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'gallery' && (
        <AppearanceGallery
          key={`gallery:${session.me.uid}`}
          ctx={ctx}
          session={session}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  )
}

export { ProfilePanel }
