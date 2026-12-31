import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  runAcpServer,
  runClientAsk,
  runClientConnect,
  runClientLogin,
  runClientPeers,
  runClientStatus,
  runMcpServer,
} from './client.ts'
import { GATHER_AGENT_VERSION } from './constants.ts'
import {
  runHostCheck,
  runHostGrant,
  runHostInit,
  runHostLog,
  runHostLogin,
  runHostSetup,
  runHostStart,
  runHostStatus,
} from './host-setup.ts'
import { applyUpdate, checkForUpdate } from './updater.ts'

const readFlag = (args: readonly string[], name: string): string | undefined => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

const USAGE = [
  `Gather Agent v${GATHER_AGENT_VERSION} — standalone encrypted T3 Code agent bridge`,
  '',
  'Caller commands (connect your T3 Code to a teammate agent):',
  '  connect [--peer <name>] --url <relay-url> --token <token> [--no-register-acp]',
  '  login [--peer <name>] --url <relay-url> --token <token>',
  '  ask [--peer <name>] [--new] [--json] <question>',
  '  peers',
  '  acp [--peer <name>]',
  '  mcp [--peer <name>]',
  '  status',
  '',
  'Host commands (share one isolated folder from your T3 Code):',
  '  host setup <folder> [--mode read-only|supervised] [--allow <uid>:<name>] [--start]',
  '  host init <folder> [--mode read-only|supervised] [--model <slug>]',
  '  host check',
  '  host login',
  '  host grant add --uid <uid> [--label <name>] [--mode read-only|supervised]',
  '  host grant list',
  '  host grant revoke <grant-id-or-uid>',
  '  host log [--limit <n>] [--caller <uid-or-label>]',
  '  host status',
  '  host start',
  '',
  'Maintenance:',
  '  check-update',
  '  update [--force]',
  '  version',
].join('\n')

const runHostCommand = async (args: readonly string[]): Promise<void> => {
  const sub = args[0] ?? 'status'
  const rest = args.slice(1)
  if (sub === 'setup') {
    await runHostSetup(rest)
    return
  }
  if (sub === 'init') {
    await runHostInit(rest)
    return
  }
  if (sub === 'check') {
    await runHostCheck()
    return
  }
  if (sub === 'login') {
    await runHostLogin(rest)
    return
  }
  if (sub === 'grant') {
    await runHostGrant(rest)
    return
  }
  if (sub === 'log') {
    await runHostLog(rest)
    return
  }
  if (sub === 'status') {
    await runHostStatus()
    return
  }
  if (sub === 'start') {
    await runHostStart()
    return
  }
  throw new Error(`Unknown host command: ${sub}\n\n${USAGE}`)
}

const main = async (argv: readonly string[] = process.argv.slice(2)): Promise<void> => {
  const command = argv[0] ?? 'help'
  const rest = argv.slice(1)
  if (command === 'help' || command === '--help' || command === '-h') {
    console.log(USAGE)
    return
  }
  if (command === 'version' || command === '--version') {
    console.log(GATHER_AGENT_VERSION)
    return
  }
  if (command === 'connect') {
    await runClientConnect(rest)
    return
  }
  if (command === 'login') {
    await runClientLogin(rest)
    return
  }
  if (command === 'ask') {
    await runClientAsk(rest)
    return
  }
  if (command === 'peers') {
    await runClientPeers()
    return
  }
  if (command === 'mcp') {
    runMcpServer(readFlag(rest, '--peer'))
    return
  }
  if (command === 'acp') {
    runAcpServer(readFlag(rest, '--peer'))
    return
  }
  if (command === 'status') {
    await runClientStatus()
    return
  }
  if (command === 'check-update') {
    console.log(JSON.stringify(await checkForUpdate(), null, 2))
    return
  }
  if (command === 'update') {
    console.log(JSON.stringify(await applyUpdate({ force: rest.includes('--force') }), null, 2))
    return
  }
  if (command === 'host') {
    await runHostCommand(rest)
    return
  }
  throw new Error(`Unknown command: ${command}\n\n${USAGE}`)
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  await main()
}

export { main }
