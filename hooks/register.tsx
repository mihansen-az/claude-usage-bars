import { atom, read, update } from 'claude-code'
import type { Register, SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { Meter, Snapshot } from '../types'

const snapshot = atom({ plugin: 'usage-bars', key: 'snapshot' } as const, null, {
  shape: 'snapshot-1',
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
    meters.push({
      label: LIMIT_NAMES[limit.kind] ?? limit.kind,
      percent: limit.percentUsed,
      detail: until(limit.resetsAt, now),
    })
  }
  return { meters, costUsd }
}

// Lays the label over a bar `width` cells wide: the cells left of the fill
// line get the colored background, the rest the track. A label too long for
// the bar drops its detail first, then is cut.
function cells(meter: Meter, width: number): { filled: string; empty: string } {
  const pct = Math.max(0, Math.min(100, meter.percent))
  const short = ` ${meter.label} ${Math.round(meter.percent)}% `
  const full = meter.detail ? `${short.trimEnd()} · ${meter.detail} ` : short
  const text = full.length <= width ? full : short
  const line = text.length >= width ? text.slice(0, width) : text + ' '.repeat(width - text.length)
  const fill = Math.round((pct / 100) * width)
  return { filled: line.slice(0, fill), empty: line.slice(fill) }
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
            const label = `${meter.label} ${Math.round(meter.percent)}%${meter.detail ? ` · ${meter.detail}` : ''}`
            return (
              <Box key={meter.label} flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} gap={0.3}>
                <Text wrap="truncate-end">{label}</Text>
                <Box backgroundColor="promptBorder" height={0.3} width="100%">
                  <Box backgroundColor={fillColor(meter.percent)} height={0.3} width={`${pct}%`} />
                </Box>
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
          const { filled, empty } = cells(meter, width)
          return (
            <Box key={meter.label} flexDirection="row">
              <Text mono backgroundColor={fillColor(meter.percent)} color={ON_FILL} bold>
                {filled}
              </Text>
              <Text mono backgroundColor={TRACK} color={ON_TRACK}>
                {empty}
              </Text>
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
