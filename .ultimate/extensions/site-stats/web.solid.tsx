import { ChartColumnIcon, RefreshCwIcon } from '@lucide/solid'
import { For, Show } from 'solid-js'
import { Button } from '@/components/ui/button.solid.tsx'
import { actionRef, api, defineWebExtension, formatAgo, openPanel, useAction, useNow } from '@/sdk/solid'
import type { Count, Stats, Window } from './logic.ts'

const PANEL = 'site-stats'
const ReadAction = actionRef<{ refresh?: boolean } | null, Stats>('site-stats', 'read')

const number = new Intl.NumberFormat('en')
const fmt = (n: number) => number.format(n)

function Section(props: { title: string; children: any }) {
  return (
    <section class="border-t border-border/70 px-3 py-2.5 first:border-t-0">
      <div class="section-label pb-1.5">{props.title}</div>
      {props.children}
    </section>
  )
}

function Big(props: { label: string; value: number; hint?: string }) {
  return (
    <div class="min-w-0">
      <div class="text-lg font-medium tabular-nums">{fmt(props.value)}</div>
      <div class="font-mono text-[10.5px] text-muted-foreground">{props.label}</div>
    </div>
  )
}

/** A quiet daily bar row, one bar per day. */
function Bars(props: { window: Window }) {
  const max = () => Math.max(1, ...props.window.days)
  return (
    <div class="flex h-8 items-end gap-px" aria-hidden="true">
      <For each={props.window.days}>
        {(day) => <div class="flex-1 rounded-[1px] bg-brand/60" style={{ height: `${Math.max(4, (day / max()) * 100)}%` }} />}
      </For>
    </div>
  )
}

function Ranked(props: { rows: Count[]; empty: string; link?: (name: string) => string | undefined }) {
  return (
    <Show when={props.rows.length > 0} fallback={<p class="text-xs text-muted-foreground">{props.empty}</p>}>
      <ol class="space-y-0.5 text-xs">
        <For each={props.rows}>
          {(row) => (
            <li class="flex items-baseline gap-2">
              <span class="min-w-0 flex-1 truncate font-mono">
                <Show when={props.link?.(row.name)} fallback={row.name}>
                  {(href) => (
                    <a class="hover:underline" href={href()} target="_blank" rel="noreferrer">
                      {row.name}
                    </a>
                  )}
                </Show>
              </span>
              <span class="tabular-nums text-muted-foreground">{fmt(row.count)}</span>
            </li>
          )}
        </For>
      </ol>
    </Show>
  )
}

function Setup(props: { code: string }) {
  return (
    <div class="space-y-1.5 text-xs text-muted-foreground">
      <p>
        <span class="text-warning">Not set up.</span> Page numbers come from GoatCounter after these three steps:
      </p>
      <ol class="list-decimal space-y-0.5 pl-4">
        <li>
          Create a GoatCounter account with the code <code class="font-mono text-foreground">{props.code}</code> on{' '}
          <a class="underline" href="https://www.goatcounter.com/signup" target="_blank" rel="noreferrer">
            goatcounter.com
          </a>
          .
        </li>
        <li>Make an API key with only the right "Read statistics" (user menu → API).</li>
        <li>
          Save it as <code class="font-mono text-foreground">GOATCOUNTER_API_KEY</code> in ⌘K → Secrets.
        </li>
      </ol>
    </div>
  )
}

const SITE = 'https://ultimate-extensions.pages.dev'
const pageLink = (path: string) => (path.startsWith('/') ? `${SITE}${path}` : undefined)
const extLink = (id: string) => `${SITE}/e/${id}/`

