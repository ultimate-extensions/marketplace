/**
 * Site stats: page numbers from GoatCounter, GitHub downloads and opt-in installs, and the nightly compat state, read
 * from public JSON and GoatCounter's API with the `GOATCOUNTER_API_KEY` secret. One read action with a 10-minute cache.
 */
import { constants } from 'node:fs'
import { open, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { defineExtension } from '@earendil-works/pi-durable'
import { DEFAULT_CODE, validCode } from './logic.ts'
import type { Stats } from './logic.ts'
import { readStats } from './read.ts'

export default defineExtension({ name: 'site-stats' })

const KEY = 'GOATCOUNTER_API_KEY'
const CACHE_MS = 10 * 60_000

export const secrets = [
  {
    name: KEY,
    description: 'GoatCounter API key with only "Read statistics", for the Site stats panel',
    url: 'https://www.goatcounter.com/help/api',
  },
]

type Ctx = { host: { userHome: string; projectRoot: string }; signal?: AbortSignal }

/** Reads the key like the Secrets panel's store does: no symlink, nothing readable by others. */
async function readKey(userHome: string): Promise<string | undefined> {
  let file
  try {
    file = await open(join(userHome, '.ultimate/secrets.json'), constants.O_RDONLY | constants.O_NOFOLLOW)
  } catch {
    return undefined
  }
  try {
    if ((await file.stat()).mode & 0o077) return undefined
    const value = (JSON.parse(await file.readFile('utf8')) as { secrets?: Record<string, { value?: unknown }> }).secrets?.[KEY]
      ?.value
    return typeof value === 'string' && value ? value : undefined
  } catch {
    return undefined
  } finally {
    await file.close()
  }
}

/** `siteStats.goatcounter` in the project's `.ultimate/settings.json`, else the default code. */
async function siteCode(projectRoot: string): Promise<string> {
  try {
    const settings = JSON.parse(await readFile(join(projectRoot, '.ultimate/settings.json'), 'utf8'))
    return validCode(settings?.siteStats?.goatcounter) ?? DEFAULT_CODE
  } catch {
    return DEFAULT_CODE
  }
}

let cache: { at: number; key: string; value: Promise<Stats> } | undefined

export const pollActions = ['read']

export const actions = {
  async read(args: unknown, ctx: Ctx): Promise<Stats> {
    const refresh = Boolean((args as { refresh?: boolean } | null)?.refresh)
    const [code, key] = await Promise.all([siteCode(ctx.host.projectRoot), readKey(ctx.host.userHome)])
    const cacheKey = `${code}:${key ? 'key' : 'none'}`
    const now = Date.now()
    if (!refresh && cache && cache.key === cacheKey && now - cache.at < CACHE_MS) return cache.value
    const value = readStats(code, key, now)
    cache = { at: now, key: cacheKey, value }
    return value
  },
}
