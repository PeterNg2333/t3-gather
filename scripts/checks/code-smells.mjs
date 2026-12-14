import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveDefaultBaseRef } from './base-ref.mjs'

const requireClient = createRequire(new URL('../../apps/client/package.json', import.meta.url))
const ts = requireClient('typescript')

const LIMITS = {
  maxInlineConstants: 4,
  maxStaticCollectionEntries: 16,
  maxDepth: 4,
  maxComplexity: 16,
  maxFunctionLines: 100,
  maxComponentLines: 140,
  maxEffectLines: 40,
  maxFileLines: 400,
  maxBooleanOps: 6,
  maxJsxClassNameChars: 180,
}

const UPPER_CONSTANT_REGEX = /^[A-Z][A-Z0-9_]{2,}$/
const CONSTANT_FILE_REGEX =
  /(?:^|\/)(?:constants|.*\.constants|.*\.catalog|.*\.manifest|types|.*\.types|.*\.dto)\.tsx?$/
const DATA_ONLY_FILE_REGEX = /(?:^|\/)(?:constants|.*\.constants|.*\.catalog)\.ts$/
const DTO_FILE_REGEX = /\.dto\.ts$/
const CATALOG_IMPORT_REGEX = /\.catalog(?:\.ts)?$/
const SAVED_ID_LIST_REGEX = /_IDS$/

const normalizePosix = (filePath) => filePath.replace(/\\/g, '/').replace(/^\.\//, '')

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const hasBypass = (lines, lineNumber, ruleId) => {
  const pattern = new RegExp(`@bypass\\s+${escapeRegex(ruleId)}\\s+--\\s+\\S.{6,}`)
  const start = Math.max(0, lineNumber - 3)
  for (let i = start; i < lineNumber; i += 1) {
    const line = lines[i] ?? ''
    if (pattern.test(line)) {
      return true
    }
  }
  return false
}

const isConstantLiteralNode = (node) => {
  if (!node) return false
  if (
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isNumericLiteral(node) ||
    ts.isRegularExpressionLiteral(node) ||
    node.kind === ts.SyntaxKind.TrueKeyword ||
    node.kind === ts.SyntaxKind.FalseKeyword ||
    node.kind === ts.SyntaxKind.NullKeyword
  ) {
    return true
  }
  if (ts.isPrefixUnaryExpression(node)) {
    return isConstantLiteralNode(node.operand)
  }
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) {
    return isConstantLiteralNode(node.expression)
  }
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.every(isConstantLiteralNode)
  }
  if (ts.isObjectLiteralExpression(node)) {
    return node.properties.every(
      (prop) => ts.isPropertyAssignment(prop) && isConstantLiteralNode(prop.initializer),
    )
  }
  return false
}

const staticCollectionSize = (node) => {
  if (!node) return 0
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) {
    return staticCollectionSize(node.expression)
  }
  if (ts.isArrayLiteralExpression(node) && node.elements.every(isConstantLiteralNode)) {
    return node.elements.length
  }
  if (
    ts.isObjectLiteralExpression(node) &&
    node.properties.every(
      (prop) => ts.isPropertyAssignment(prop) && isConstantLiteralNode(prop.initializer),
    )
  ) {
    return node.properties.length
  }
  return 0
}

const listTunableImports = (node) => {
  const bindings = node.importClause?.namedBindings
  if (!bindings || node.importClause.isTypeOnly) return []
  if (ts.isNamespaceImport(bindings)) return [bindings.name.text]
  return bindings.elements
    .filter((element) => !element.isTypeOnly)
    .map((element) => (element.propertyName ?? element.name).text)
    .filter((name) => !SAVED_ID_LIST_REGEX.test(name))
}

const unwrapParens = (node) => {
  let current = node
  while (current && ts.isParenthesizedExpression(current)) {
    current = current.expression
  }
  return current
}

const isEffectCallName = (node) => {
  if (ts.isIdentifier(node)) {
    return node.text === 'useEffect' || node.text === 'useLayoutEffect'
  }
  if (ts.isPropertyAccessExpression(node)) {
    return node.name.text === 'useEffect' || node.name.text === 'useLayoutEffect'
  }
  return false
}

