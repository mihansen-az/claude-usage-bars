export type Meter = { label: string; percent: number; detail: string }
export type Snapshot = { meters: Meter[]; costUsd: number | null }

declare module 'claude-code' {
  interface PluginState {
    'usage-bars': { snapshot: Shaped<Snapshot | null> }
  }
}