function SiteStatsPanel() {
  const stats = useAction(ReadAction, null, { every: 10 * 60_000, focus: true })
  const now = useNow(60_000)
  const refresh = async () => {
    await api.action(ReadAction, { refresh: true })
    await stats.refetch()
  }
  return (
    <div class="py-1" data-site-stats>
      <div class="flex items-center gap-2 px-3 py-1.5">
        <span class="font-mono text-[10.5px] text-muted-foreground">
          <Show when={stats.data()} fallback="Loading…">
            {(data) => <>Read {formatAgo(Date.parse(data().at), now())}</>}
          </Show>
        </span>
        <Button aria-label="Refresh site stats" class="ml-auto" onClick={refresh} size="icon-xs" variant="ghost">
          <RefreshCwIcon class="size-3.5" />
        </Button>
      </div>
      <Show when={stats.data()}>
        {(data) => (
          <>
            <Section title="Site · GoatCounter">
              <Show when={data().visits.status === 'setup'}>
                <Setup code={data().visits.code} />
              </Show>
              <Show when={data().visits.status === 'error' && data().visits}>
                {(visits) => <p class="text-xs text-warning">{(visits() as { message: string }).message}</p>}
              </Show>
              <Show when={data().visits.status === 'ok' && (data().visits as Extract<Stats['visits'], { status: 'ok' }>)}>
                {(visits) => (
                  <div class="space-y-3">
                    <div class="grid grid-cols-2 gap-3">
                      <Big label="visitors · 7 days" value={visits().week.visitors} />
                      <Big label="visitors · 30 days" value={visits().month.visitors} />
                    </div>
                    <Bars window={visits().month} />
                    <div>
                      <div class="pb-1 font-mono text-[10.5px] text-muted-foreground">Top pages · 30 days</div>
                      <Ranked rows={visits().pages} empty="No page views yet." link={pageLink} />
                    </div>
                    <div>
                      <div class="pb-1 font-mono text-[10.5px] text-muted-foreground">Top referrers · 30 days</div>
                      <Ranked rows={visits().referrers} empty="No referrers yet." />
                    </div>
                  </div>
                )}
              </Show>
            </Section>
            <Section title="Extensions">
              <Show when={data().extensions} fallback={<p class="text-xs text-muted-foreground">No data.</p>}>
                {(ext) => (
                  <div class="space-y-3">
                    <div class="grid grid-cols-2 gap-3">
                      <Big label="GitHub downloads" value={ext().downloads} />
                      <Big label="opt-in installs · 30 days" value={ext().installs30d} />
                    </div>
                    <div>
                      <div class="pb-1 font-mono text-[10.5px] text-muted-foreground">Top downloads</div>
                      <Ranked rows={ext().topDownloads} empty="No downloads yet." link={extLink} />
                    </div>
                    <div>
                      <div class="pb-1 font-mono text-[10.5px] text-muted-foreground">Top opt-in installs</div>
                      <Ranked rows={ext().topInstalls} empty="No opt-in installs yet." link={extLink} />
                    </div>
                  </div>
                )}
              </Show>
            </Section>
            <Section title="Compatibility · nightly">
              <Show when={data().compat} fallback={<p class="text-xs text-muted-foreground">No data.</p>}>
                {(compat) => (
                  <div class="space-y-2">
                    <div class="grid grid-cols-3 gap-3">
                      <Big label="works" value={compat().works} />
                      <Big label="broken" value={compat().broken.length} />
                      <Big label="hidden" value={compat().hidden.length} />
                    </div>
                    <Show when={compat().broken.length > 0}>
                      <p class="text-xs">
                        <span class="text-destructive">Broken:</span>{' '}
                        <span class="font-mono">{compat().broken.join(', ')}</span>
                      </p>
                    </Show>
                    <p class="font-mono text-[10.5px] text-muted-foreground">
                      Against {compat().release ?? 'unknown'}
                      <Show when={compat().checkedAt}>{(at) => <> · checked {formatAgo(Date.parse(at()), now())}</>}</Show>
                    </p>
                  </div>
                )}
              </Show>
            </Section>
            <Show when={data().problems.length > 0}>
              <p class="px-3 pb-2 font-mono text-[10.5px] text-warning">Could not read: {data().problems.join('; ')}</p>
            </Show>
          </>
        )}
      </Show>
    </div>
  )
}

/** Shows only while the nightly check reports a broken extension. */
function BrokenChip() {
  const stats = useAction(ReadAction, null, { every: 10 * 60_000 })
  const broken = () => stats.data()?.compat?.broken.length ?? 0
  return (
    <Show when={broken() > 0}>
      <Button
        aria-label={`${broken()} broken extensions: open Site stats`}
        class="font-mono text-[10.5px] font-normal text-destructive hover:underline"
        onClick={() => openPanel(PANEL)}
        size={null}
        variant={null}
      >
        {broken()} broken
      </Button>
    </Show>
  )
}

export default defineWebExtension({
  panels: [{ id: PANEL, title: 'Site stats', icon: ChartColumnIcon, component: SiteStatsPanel }],
  slots: { 'statusline.right': [BrokenChip] },
  commands: [{ id: 'site-stats.open', title: 'Open Site stats', run: (context) => context.openPanel(PANEL) }],
})
