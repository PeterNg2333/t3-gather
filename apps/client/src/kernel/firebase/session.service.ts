import { createStore, type StoreApi } from 'zustand/vanilla'
import type { AuthAdapter } from '@/kernel/firebase/auth.adapter.ts'
import {
  FIREBASE_EMULATOR,
  FIRESTORE_ERRORS,
  SESSION_DEFAULTS,
} from '@/kernel/firebase/constants.ts'
import type { DataServices } from '@/kernel/firebase/data.layer.ts'
import type { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import type { TabActivity } from '@/kernel/firebase/types.ts'
import type { AuthSnapshot, AuthUser } from '@/kernel/ports/auth.port.ts'
import type { ContentStore } from '@/kernel/ports/content.port.ts'
import { SERVER_TIME, type DataPort } from '@/kernel/ports/data.port.ts'
import type { SessionPort } from '@/kernel/ports/session.port.ts'
import { DATA_VALUES } from '@/shared/constants.ts'
import type { MemberDoc } from '@/shared/data/member.dto.ts'
import type { Dispose, Readable, User } from '@/shared/types.ts'
import { adoptCreatorHeight } from '@/kernel/host/appearance-height.service.ts'
import { migrateLegacyAppearance } from '@/kernel/host/appearance-migration.service.ts'

const isIncompleteInitialProfile = (member: MemberDoc): boolean =>
  member.createdAt === member.updatedAt &&
  member.avatar.presetId === SESSION_DEFAULTS.avatar.presetId &&
  !member.appearanceRef &&
  !member.statusText

interface SessionOptions {
  client: FirebaseClient
  auth: AuthAdapter
  tab: TabActivity
  content: ContentStore
}

class SessionService implements Readable<SessionPort | null> {
  private readonly options: SessionOptions
  private readonly store: StoreApi<SessionPort | null>
  private readonly cleanups: Dispose[]
  private openUid: string | null = null
  private openSequence = 0
  private active: DataServices | null = null
  private stopMember: Dispose = () => {}

  constructor(options: SessionOptions) {
    this.options = options
    this.store = createStore<SessionPort | null>()(() => null)
    this.cleanups = [
      options.auth.subscribe((snapshot) => this.follow(snapshot)),
      options.auth.beforeSignOut(() => {
        this.openUid = null
        return this.close(true)
      }),
    ]
    this.follow(options.auth.get())
  }

  readonly get = (): SessionPort | null => this.store.getState()

  readonly subscribe = (listener: (services: SessionPort | null) => void): Dispose =>
    this.store.subscribe((services) => listener(services))

  async dispose(): Promise<void> {
    this.cleanups.splice(0).forEach((cleanup) => cleanup())
    this.openUid = null
    await this.close(false)
  }

  private follow(snapshot: AuthSnapshot): void {
    const user = snapshot.status === 'signed-in' ? snapshot.user : null
    const uid = user?.uid ?? null
    if (uid === this.openUid) {
      return
    }
    const purge = this.openUid !== null
    this.openUid = uid
    void this.close(purge).then(() => (user ? this.open(user) : undefined))
  }

  private async open(user: AuthUser): Promise<void> {
    const { client, auth, tab, content } = this.options
    const sequence = ++this.openSequence
    const fallbackName = (user.displayName || user.email?.split('@')[0] || SESSION_DEFAULTS.name)
      .trim()
      .slice(0, DATA_VALUES.displayNameMaxLength)
    let me: User = { uid: user.uid, displayName: fallbackName, avatar: SESSION_DEFAULTS.avatar }
    try {
      const [handles, layer, liveLayer] = await Promise.all([
        client.connectData(),
        import('@/kernel/firebase/data.layer.ts'),
        import('@/kernel/firebase/live.adapter.ts'),
      ])
      const services = layer.createDataServices(handles, {
        uid: user.uid,
        tab,
        content,
        player: () => me,
      })
      const ensured = await this.ensureMember(services.data, me).catch((error: unknown) => {
        services.feeds.dispose()
        throw error
      })
      me = ensured.me
      let needsSetup = ensured.needsSetup
      const live = new liveLayer.LiveAdapter(handles.database, user.uid, services.feeds)
      if (sequence !== this.openSequence) {
        services.feeds.dispose()
        return
      }
      this.active = services
      services.presence.start()
      auth.setAccess('granted')
      const completeSetup = () => {
        if (!needsSetup || this.active !== services) return
        needsSetup = false
        show()
      }
      const show = (): SessionPort => {
        const session: SessionPort = {
          me,
          needsSetup,
          completeSetup,
          readBridgeAuth: () => this.readBridgeAuth(me.displayName),
          data: services.data,
          presence: services.presence,
          personalAppearance: services.personalAppearance,
          relay: services.relay,
          content,
          live,
        }
        this.store.setState(session, true)
        void adoptCreatorHeight(session).catch((error: unknown) =>
          console.warn('Creator character size was not saved', error),
        )
        return session
      }
      void migrateLegacyAppearance(show()).catch((error: unknown) =>
        console.warn('Original appearance migration deferred', error),
      )
      this.stopMember = this.watchMember(services, me.uid, (member) => {
        const nextNeedsSetup = needsSetup && isIncompleteInitialProfile(member)
        const unchanged =
          nextNeedsSetup === needsSetup &&
          member.displayName === me.displayName &&
          (member.statusText ?? '') === (me.statusText ?? '') &&
          JSON.stringify(member.avatar) === JSON.stringify(me.avatar) &&
          JSON.stringify(member.appearanceRef) === JSON.stringify(me.appearanceRef) &&
          member.appearanceHeightTiles === me.appearanceHeightTiles
        if (unchanged) return
        needsSetup = nextNeedsSetup
        me = {
          uid: me.uid,
          displayName: member.displayName,
          statusText: member.statusText ?? '',
          avatar: member.avatar,
          appearanceRef: member.appearanceRef,
          appearanceHeightTiles: member.appearanceHeightTiles,
        }
        show()
      })
    } catch (error) {
      if (sequence !== this.openSequence) {
        return
      }
      const code = (error as { code?: unknown } | null)?.code
      const message = error instanceof Error ? error.message : String(error)
      auth.setAccess(code === FIRESTORE_ERRORS.permissionDenied ? 'denied' : 'pending', message)
    }
  }

  private readBridgeAuth(displayName: string) {
    const { client } = this.options
    const current = client.auth.currentUser
    if (!current?.refreshToken) return null
    const isEmulator = client.config.kind === 'emulator'
    const databaseUrl = isEmulator
      ? `http://${FIREBASE_EMULATOR.host}:${FIREBASE_EMULATOR.ports.database}?ns=${client.config.options.projectId}-default-rtdb`
      : client.config.options.databaseURL
    const authEmulatorOrigin = isEmulator
      ? `http://${FIREBASE_EMULATOR.host}:${FIREBASE_EMULATOR.ports.auth}`
      : undefined
    return {
      uid: current.uid,
      email: current.email ?? '',
      displayName,
      refreshToken: current.refreshToken,
      apiKey: client.config.options.apiKey,
      databaseUrl,
      ...(authEmulatorOrigin ? { authEmulatorOrigin } : {}),
    }
  }

  private watchMember(
    services: DataServices,
    uid: string,
    onChange: (member: MemberDoc) => void,
  ): Dispose {
    return services.data.watchDoc(
      { collection: 'members', id: uid },
      (member) => {
        if (!member || this.active !== services) return
        onChange(member)
      },
      (error) => {
        if (this.active !== services) return
        if ((error as { code?: string }).code === FIRESTORE_ERRORS.permissionDenied) {
          this.options.auth.setAccess('denied', error.message)
          void this.close(true)
        } else {
          console.warn('Profile subscription failed', error)
        }
      },
    )
  }

  private ensureMember(data: DataPort, me: User): Promise<{ me: User; needsSetup: boolean }> {
    const ref = { collection: 'members', id: me.uid } as const
    return data.transact(async (transaction) => {
      const existing = await transaction.get(ref)
      if (existing) {
        const needsSetup = isIncompleteInitialProfile(existing)
        if (!needsSetup) {
          transaction.merge(ref, { updatedAt: SERVER_TIME })
        }
        return {
          needsSetup,
          me: {
            uid: me.uid,
            displayName: existing.displayName,
            statusText: existing.statusText ?? '',
            avatar: existing.avatar,
            appearanceRef: existing.appearanceRef,
            appearanceHeightTiles: existing.appearanceHeightTiles,
          },
        }
      }
      transaction.set(ref, {
        displayName: me.displayName,
        avatar: me.avatar,
        createdAt: SERVER_TIME,
        updatedAt: SERVER_TIME,
      })
      return { me, needsSetup: true }
    })
  }

  private async close(purge: boolean): Promise<void> {
    this.openSequence += 1
    this.stopMember()
    this.stopMember = () => {}
    const active = this.active
    this.active = null
    this.store.setState(null, true)
    active?.feeds.dispose()
    try {
      if (purge) await active?.personalAppearance.clear()
    } catch (error) {
      console.warn('Personal appearance cache cleanup failed', error)
    }
    await active?.presence.stop()
    if (purge)
      await this.options.client
        .resetData()
        .catch((error: unknown) => console.warn('Firestore cache cleanup failed', error))
  }
}

export { SessionService, isIncompleteInitialProfile }