const isFunctionLike = (node) =>
  ts.isFunctionDeclaration(node) ||
  ts.isFunctionExpression(node) ||
  ts.isArrowFunction(node) ||
  ts.isMethodDeclaration(node)

const measureFunctionMetrics = (fnNode, sourceFile) => {
  let maxDepth = 0
  let complexity = 1
  const longConditions = []

  const countBooleanOps = (expr) => {
    if (!ts.isBinaryExpression(expr)) return 0
    const kind = expr.operatorToken.kind
    if (kind !== ts.SyntaxKind.AmpersandAmpersandToken && kind !== ts.SyntaxKind.BarBarToken) {
      return 0
    }
    return 1 + countBooleanOps(expr.left) + countBooleanOps(expr.right)
  }

  const walk = (node, depth) => {
    if (node !== fnNode && isFunctionLike(node)) {
      return
    }
    let nextDepth = depth
    if (
      ts.isIfStatement(node) ||
      ts.isForStatement(node) ||
      ts.isForInStatement(node) ||
      ts.isForOfStatement(node) ||
      ts.isWhileStatement(node) ||
      ts.isDoStatement(node) ||
      ts.isSwitchStatement(node) ||
      ts.isTryStatement(node)
    ) {
      const isElseIf =
        ts.isIfStatement(node) &&
        node.parent &&
        ts.isIfStatement(node.parent) &&
        node.parent.elseStatement === node
      nextDepth = isElseIf ? depth : depth + 1
      if (nextDepth > maxDepth) {
        maxDepth = nextDepth
      }
    }

    if (
      ts.isIfStatement(node) ||
      ts.isForStatement(node) ||
      ts.isForInStatement(node) ||
      ts.isForOfStatement(node) ||
      ts.isWhileStatement(node) ||
      ts.isDoStatement(node) ||
      ts.isCatchClause(node) ||
      ts.isConditionalExpression(node) ||
      ts.isCaseClause(node)
    ) {
      complexity += 1
    } else if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind
      if (
        op === ts.SyntaxKind.AmpersandAmpersandToken ||
        op === ts.SyntaxKind.BarBarToken ||
        op === ts.SyntaxKind.QuestionQuestionToken
      ) {
        complexity += 1
      }
      const parentIsBool =
        node.parent &&
        ts.isBinaryExpression(node.parent) &&
        (node.parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
          node.parent.operatorToken.kind === ts.SyntaxKind.BarBarToken)
      if (!parentIsBool) {
        const chainOps = countBooleanOps(node)
        if (chainOps >= LIMITS.maxBooleanOps) {
          const pos = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
          longConditions.push({ line: pos.line + 1, count: chainOps })
        }
      }
    }

    ts.forEachChild(node, (child) => walk(child, nextDepth))
  }

  if (fnNode.body) {
    walk(fnNode.body, 0)
  }

  const startLine = sourceFile.getLineAndCharacterOfPosition(fnNode.getStart(sourceFile)).line
  const endLine = sourceFile.getLineAndCharacterOfPosition(fnNode.getEnd()).line
  return {
    startLine: startLine + 1,
    lines: endLine - startLine + 1,
    maxDepth,
    complexity,
    longConditions,
  }
}

const getFunctionLabel = (node) => {
  if (node.name && ts.isIdentifier(node.name)) {
    return node.name.text
  }
  if (node.parent && ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) {
    return node.parent.name.text
  }
  if (node.parent && ts.isPropertyAssignment(node.parent) && ts.isIdentifier(node.parent.name)) {
    return node.parent.name.text
  }
  return 'anonymous'
}

