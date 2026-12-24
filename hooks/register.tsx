import { atom, read, update } from 'claude-code'
import type { Register, SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { Meter, Snapshot } from '../types'

const snapshot = atom({ plugin: 'usage-bars', key: 'snapshot' } as const, null, {
  shape: 'snapshot-3',
})

const MAX_WIDTH = 34
const MIN_WIDTH = 8
const TRACK = '#3b3f45'
const ON_FILL = '#ffffff'
const ON_TRACK = '#c9ccd1'

const LIMIT_NAMES: Record<string, string> = {
  five_hour: '5-hour',
  seven_day: '7-day',
  spend_limit: 'Spend',
}

const WINDOW_MINUTES: Record<string, number> = {
  five_hour: 5 * 60,
  seven_day: 7 * 24 * 60,
}

// Share of the limit's window that has already passed, in percent. Undefined
// for limits with no fixed window.
function elapsedOf(limit: SessionRateLimit, now: number): number | undefined {
  const length = WINDOW_MINUTES[limit.kind]
  if (!length || !limit.resetsAt) return undefined
  const left = (Date.parse(limit.resetsAt) - now) / 60000
  return Math.round(Math.max(0, Math.min(1, 1 - left / length)) * 100)
}

function paceText(pace: number | undefined): string {
  if (pace === undefined) return ''
  return `Pace ${pace > 0 ? '+' : ''}${pace}%`
}

function labelOf(meter: Meter): string {
  return [`${meter.label} ${Math.round(meter.percent)}%`, paceText(meter.pace), meter.detail]
    .filter(Boolean)
    .join(' · ')
}

function fillColor(percent: number): string {
  if (percent >= 85) return '#c4473a'
  if (percent >= 60) return '#c9961a'
  return '#2e8b57'
}

function tokens(n: number): string {
  return n >= 1000 ? `${Math.round(n / 1000)}k` : String(n)
}

function until(iso: string | undefined, now: number): string {
  if (!iso) return ''
  const minutes = Math.max(0, Math.round((Date.parse(iso) - now) / 60000))
  if (minutes >= 1440) return `resets ${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`
  if (minutes >= 60) return `resets ${Math.floor(minutes / 60)}h ${minutes % 60}m`
  return `resets ${minutes}m`
}

function measure(context: SessionContextUsage, limits: SessionRateLimit[], costUsd: number | null, now: number): Snapshot {
  const meters: Meter[] = [
    {
      label: 'Context',
      percent: context.percent ?? 0,
      detail: `${tokens(context.tokens ?? 0)}/${tokens(context.window)}`,
    },
  ]
  for (const limit of limits) {
    const elapsed = elapsedOf(limit, now)
    meters.push({
      label: LIMIT_NAMES[limit.kind] ?? limit.kind,
      percent: limit.percentUsed,
      detail: until(limit.resetsAt, now),
      elapsed,
      pace: elapsed === undefined ? undefined : Math.round(limit.percentUsed - elapsed),
    })
  }
  return { meters, costUsd }
}

// Lays the label over a bar `width` cells wide: the cells left of the fill
// line get the colored background, the rest the track. A label too long for
// the bar drops its detail first, then is cut.
function cells(meter: Meter, width: number): { filled: string; empty: string; mark: number } {
  const pct = Math.max(0, Math.min(100, meter.percent))
  const used = `${meter.label} ${Math.round(meter.percent)}%`
  const signed =
    meter.pace === undefined ? '' : ` ${meter.pace > 0 ? '+' : ''}${meter.pace}%`
  const choices = [labelOf(meter), [used, paceText(meter.pace)].filter(Boolean).join(' · '), used + signed]
  const text = ` ${choices.find(c => c.length + 2 <= width) ?? used + signed} `
  const line = text.length >= width ? text.slice(0, width) : text + ' '.repeat(width - text.length)
  const fill = Math.round((pct / 100) * width)
  if (meter.elapsed === undefined) return { filled: line.slice(0, fill), empty: line.slice(fill), mark: -1 }
  const mark = Math.min(width - 1, Math.round((meter.elapsed / 100) * width))
  return { filled: line.slice(0, fill), empty: line.slice(fill), mark }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const ran = await next(e)
    const usage = await $.session.usage()
    const now = await $.clock.now()
    await update($, snapshot, () => measure(usage.context, usage.rateLimits, usage.cost?.usd ?? null, now))
    return ran
  })

  on('session.measure', async ($, e, next) => {
    const now = await $.clock.now()
    await update($, snapshot, () => measure(e.context, e.rateLimits, e.cost?.usd ?? null, now))
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const snap = await read($, snapshot)
    if (e.props.hasSurvey || snap === null) {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)
    const cost = snap.costUsd !== null ? ` $${snap.costUsd.toFixed(2)} ` : ''

    // Outside the terminal, text is proportional and wraps inside a coloured
    // span, so draw each meter as a one-line label over a thin level bar.
    if (e.surface !== 'terminal') {
      return (
        <Box flexDirection="row" flexWrap="nowrap" gap={2} alignItems="flex-end">
          {snap.meters.map(meter => {
            const pct = Math.max(0, Math.min(100, Math.round(meter.percent)))
            const label = labelOf(meter)
            return (
              <Box key={meter.label} flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} gap={0.3}>
                <Text wrap="truncate-end">{label}</Text>
                {meter.elapsed === undefined ? (
                  <Box height={0.9} alignItems="center">
                    <Box backgroundColor="promptBorder" height={0.3} width="100%">
                      <Box backgroundColor={fillColor(meter.percent)} height={0.3} width={`${pct}%`} />
                    </Box>
                  </Box>
                ) : (
                  <Box flexDirection="row" height={0.9} alignItems="center" width="100%">
                    <Box backgroundColor="promptBorder" height={0.3} width={`${meter.elapsed}%`}>
                      <Box
                        backgroundColor={fillColor(meter.percent)}
                        height={0.3}
                        width={`${meter.elapsed ? Math.min(100, Math.round((pct / meter.elapsed) * 100)) : 0}%`}
                      />
                    </Box>
                    <Box backgroundColor="text" height={0.9} width={0.3} flexShrink={0} />
                    <Box backgroundColor="promptBorder" height={0.3} flexGrow={1}>
                      <Box
                        backgroundColor={fillColor(meter.percent)}
                        height={0.3}
                        width={`${pct > meter.elapsed ? Math.round(((pct - meter.elapsed) / (100 - meter.elapsed)) * 100) : 0}%`}
                      />
                    </Box>
                  </Box>
                )}
              </Box>
            )
          })}
          {cost && (
            <Text bold wrap="truncate-end">
              {cost.trim()}
            </Text>
          )}
        </Box>
      )
    }

    // Share one row between the bars: the cost tag and the one-cell gaps
    // come off first, the rest splits evenly.
    const gaps = snap.meters.length - 1 + (cost ? 1 : 0)
    const room = e.props.bodyColumns - cost.length - gaps
    const width = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.floor(room / Math.max(1, snap.meters.length))))

    return (
      <Box flexDirection="row" flexWrap="nowrap" columnGap={1}>
        {snap.meters.map(meter => {
          const { filled, empty, mark } = cells(meter, width)
          const line = filled + empty
          const part = (from: number, to: number) => (
            <Text mono backgroundColor={fillColor(meter.percent)} color={ON_FILL} bold>
              {line.slice(from, Math.min(to, filled.length))}
            </Text>
          )
          const rest = (from: number, to: number) => (
            <Text mono backgroundColor={TRACK} color={ON_TRACK}>
              {line.slice(Math.max(from, filled.length), to)}
            </Text>
          )
          return (
            <Box key={meter.label} flexDirection="row">
              {part(0, mark < 0 ? width : mark)}
              {rest(0, mark < 0 ? width : mark)}
              {mark >= 0 && (
                <Text mono backgroundColor={mark < filled.length ? fillColor(meter.percent) : TRACK} color={ON_FILL} bold>
                  │
                </Text>
              )}
              {mark >= 0 && part(mark + 1, width)}
              {mark >= 0 && rest(mark + 1, width)}
            </Box>
          )
        })}
        {cost && (
          <Text mono backgroundColor="#4a3f8f" color={ON_FILL} bold wrap="truncate">
            {cost}
          </Text>
        )}
      </Box>
    )
  })
}
