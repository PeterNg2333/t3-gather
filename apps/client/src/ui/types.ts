import type { AnyGamePlugin, AuthPort, KernelInstance } from '@/kernel/sdk.ts'

type BackendMode = 'emulator' | 'project'

type SceneGame = Extract<AnyGamePlugin, { layout: 'scene' }>

interface ShellServices {
  kernel: KernelInstance
  auth: AuthPort
  mode: BackendMode
  resetCache?: () => Promise<void>
}

export type { BackendMode, SceneGame, ShellServices }