const inspectSourceFile = (rawFilePath, content, limits = LIMITS) => {
  const file = normalizePosix(rawFilePath)
  if (!file.startsWith('apps/client/src/') || !/\.(ts|tsx)$/.test(file)) {
    return []
  }

  const scriptKind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const sourceFile = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, scriptKind)
  const rawLines = content.split(/\r?\n/)
  const nonBlankLines = rawLines.filter((line) => line.trim().length > 0).length
  const violations = []

  const pushViolation = (rule, line, message) => {
    if (!hasBypass(rawLines, line, rule)) {
      violations.push({ file, line, rule, message })
    }
  }

  if (!CONSTANT_FILE_REGEX.test(file) && nonBlankLines > limits.maxFileLines) {
    pushViolation(
      'maintainable/max-lines',
      1,
      `File has ${nonBlankLines} non-blank lines (limit ${limits.maxFileLines}). Split cohesive helpers, constants, or subcomponents into separate modules.`,
    )
  }

  let inlineConstants = []
  const isSkinFile = file.startsWith('apps/client/src/plugins/skins/')
  const isDataOnlyFile = DATA_ONLY_FILE_REGEX.test(file)
  const isDtoFile = DTO_FILE_REGEX.test(file)

  const checkImportBoundary = (node) => {
    const spec = node.moduleSpecifier.text
    const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
    if (spec.startsWith('../../')) {
      const targetPosix = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec))
      const srcDir = file.split('/').slice(0, 5).join('/')
      const dstDir = targetPosix.split('/').slice(0, 5).join('/')
      if (srcDir !== dstDir) {
        pushViolation(
          'maintainable/boundary-placement',
          line,
          `Avoid deep relative cross-boundary import "${spec}". Use the "@/" path alias or keep boundary helpers inside the owning module.`,
        )
      }
    }
    if (isDtoFile && (/^(?:react|phaser)\b/.test(spec) || spec.endsWith('.tsx'))) {
      pushViolation(
        'maintainable/boundary-placement',
        line,
        `DTO module (${file}) must stay pure data/schema and must not import UI or engine runtime "${spec}".`,
      )
    }
    if (isDtoFile && CATALOG_IMPORT_REGEX.test(spec)) {
      const tunable = listTunableImports(node)
      if (tunable.length > 0) {
        pushViolation(
          'maintainable/save-limit-tracks-balance',
          line,
          `Schema module (${file}) reads game data that can change: ${tunable.join(', ')}. Use a fixed stored limit and lower old values in the save migration.`,
        )
      }
    }
    if (isDataOnlyFile && /^(?:react|phaser|firebase)\b/.test(spec)) {
      pushViolation(
        'maintainable/boundary-placement',
        line,
        `Constants/catalog module (${file}) must stay data-only and must not import "${spec}".`,
      )
    }
    if (isSkinFile && /^(?:react|phaser|firebase)\b/.test(spec)) {
      pushViolation(
        'maintainable/boundary-placement',
        line,
        `Skin plugin file (${file}) must remain data-only and must not import "${spec}".`,
      )
    }
  }

  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      checkImportBoundary(statement)
    }
    if (isDataOnlyFile && ts.isClassDeclaration(statement)) {
      const line =
        sourceFile.getLineAndCharacterOfPosition(statement.getStart(sourceFile)).line + 1
      pushViolation(
        'maintainable/boundary-placement',
        line,
        `Constants/catalog file (${file}) should not declare stateful classes. Move classes to a *.service.ts or *.helper.ts module.`,
      )
    }
    if (!CONSTANT_FILE_REGEX.test(file) && ts.isVariableStatement(statement)) {
      for (const decl of statement.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !decl.initializer) {
          continue
        }
        const line = sourceFile.getLineAndCharacterOfPosition(decl.getStart(sourceFile)).line + 1
        if (UPPER_CONSTANT_REGEX.test(decl.name.text) && isConstantLiteralNode(decl.initializer)) {
          inlineConstants.push({ name: decl.name.text, line })
        }
        const collectionSize = staticCollectionSize(decl.initializer)
        if (collectionSize > limits.maxStaticCollectionEntries) {
          pushViolation(
            'maintainable/extract-constants',
            line,
            `Large static constant "${decl.name.text}" (${collectionSize} entries) belongs in constants.ts or a *.catalog.ts module.`,
          )
        }
      }
    }
  }

  if (!CONSTANT_FILE_REGEX.test(file) && inlineConstants.length > limits.maxInlineConstants) {
    const first = inlineConstants[limits.maxInlineConstants]
    pushViolation(
      'maintainable/extract-constants',
      first.line,
      `Found ${inlineConstants.length} inline module constants (limit ${limits.maxInlineConstants}, e.g. ${inlineConstants.map((item) => item.name).slice(0, 5).join(', ')}). Extract shared constants into constants.ts or a *.catalog.ts file.`,
    )
  }

  const visit = (node) => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const leftText = node.left.getText(sourceFile)
      if (/^(?:window|globalThis)\.__/.test(leftText) || /^\(window as /.test(leftText)) {
        const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
        pushViolation(
          'maintainable/boundary-placement',
          line,
          `Do not smuggle cross-plugin state via "${leftText}". Use kernel SDK events, session ports, or scoped module state.`,
        )
      }
    }

    if (
      ts.isJsxAttribute(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'className' &&
      node.initializer &&
      ts.isStringLiteral(node.initializer) &&
      node.initializer.text.length > limits.maxJsxClassNameChars
    ) {
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
      pushViolation(
        'maintainable/long-jsx-class-name',
        line,
        `JSX className is ${node.initializer.text.length} chars (limit ${limits.maxJsxClassNameChars}). Move long class lists into CSS or a named constant.`,
      )
    }

    if (ts.isConditionalExpression(node)) {
      const whenTrue = unwrapParens(node.whenTrue)
      const whenFalse = unwrapParens(node.whenFalse)
      if (
        (whenTrue && ts.isConditionalExpression(whenTrue)) ||
        (whenFalse && ts.isConditionalExpression(whenFalse))
      ) {
        const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
        pushViolation(
          'maintainable/no-nested-ternary',
          line,
          'Nested ternary expression reduces readability. Use early-return if/switch statements or a small named helper.',
        )
      }
    }

    if (ts.isCallExpression(node) && isEffectCallName(node.expression)) {
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
      if (file.endsWith('.tsx')) {
        pushViolation(
          'maintainable/no-effect-in-component',
          line,
          'Avoid raw useEffect/useLayoutEffect inside React component (*.tsx) files. Use Zustand + useSyncExternalStore, React 19 ref cleanups, or a dedicated *.hooks.ts module.',
        )
      }
      const callback = node.arguments[0]
      if (callback && isFunctionLike(callback)) {
        const start = sourceFile.getLineAndCharacterOfPosition(callback.getStart(sourceFile)).line
        const end = sourceFile.getLineAndCharacterOfPosition(callback.getEnd()).line
        const effectLines = end - start + 1
        if (effectLines > (limits.maxEffectLines ?? LIMITS.maxEffectLines)) {
          pushViolation(
            'maintainable/effect-too-large',
            line,
            `Effect callback spans ${effectLines} lines (limit ${limits.maxEffectLines ?? LIMITS.maxEffectLines}). Split responsibilities into a pure controller/store or smaller hooks.`,
          )
        }
      }
    }

    if (isFunctionLike(node) && node.body) {
      const label = getFunctionLabel(node)
      const metrics = measureFunctionMetrics(node, sourceFile)
      if (metrics.maxDepth > limits.maxDepth) {
        pushViolation(
          'maintainable/max-depth',
          metrics.startLine,
          `Function "${label}" nesting depth is ${metrics.maxDepth} (limit ${limits.maxDepth}). Flatten branches with early returns or small helpers.`,
        )
      }
      if (metrics.complexity > limits.maxComplexity) {
        pushViolation(
          'maintainable/complexity',
          metrics.startLine,
          `Function "${label}" cyclomatic complexity is ${metrics.complexity} (limit ${limits.maxComplexity}). Split responsibilities into smaller helpers.`,
        )
      }
      const fnLineLimit = file.endsWith('.tsx')
        ? (limits.maxComponentLines ?? limits.maxFunctionLines)
        : limits.maxFunctionLines
      if (metrics.lines > fnLineLimit) {
        pushViolation(
          'maintainable/max-function-lines',
          metrics.startLine,
          `Function "${label}" spans ${metrics.lines} lines (limit ${fnLineLimit}). Break it into readable, cohesive steps.`,
        )
      }
      for (const cond of metrics.longConditions) {
        pushViolation(
          'maintainable/long-condition',
          cond.line,
          `Boolean condition chains ${cond.count} operators (limit ${limits.maxBooleanOps - 1}). Extract named boolean variables or a predicate helper.`,
        )
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(sourceFile)
  return violations
}

const listFilesToInspect = (repoRoot, baseRef) => {
  if (baseRef) {
    const diffOut = execFileSync('git', ['diff', '--name-only', `${baseRef}...HEAD`], {
      cwd: repoRoot,
      encoding: 'utf8',
    }).trim()
    const statusOut = execFileSync('git', ['status', '--porcelain', '-uall'], {
      cwd: repoRoot,
      encoding: 'utf8',
    }).trimEnd()
    const set = new Set()
    for (const line of diffOut.split(/\r?\n/).filter(Boolean)) {
      set.add(normalizePosix(line))
    }
    for (const line of statusOut.split(/\r?\n/).filter(Boolean)) {
      const raw = line.slice(3).trim()
      const finalPath = raw.includes(' -> ') ? raw.split(' -> ').at(-1) : raw
      if (finalPath) set.add(normalizePosix(finalPath))
    }
    return [...set].filter((file) => file.startsWith('apps/client/src/') && /\.(ts|tsx)$/.test(file)).sort()
  }
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'apps/client/src'], {
    cwd: repoRoot,
    encoding: 'utf8',
  }).trim()
  return out
    ? [...new Set(out.split(/\r?\n/).filter(Boolean).map(normalizePosix))]
        .filter((file) => /\.(ts|tsx)$/.test(file))
        .sort()
    : []
}

