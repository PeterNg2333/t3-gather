import { LINK_ADDRESS } from './constants.mjs'
import { readMcpEndpoint } from './endpoint.helper.mjs'
import { createLinkServer } from './http.host.mjs'
import { createT3Connection } from './t3.connection.mjs'
import { createQuestionService, questionConfig } from './qa.service.mjs'

const endpoint = readMcpEndpoint(process.env.GATHER_T3_MCP_URL)
const baseUrl = `http://${LINK_ADDRESS.hostname}:${LINK_ADDRESS.port}`
const connection = createT3Connection(endpoint, new URL('/oauth/callback', baseUrl))
const server = createLinkServer({ connection, questions: createQuestionService(questionConfig()) })
server.listen(LINK_ADDRESS.port, LINK_ADDRESS.hostname, () => {
  console.log(
    `T3 Gather activity helper listening at ${baseUrl}. Connect from Gather to approve access.`,
  )
})
server.on('error', (error) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? 'The T3 Gather activity helper port is already in use.'
      : 'The T3 Gather activity helper could not start.',
  )
  process.exitCode = 1
})
const close = () => {
  server.close()
  void connection.dispose()
}
process.on('SIGINT', close)
process.on('SIGTERM', close)
