import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { LINK_ADDRESS } from './constants.ts'
import { readMcpEndpoint } from './endpoint.helper.ts'
import { GenerationService, generationConfig } from './generation.service.ts'
import { createLinkServer } from './http.host.ts'
import { loadPieceGuide } from './piece-guide.helper.ts'
import { createQuestionService, questionConfig } from './qa.service.ts'
import { SharedAgentService, sharedAgentConfig } from './shared-agent/shared-agent.service.ts'
import { createT3Connection } from './t3.connection.ts'

const endpoint = readMcpEndpoint(process.env.GATHER_T3_MCP_URL)
const baseUrl = `http://${LINK_ADDRESS.hostname}:${LINK_ADDRESS.port}`
const connection = createT3Connection(endpoint, new URL('/oauth/callback', baseUrl))
const generation = new GenerationService(generationConfig(), {
  template: readFileSync(new URL('./prompts/fx-generator.v1.md', import.meta.url), 'utf8'),
  pieceGuide: loadPieceGuide(),
  schemas: {
    effect: fileURLToPath(new URL('./schemas/effect-spec.v1.json', import.meta.url)),
    skill: fileURLToPath(new URL('./schemas/skill-spec.v1.json', import.meta.url)),
  },
})
const sharedAgent = new SharedAgentService(sharedAgentConfig())
const server = createLinkServer({
  connection,
  questions: createQuestionService(questionConfig()),
  generation,
  sharedAgent,
})
server.listen(LINK_ADDRESS.port, LINK_ADDRESS.hostname, () => {
  console.log(
    `T3 Gather activity helper listening at ${baseUrl}. Connect from Gather to approve access.`,
  )
})
server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? 'The T3 Gather activity helper port is already in use.'
      : 'The T3 Gather activity helper could not start.',
  )
  process.exitCode = 1
})
const close = () => {
  server.close()
  sharedAgent.close()
  void connection.dispose()
}
process.on('SIGINT', close)
process.on('SIGTERM', close)
