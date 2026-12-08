import { describe, expect, test } from 'vitest'
import workflowRaw from '@repo/.github/workflows/deploy.yml?raw'

const workflow = workflowRaw.replace(/\r\n/g, '\n')
const requiredJobs = ['plan', 'checks', 'emulator', 'e2e', 'verify'] as const
type RequiredJob = (typeof requiredJobs)[number]
type Results = Record<RequiredJob, string>
type Job = 'deploy' | 'deploy_dev'

const deployment = (job: Job) => {
  const block = workflow.split(`\n  ${job}:\n`)[1]?.split(/\n {2}[a-z_]+:\n/)[0]
  const condition = block?.match(/ {4}if: >-\n((?: {6}[^\n]*\n)+)/)?.[1]
  const needs = block?.match(/ {4}needs: \[([^\]]+)\]/)?.[1]
  if (!condition || !needs) throw new Error(`Missing deployment gate for ${job}`)
  return { clauses: condition.trim().split(/\s*&&\s*/), needs: needs.split(', ') }
}
const evaluate = (
  job: Job,
  values: Readonly<Record<string, string>>,
  ancestors: readonly string[],
  cancelled = false,
): boolean => {
  const { clauses } = deployment(job)
  const explicitStatus = clauses.includes('!cancelled()')
  if (!explicitStatus && ancestors.some((result) => result !== 'success')) return false
  return clauses.every((clause) => {
    if (clause === '!cancelled()') return !cancelled
    const comparison = /^([a-z0-9_.]+) (==|!=) '([^']*)'$/.exec(clause)
    if (!comparison) throw new Error(`Unsupported deployment condition: ${clause}`)
    const [, key, operator, expected] = comparison
    const actual = values[key] ?? ''
    return operator === '==' ? actual === expected : actual !== expected
  })
}
const successful = (): Results => ({
  plan: 'success',
  checks: 'success',
  emulator: 'success',
  e2e: 'success',
  verify: 'success',
})
const context = (branch: string, job: Job, results = successful()): Record<string, string> => ({
  'github.ref': `refs/heads/${branch}`,
  'github.event_name': 'push',
  [`needs.plan.outputs.run_${job}`]: 'true',
  ...Object.fromEntries(requiredJobs.map((id) => [`needs.${id}.result`, results[id]])),
})
const ancestors = (results = successful()): string[] => [
  'skipped',
  ...requiredJobs.map((id) => results[id]),
]

describe.each([
  ['deploy', 'main'],
  ['deploy_dev', 'dev'],
] as const)('%s deployment gate', (job, branch) => {
  test('runs after an optional ancestor is skipped when every required job succeeds', () => {
    expect(deployment(job).needs.sort()).toEqual([...requiredJobs].sort())
    expect(evaluate(job, context(branch, job), ancestors())).toBe(true)
  })

  test('supports an explicitly requested manual deployment after successful checks', () => {
    const values = { ...context(branch, job), 'github.event_name': 'workflow_dispatch' }
    expect(evaluate(job, values, ancestors())).toBe(true)
  })

  test('does not run when the workflow is cancelled', () => {
    expect(evaluate(job, context(branch, job), ancestors(), true)).toBe(false)
  })

  test.each(requiredJobs)('rejects unsuccessful required job %s', (id) => {
    for (const result of ['failure', 'cancelled', 'skipped', '']) {
      const results = { ...successful(), [id]: result }
      expect(evaluate(job, context(branch, job, results), ancestors(results))).toBe(false)
    }
  })

  test('rejects pull request deployments', () => {
    const values = { ...context(branch, job), 'github.event_name': 'pull_request' }
    expect(evaluate(job, values, ancestors())).toBe(false)
  })

  test.each(['feature/example', branch === 'main' ? 'dev' : 'main'])(
    'rejects another branch %s',
    (other) => {
      expect(evaluate(job, context(other, job), ancestors())).toBe(false)
    },
  )

  test.each(['false', ''])('rejects disabled or absent deployment flag %s', (flag) => {
    const values = { ...context(branch, job), [`needs.plan.outputs.run_${job}`]: flag }
    expect(evaluate(job, values, ancestors())).toBe(false)
  })
})
