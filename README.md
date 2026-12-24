# usage-bars

A Claude Code mod that puts coloured usage bars above the prompt, so you can
see at a glance how much room you have left:

![usage-bars in the Claude desktop app: context, 5-hour and 7-day bars with session cost](assets/screenshot.png)

- **Context**: how full the context window is (`9% · 91k/1000k`)
- **5-hour** and **7-day**: rate-limit usage, pace, and when each window resets
- **Cost**: what the current session has cost so far

**Pace** is the percent of the limit used minus the percent of the window that
has passed. `Pace +20%` means you're using it faster than the time is passing,
and `Pace -10%` means slower. A vertical line on the bar marks how much of the
window has passed.

Each bar turns from green to amber at 60% and to red at 85%.

It draws for both surfaces:

- **Desktop app and mobile:** a one-line label over a thin level bar for each
  meter, sharing one row
- **Terminal:** compact block bars, with the label drawn across the fill

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install usage-bars --marketplace mihansen-az/claude-usage-bars
```

Answer `y` to add the marketplace, then pick a scope (user scope is first and
makes the bars show in every session).

From a shell:

```
claude plugin install usage-bars --marketplace mihansen-az/claude-usage-bars
```

In the desktop app, where `/plugin` does not run: click **+** next to the prompt
box, then **Plugins**, **Add marketplace** with `mihansen-az/claude-usage-bars`,
then **Add plugin**.

## Update or remove

```
claude plugin update usage-bars@claude-usage-bars
claude plugin uninstall usage-bars@claude-usage-bars
```

Restart Claude Code after updating.

## Files

| Path | Purpose |
| --- | --- |
| `.claude-plugin/plugin.json` | Mod manifest |
| `.claude-plugin/marketplace.json` | Makes this repository installable as a marketplace |
| `hooks/hooks.json` | Points Claude Code at the hooks module |
| `hooks/register.tsx` | Gathers the usage numbers and draws the bars |
| `types/index.d.ts` | Type contract for the state the mod keeps |
| `assets/screenshot.png` | The screenshot at the top of this README |

## Development

Run a session with the mod loaded from a local checkout:

```
claude --plugin-dir ./
```

Check it before committing:

```
claude plugin validate .
```

## License

[MIT](LICENSE)
