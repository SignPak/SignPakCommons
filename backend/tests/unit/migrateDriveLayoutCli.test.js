import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import test from 'node:test'
import url from 'node:url'
import { parseOptions, USAGE } from '../../scripts/migrateDriveLayout.js'

/** Phase 16.1 (item 3): the migration's command line, as run in Coolify's Terminal. */

const script = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'migrateDriveLayout.js')

test('M2: the options: a dry run by default, --apply, --limit <n>, --csv <file> and --help', () => {
  assert.deepEqual(parseOptions([]), { apply: false, csv: undefined, limit: Infinity, help: false })
  assert.deepEqual(parseOptions(['--apply', '--limit', '1', '--csv', '/tmp/drive-layout.csv']), { apply: true, csv: '/tmp/drive-layout.csv', limit: 1, help: false })
  assert.equal(parseOptions(['--help']).help, true)
  for (const bad of ['0', '-1', '1.5', 'one']) assert.throws(() => parseOptions([`--limit=${bad}`]), /--limit must be a whole number of 1 or more/, bad)
  assert.throws(() => parseOptions(['--aply']), /Unknown option/)
})

test('M3: --help prints the usage and exits 0 without a database or any environment', () => {
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, NODE_ENV: 'production' }
  const output = execFileSync(process.execPath, [script, '--help'], { env, encoding: 'utf8' })
  assert.equal(output, USAGE)
  assert.match(output, /--limit <n>/)
  assert.match(output, /Terminal/)
})
