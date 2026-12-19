import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return sourceFiles(full)
    return full.endsWith('.js') ? [full] : []
  })
}

test('E2: no query asks for the updated document with `new: true` (deprecated in mongoose 9); returnDocument is used instead', () => {
  const files = [...sourceFiles(path.join(root, 'src')), ...sourceFiles(path.join(root, 'scripts'))]
  const offenders = files.filter((file) => /\bnew:\s*true\b/.test(readFileSync(file, 'utf8')))
  assert.deepEqual(offenders.map((file) => path.relative(root, file)), [])
  const users = files.filter((file) => readFileSync(file, 'utf8').includes("returnDocument: 'after'"))
  assert.ok(users.length >= 4, 'the repositories that read back an update use returnDocument')
})
