import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { isRecord } from '../json.helper.ts'
import { readClaudeInstallation, spawnIsolatedClaude } from './claude-isolation.helper.ts'
import {
  buildClaudeArgs,
  createLineSplitter,
  encodeFrame,
  filterDownstreamFrame,
  filterUpstreamFrame,
  type Frame,
  type FrameDecision,
} from './claude-policy.helper.ts'
import { digest } from './isolation.helper.ts'
import type { ClaudeInstallation } from './types.ts'

const writeFrame = (stream: NodeJS.WritableStream, frame: Frame | undefined): void => {
  if (frame) stream.write(encodeFrame(frame))
}

const parseFrame = (line: string): Frame => {
  const frame: unknown = JSON.parse(line)
  if (!isRecord(frame)) throw new Error('Invalid frame.')
  return frame
}

const verifyIntegrity = async (install: ClaudeInstallation): Promise<void> => {
  for (const [filePath, expected] of Object.entries(install.integrity)) {
    if (digest(await readFile(filePath)) !== expected) {
      throw new Error('Isolation integrity check failed. Run setup again.')
    }
  }
}

const runSession = async (install: ClaudeInstallation, args: readonly string[]): Promise<void> => {
  const child = await spawnIsolatedClaude(install, buildClaudeArgs(args))
  const stop = (error: unknown): void => {
    process.stderr.write(`${error instanceof Error ? error.message : 'Guard failed.'}\n`)
    child.kill('SIGKILL')
    process.exitCode = 1
  }
  const relay = (
    source: NodeJS.ReadableStream,
    decide: (frame: Frame) => FrameDecision,
    onward: NodeJS.WritableStream,
    back: NodeJS.WritableStream,
  ): NodeJS.ReadableStream => {
    const handleLine = (line: string): void => {
      if (process.exitCode) return
      try {
        const decision = decide(parseFrame(line))
        writeFrame(onward, decision.forward)
        writeFrame(back, decision.reply)
      } catch (error) {
        stop(error)
      }
    }
    return source.setEncoding('utf8').on('data', createLineSplitter(handleLine))
  }
  child.stdin.on('error', () => undefined)
  child.stderr.pipe(process.stderr)
  relay(process.stdin, filterUpstreamFrame, child.stdin, process.stdout).on('end', () =>
    child.stdin.end(),
  )
  relay(child.stdout, filterDownstreamFrame, process.stdout, child.stdin)
  child.on('error', stop)
  child.on('close', (code) => {
    process.exitCode ||= code ?? 1
    process.stdin.destroy()
  })
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.on(signal, () => child.kill(signal))
  }
  process.on('exit', () => child.kill('SIGKILL'))
}

const main = async (): Promise<void> => {
  const [flag, manifest, ...args] = process.argv.slice(2)
  if (flag !== '--installation' || !manifest) throw new Error('Missing isolation installation.')
  const install = await readClaudeInstallation(dirname(manifest))
  await verifyIntegrity(install)
  if (args[0] === '--version' || args[0] === '-v') {
    const child = spawn(install.claude, ['--version'], { stdio: 'inherit' })
    child.on('exit', (code) => process.exit(code ?? 1))
    return
  }
  if (!args.some((arg) => arg.startsWith('--input-format'))) {
    throw new Error('Only streamed T3 sessions are supported by the isolated Claude launcher.')
  }
  await runSession(install, args)
}

await main()
