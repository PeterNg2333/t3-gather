import { createConversations } from './conversations.mjs'

let input = ''
for await (const chunk of process.stdin) {
  input += chunk
  if (input.length > 20000) throw new Error('Request is too large.')
}
const ask = createConversations()
try { console.log(JSON.stringify(await ask(JSON.parse(input)))) }
finally { ask.close() }
