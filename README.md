# nodeknots

Give an AI coding agent an ordered plan it can resume. The agent chooses the checkpoints, writes all of them through `knot add` before changing code, then works through them one at a time. A knot ties only when its shell test exits 0.

## Caveats for v0.1.0

- **Before coding.** Planning before the first edit depends on the agent following `AGENTS.md`. An agent with filesystem access can edit source or checkpoint JSON directly. The CLI enforces order when you use `knot check`.
- **What proof means.** A tied knot records that its chosen command exited 0 and what it printed. A test that only prints “success” can pass even when the feature is broken. Choose a test that fails when the promised behavior is missing.
- **Compatibility.** The release suite passed on Linux with Node.js 24.22.3. The package declares Node.js 20 or later. Verification on Node.js 20, Windows and macOS is still pending.

## If you are the coding agent

Use nodeknots to keep your plan and its evidence available when the chat ends. The next session can see which tests passed, what they printed and which knot to tackle next. Run `knot init` in the project, read `AGENTS.md`, then register the checkpoints for the task before you edit code. Run `knot guide` from any folder to reopen this README.

## Install

Requires Node.js 20 or later. Install the downloaded npm package, then initialize the project where the agent will work.

```sh
npm install --global ./nodeknots-0.1.0.tgz
cd your-project
knot init
```

From a source checkout, `npm link` also exposes the `knot` command. The CLI has zero runtime dependencies.

## Give the rule to the agent

`knot init` appends the required workflow to the project’s `AGENTS.md` and preserves existing instructions. Start or reload the coding session so the agent reads it. For an agent with a different instruction format, copy the generated “Required nodeknots workflow” section into its active project instructions.

## Example session

Suppose the task is to add CSV export. The agent registers both pieces of work first.

```sh
knot add "CSV escaping" --desc "Quote cells containing commas or double quotes" --test "node --test test/csv-escaping.test.js"
knot add "Export command" --desc "Export records through the public CLI" --test "node --test test/export-cli.test.js"
knot list
```

The agent implements the first knot and checks it.

```sh
knot check "CSV escaping"
```

On failure, the command prints the test output, exits unsuccessfully and leaves both files unchanged. The agent fixes the first knot and retries it. After it passes, the agent can implement the next knot and run its check.

```sh
knot check "Export command"
knot log
```

## Commands

| Command | Behavior |
| --- | --- |
| `knot init` | Creates the plan, proof log and agent instructions in the current folder. Safe to repeat. |
| `knot add <name> --desc "..." --test "..."` | Appends a pending knot. Names must be unique within the project. |
| `knot list` | Shows every knot in order with its status, description and test. |
| `knot check <name>` | Runs the first pending knot’s saved shell command. Checking a later knot fails before its test runs. Rechecking a tied knot reuses its recorded result. |
| `knot log` | Shows completed knots, commands, timestamps, exit codes and captured output. |

Run every command from the project folder. Tests run there under your account in the platform shell. Quote the entire test argument so operators such as `&&` reach the saved command.

## Project files

- `knots.json` is an ordered array. Each definition has exactly three fields, `name`, `description` and `test`.
- `knot-log.json` holds a copy of each tied definition, its UTC `tiedAt`, `exitCode` and the combined stdout and stderr in `output`. A silent success records an empty string and exit code 0.
- Status comes from the log. A successful check appends one proof by atomically replacing that file. The plan needs no second write.
- Keep both JSON files and `AGENTS.md` in version control. On a new session the agent runs `knot list` and `knot log` and picks up the first pending knot. For another task, append its knots to the existing history.

One writer runs at a time. A competing writer returns a busy error and can be retried. If the CLI is forcibly terminated while holding `.nodeknots.lock`, confirm the process ID recorded in that file and its test have stopped before removing the stale lock and retrying. If a state file is missing or damaged, restore it from version control.

## Test the CLI

From the package source, run `npm test`. The suite uses Node’s built-in test runner and temporary project folders. It also packs the source, installs the archive offline and exercises the installed `knot` binary.
