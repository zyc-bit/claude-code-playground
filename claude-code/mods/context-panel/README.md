# Context Panel

See how much space messages, tools, memory files and the system prompt occupy in your Claude Code session. Expand a category to see which items use the most tokens. The status line keeps the usage total, model and effort visible when the pane is closed.

## Run it

Use a version of Claude Code that supports mods. The tests below ran on 2.1.351. No additional packages or environment variables are required.

```sh
git clone --single-branch --branch add-community-mods https://github.com/zyc-bit/claude-code-playground.git
cd claude-code-playground/claude-code/mods/context-panel
claude --plugin-dir .
```

The pane opens when the session starts. If it stays hidden, widen the terminal and run `/ctx`.

| Command | Action |
| --- | --- |
| `/ctx` | Toggle the pane. |
| `/ctx refresh` | Open the pane and refresh the estimate. |
| `/ctx exact` or `/ctx full` | Request a full breakdown. This can make extra token-count API requests. |
| `/ctx close` or `/ctx hide` | Close the pane while keeping the status line. |

With the pane focused, press `r` to refresh or `e` to request a full count. Automatic updates use the last response's usage and local estimates. Check the `est` or `exact` label after an update.

## How it works

[`hooks/register.tsx`](hooks/register.tsx) reads session usage, stores a snapshot and renders it in the pane and status line. Claude Code supplies the breakdown, prompt cache state and session cost when available. Clearing the session resets the snapshot and expanded sections.

## Tests

From this folder, run the built-in test runner. The tests use mock session data to check the terminal and desktop layouts, full counts and recovery from an older state format.

```sh
claude plugin test .
```
