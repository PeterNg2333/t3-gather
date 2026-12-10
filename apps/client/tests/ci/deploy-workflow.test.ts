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
  return { condition: condition.trim(), needs: needs.split(', ') }
}
const tokenize = (condition: string): string[] => {
  const tokenRegex = /\s*(\(|\)|&&|\|\||!cancelled\(\)|[a-z0-9_.]+ (?:==|!=) '[^']*')/y
  const tokens: string[] = []
  let consumed = 0
  for (let match = tokenRegex.exec(condition); match; match = tokenRegex.exec(condition)) {
    tokens.push(match[1] ?? '')
    consumed += match[0].length
  }
  if (consumed !== condition.length) {
    throw new Error(`Unsupported deployment condition: ${condition.slice(consumed)}`)
  }
  return tokens
}
const evaluateCondition = (
  condition: string,
  values: Readonly<Record<string, string>>,
  cancelled: boolean,
): boolean => {
  const tokens = tokenize(condition)
  let position = 0
  const atom = (): boolean => {
    const token = tokens[position++] ?? ''
    if (token === '(') {
      const value = anyOf()
      if (tokens[position++] !== ')') throw new Error('Unbalanced deployment condition')
      return value
    }
    if (token === '!cancelled()') return !cancelled
    const [, key = '', operator, expected] = /^([a-z0-9_.]+) (==|!=) '([^']*)'$/.exec(token) ?? []
    if (!operator) throw new Error(`Unsupported deployment condition: ${token}`)
    const actual = values[key] ?? ''
    return operator === '==' ? actual === expected : actual !== expected
  }
  const allOf = (): boolean => {
    let value = atom()
    while (tokens[position] === '&&') {
      position += 1
      value = atom() && value
    }
    return value
  }
  const anyOf = (): boolean => {
    let value = allOf()
    while (tokens[position] === '||') {
      position += 1
      value = allOf() || value
    }
    return value
  }
  return anyOf()
}
const evaluate = (
  job: Job,
  values: Readonly<Record<string, string>>,
  ancestors: readonly string[],
  cancelled = false,
): boolean => {
  const { condition } = deployment(job)
  const explicitStatus = condition.includes('!cancelled()')
  if (!explicitStatus && ancestors.some((result) => result !== 'success')) return false
  return evaluateCondition(condition, values, cancelled)
}
const reusableJobs = ['checks', 'emulator', 'e2e'] as const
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

describe('production deployment gate', () => {
  const job = 'deploy'
  const branch = 'main'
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

  test.each(reusableJobs)('runs when %s was skipped because plan reused trusted evidence', (id) => {
    const results = { ...successful(), [id]: 'skipped' }
    const values = { ...context(branch, job, results), [`needs.plan.outputs.reuse_${id}`]: 'true' }
    expect(evaluate(job, values, ancestors(results))).toBe(true)
  })

  test.each(reusableJobs)('rejects an unsuccessful %s even when plan marked it reused', (id) => {
    for (const result of ['failure', 'cancelled', '']) {
      const results = { ...successful(), [id]: result }
      const values = {
        ...context(branch, job, results),
        [`needs.plan.outputs.reuse_${id}`]: 'true',
      }
      expect(evaluate(job, values, ancestors(results))).toBe(false)
    }
  })

  test.each(reusableJobs)('rejects a skipped %s without trusted reuse', (id) => {
    for (const flag of ['false', '']) {
      const results = { ...successful(), [id]: 'skipped' }
      const values = { ...context(branch, job, results), [`needs.plan.outputs.reuse_${id}`]: flag }
      expect(evaluate(job, values, ancestors(results))).toBe(false)
    }
  })

  test.each(['false', ''])('rejects disabled or absent deployment flag %s', (flag) => {
    const values = { ...context(branch, job), [`needs.plan.outputs.run_${job}`]: flag }
    expect(evaluate(job, values, ancestors())).toBe(false)
  })
})

describe('dev baseline follows the released main revision', () => {
  const values = (): Record<string, string> => ({
    ...context('main', 'deploy'),
    'needs.deploy.result': 'success',
  })

  test('waits for production deployment including smoke, even with skipped optional ancestors', () => {
    expect(deployment('deploy_dev').needs.sort()).toEqual(['deploy', 'plan'])
    expect(evaluate('deploy_dev', values(), ['success', 'skipped'])).toBe(true)
  })

  test('supports a manual main release after production succeeds', () => {
    expect(
      evaluate(
        'deploy_dev',
        {
          ...values(),
          'github.event_name': 'workflow_dispatch',
        },
        ['success'],
      ),
    ).toBe(true)
  })

  test.each(['failure', 'cancelled', 'skipped', ''])(
    'rejects unsuccessful production result %s',
    (result) => {
      expect(evaluate('deploy_dev', { ...values(), 'needs.deploy.result': result }, [result])).toBe(
        false,
      )
    },
  )

  test.each(requiredJobs)('cannot update dev after production rejects required job %s', (id) => {
    const results = { ...successful(), [id]: 'failure' }
    const productionPassed = evaluate(
      'deploy',
      context('main', 'deploy', results),
      ancestors(results),
    )
    expect(productionPassed).toBe(false)
    expect(
      evaluate(
        'deploy_dev',
        {
          ...values(),
          'needs.deploy.result': productionPassed ? 'success' : 'skipped',
        },
        ancestors(results),
      ),
    ).toBe(false)
  })

  test.each(reusableJobs)(
    'allows production evidence reuse for %s without running tests again',
    (id) => {
      const results = { ...successful(), [id]: 'skipped' }
      const productionValues = {
        ...context('main', 'deploy', results),
        [`needs.plan.outputs.reuse_${id}`]: 'true',
      }
      expect(evaluate('deploy', productionValues, ancestors(results))).toBe(true)
      expect(evaluate('deploy_dev', values(), ancestors(results))).toBe(true)
    },
  )

  test.each(['dev', 'feature/example'])('rejects branch %s', (branch) => {
    expect(
      evaluate('deploy_dev', { ...values(), 'github.ref': `refs/heads/${branch}` }, ['success']),
    ).toBe(false)
  })

  test('rejects pull requests and cancelled workflows', () => {
    expect(
      evaluate('deploy_dev', { ...values(), 'github.event_name': 'pull_request' }, ['success']),
    ).toBe(false)
    expect(evaluate('deploy_dev', values(), ['success'], true)).toBe(false)
  })

  test.each(['false', ''])('rejects disabled or absent release flag %s', (flag) => {
    expect(
      evaluate('deploy_dev', { ...values(), 'needs.plan.outputs.run_deploy': flag }, ['success']),
    ).toBe(false)
  })
})
