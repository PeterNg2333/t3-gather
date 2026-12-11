import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_ICE_SERVERS,
  parseIceServers,
  resolveIceConfig,
  type IceEnvironment,
} from '@/kernel/host/ice.resolver.ts'

const production: IceEnvironment = {
  servers: undefined,
  localRelayKey: undefined,
  dev: false,
  hostname: 'gather.example.com',
}

afterEach(() => vi.restoreAllMocks())

describe('kernel ICE configuration', () => {
  it('uses the free Google and Cloudflare STUN servers by default', () => {
    expect(DEFAULT_ICE_SERVERS).toEqual([
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
    ])
    for (const empty of [undefined, null, '']) {
      expect(parseIceServers(empty)).toBe(DEFAULT_ICE_SERVERS)
    }
    expect(resolveIceConfig(production)).toEqual({ iceServers: [...DEFAULT_ICE_SERVERS] })
  })

  it('accepts a deployment list with a TURN server from VITE_ICE_SERVERS', () => {
    const servers = JSON.stringify([
      { urls: 'stun:stun.example.com:3478' },
      {
        urls: ['turn:turn.example.com:3478', 'turns:turn.example.com:5349'],
        username: 'u',
        credential: 'c',
      },
    ])
    expect(resolveIceConfig({ ...production, servers })).toEqual({
      iceServers: [
        { urls: 'stun:stun.example.com:3478' },
        {
          urls: ['turn:turn.example.com:3478', 'turns:turn.example.com:5349'],
          username: 'u',
          credential: 'c',
        },
      ],
    })
  })

  it('falls back to the default list and warns when the value is invalid', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const invalid = [
      'not json',
      '[]',
      '{"urls":"stun:a"}',
      '[{"urls":"https://example.com"}]',
      '[{"urls":[]}]',
      '[{"urls":"stun:a b"}]',
      JSON.stringify(Array.from({ length: 9 }, () => ({ urls: 'stun:a' }))),
      42,
    ]
    for (const value of invalid) expect(parseIceServers(value)).toBe(DEFAULT_ICE_SERVERS)
    expect(warn).toHaveBeenCalledTimes(invalid.length)
  })

  it('uses the local TURN relay only for local development with a key', () => {
    const local = { ...production, dev: true, hostname: '127.0.0.1', localRelayKey: 'secret' }
    expect(resolveIceConfig(local)).toEqual({
      iceTransportPolicy: 'relay',
      iceServers: [{ urls: 'turn:127.0.0.1:3478', username: 'water-arena', credential: 'secret' }],
    })
    expect(resolveIceConfig({ ...local, hostname: 'localhost' }).iceTransportPolicy).toBe('relay')
    expect(resolveIceConfig({ ...local, dev: false }).iceTransportPolicy).toBeUndefined()
    expect(resolveIceConfig({ ...local, hostname: 'gather.example.com' }).iceTransportPolicy).toBe(
      undefined,
    )
    expect(resolveIceConfig({ ...local, localRelayKey: '' }).iceTransportPolicy).toBeUndefined()
  })
})
