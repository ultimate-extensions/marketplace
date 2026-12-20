import assert from 'node:assert/strict'
import { test } from 'node:test'
import { levelFor } from '../src/compat.ts'
import { parseSdkRange, satisfies, validateManifest } from '../src/manifest.ts'
import { parseTag } from '../src/tag.ts'

const good = {
  id: 'pull-requests',
  name: 'Pull requests',
  description: 'Review and merge GitHub PRs without leaving Ultimate.',
  version: '1.4.0',
  sdk: '>=1',
  category: 'code-and-reviews',
  requires: ['gh'],
  permissions: ['network', 'shell', 'secrets:GITHUB_TOKEN'],
  screenshots: ['screenshot.webp'],
  license: 'MIT',
}

test('a valid manifest has no errors', () => {
  assert.deepEqual(validateManifest(good), [])
  const { requires, permissions, screenshots, license, ...min } = good
  assert.deepEqual(validateManifest(min), [])
})

const bad: [string, Record<string, unknown>, RegExp][] = [
  ['id', { id: 'Bad_Id' }, /"id"/],
  ['id short', { id: 'a' }, /"id"/],
  ['name empty', { name: '' }, /"name"/],
  ['name long', { name: 'x'.repeat(41) }, /"name"/],
  ['description short', { description: 'short' }, /"description"/],
  ['description long', { description: 'x'.repeat(141) }, /"description"/],
  ['version', { version: '1.4' }, /"version"/],
  ['sdk', { sdk: '^1' }, /"sdk"/],
  ['category', { category: 'games' }, /"category"/],
  ['requires', { requires: 'gh' }, /"requires"/],
  ['permissions', { permissions: ['root'] }, /"permissions"/],
  ['screenshots ext', { screenshots: ['a.bmp'] }, /"screenshots"/],
  ['screenshots dotdot', { screenshots: ['../a.png'] }, /"screenshots"/],
  ['screenshots count', { screenshots: Array(7).fill('a.png') }, /"screenshots"/],
  ['license', { license: 5 }, /"license"/],
  ['unknown', { extra: 1 }, /Unknown field "extra"/],
]
for (const [name, patch, re] of bad)
  test(`a bad ${name} is reported`, () => {
    const errors = validateManifest({ ...good, ...patch })
    assert.ok(errors.some((e) => re.test(e)), JSON.stringify(errors))
  })

test('a missing field and a non-object are reported', () => {
  const { id, ...rest } = good
  assert.match(validateManifest(rest)[0], /"id" is required/)
  assert.match(validateManifest([])[0], /JSON object/)
})

test('sdk ranges', () => {
  assert.equal(satisfies('*', 7), true)
  assert.equal(satisfies('>=1', 1), true)
  assert.equal(satisfies('>1', 1), false)
  assert.equal(satisfies('>=1 <3', 2), true)
  assert.equal(satisfies('>=1 <3', 3), false)
  assert.equal(satisfies('<=2', 2), true)
  assert.equal(satisfies('=2', 3), false)
  assert.throws(() => parseSdkRange('>=x'), /not a comparator/)
  assert.throws(() => parseSdkRange(''), /empty/)
})

test('compat maps tags and versions to levels', () => {
  const compat = { levels: [{ level: 1, from: 'v2026.12.0' }, { level: 2, from: 'v2027.1.3' }], pinned: 'v2027.1.3' }
  assert.equal(levelFor(compat, 'v2026.12.0'), 1)
  assert.equal(levelFor(compat, '2026.12.1'), 1)
  assert.equal(levelFor(compat, 'v2027.1.2'), 1)
  assert.equal(levelFor(compat, '2027.1.3'), 2)
  assert.equal(levelFor(compat, 'v2030.1.0'), 2)
  assert.equal(levelFor(compat, 'v2026.11.0'), 0)
  assert.throws(() => levelFor(compat, 'main'), /Not an Ultimate version/)
})

test('tag parsing', () => {
  assert.deepEqual(parseTag('v1.2.3'), { path: '', version: '1.2.3' })
  assert.deepEqual(parseTag('pull-requests/v1.4.0'), { path: 'pull-requests', version: '1.4.0' })
  for (const t of ['1.2.3', 'v1.2', 'v1.2.3-rc1', 'a/b/v1.2.3', '../v1.2.3', 'X/v1.2.3']) assert.equal(parseTag(t), null, t)
})

test('fork must be owner/repo', () => {
  assert.deepEqual(validateManifest({ ...good, fork: 'marospekarik/ultimate' }), [])
  assert.deepEqual(validateManifest({ ...good, fork: 'Ann-1/my.fork_x' }), [])
  for (const fork of ['ultimate', 'a/b/c', 'a b/c', '/x', 'a/', 7, ''])
    assert.match(validateManifest({ ...good, fork }).join(), /"fork" must be/, String(fork))
})
