import type * as z from 'zod/mini'

type ZodIssueFormatter = (issue: z.core.$ZodIssue) => string

const ZOD_ISSUE_FORMATTERS: Readonly<Record<string, ZodIssueFormatter>> = {
  invalid_type: (issue) => {
    if (issue.code !== 'invalid_type') {
      return issue.message
    }
    const expectedLabel = issue.expected === 'int' ? 'an integer' : issue.expected
    return `expected ${expectedLabel}`
  },
  too_small: (issue) => {
    if (issue.code !== 'too_small') {
      return issue.message
    }
    if (issue.origin === 'string') {
      return 'must not be empty'
    }
    if (issue.origin === 'array') {
      return `needs at least ${issue.minimum} item`
    }
    if (issue.inclusive) {
      return `must be at least ${issue.minimum}`
    }
    return `must be greater than ${issue.minimum}`
  },
  too_big: (issue) => {
    if (issue.code !== 'too_big') {
      return issue.message
    }
    return issue.inclusive
      ? `must be at most ${issue.maximum}`
      : `must be less than ${issue.maximum}`
  },
  invalid_format: () => 'has an invalid format',
  invalid_key: () =>
    'is not a valid key (lower-case letters, digits, dots, and dashes; at most 64)',
  unrecognized_keys: (issue) => {
    if (issue.code !== 'unrecognized_keys') {
      return issue.message
    }
    const formattedKeys = issue.keys.map((key) => `"${key}"`).join(', ')
    return `has unknown key(s) ${formattedKeys}`
  },
  invalid_value: (issue) => {
    if (issue.code !== 'invalid_value') {
      return issue.message
    }
    const allowedValues = issue.values.map(String).join(', ')
    return `must be one of ${allowedValues}`
  },
  invalid_union: (issue) => {
    if ('options' in issue && Array.isArray(issue.options)) {
      return `must be one of ${issue.options.join(', ')}`
    }
    return 'does not match any allowed shape'
  },
  custom: () => 'must be a #rrggbb colour in lower case',
}

const describeZodIssue = (issue: z.core.$ZodIssue): string => {
  const formatter = ZOD_ISSUE_FORMATTERS[issue.code]
  if (formatter) {
    return formatter(issue)
  }
  return issue.message
}

const formatSchemaProblems = (
  schema: z.ZodMiniType,
  value: unknown,
  rootPath: string,
): string[] => {
  const parseResult = schema.safeParse(value)
  if (parseResult.success) {
    return []
  }

  return parseResult.error.issues.map((issue) => {
    const issuePath = [rootPath, ...issue.path.map(String)].join('.')
    return `${issuePath}: ${describeZodIssue(issue)}`
  })
}

export { describeZodIssue, formatSchemaProblems }