const runCodeSmellChecks = ({ repoRoot, baseRef = null, writeGithubSummary = false, limits = LIMITS }) => {
  const files = listFilesToInspect(repoRoot, baseRef)
  const violations = []
  for (const relPath of files) {
    const absPath = path.join(repoRoot, relPath)
    if (!existsSync(absPath) || !statSync(absPath).isFile()) {
      continue
    }
    const content = readFileSync(absPath, 'utf8')
    violations.push(...inspectSourceFile(relPath, content, limits))
  }

  if (writeGithubSummary && process.env.GITHUB_STEP_SUMMARY) {
    const lines = [
      '## Code Quality & Maintainability Audit',
      '',
      `- Files scanned: **${files.length}** (${baseRef ? `changed since \`${baseRef}\`` : 'full client source'})`,
      `- Maintainability findings: **${violations.length}**`,
      '',
    ]
    if (violations.length > 0) {
      for (const item of violations) {
        lines.push(`- \`[${item.rule}]\` \`${item.file}:${item.line}\` — ${item.message}`)
      }
      lines.push('')
    }
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`, 'utf8')
  }

  return { files, violations }
}

const parseCliArgs = (argv) => {
  let baseRef = null
  let scanAll = false
  let writeGithubSummary = false
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--base' && argv[i + 1]) {
      baseRef = argv[i + 1]
      i += 1
    } else if (argv[i] === '--all') {
      scanAll = true
    } else if (argv[i] === '--github-summary') {
      writeGithubSummary = true
    }
  }
  return { baseRef, scanAll, writeGithubSummary }
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectExecution) {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const options = parseCliArgs(process.argv.slice(2))
  const resolvedBase = options.scanAll
    ? null
    : (options.baseRef ?? resolveDefaultBaseRef(repoRoot))
  const result = runCodeSmellChecks({
    repoRoot,
    baseRef: resolvedBase,
    writeGithubSummary: options.writeGithubSummary,
  })
  if (result.violations.length > 0) {
    console.error(`Code smell check failed with ${result.violations.length} finding(s):`)
    for (const item of result.violations) {
      console.error(`  [${item.rule}] ${item.file}:${item.line} — ${item.message}`)
    }
    console.error(
      '\nAGENT ACTION: Refactor the flagged smells (extract constants to constants.ts/*.catalog.ts, simplify deep/complex functions, fix layer placement) before retrying push.',
    )
    process.exit(1)
  }
  console.log(`Code smell check passed (${result.files.length} file(s) scanned, 0 findings).`)
}

export { LIMITS, inspectSourceFile, runCodeSmellChecks }
