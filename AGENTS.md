## Required nodeknots workflow

Before writing or editing code for a task, run `knot list` and `knot log` in this project folder. Use the log to resume any work already in progress.

For a new task, choose the number of checkpoints yourself and register the entire plan in implementation order with `knot add "<name>" --desc "<description>" --test "<command>"`. Each test must check the behavior promised by its knot and fail if that behavior is missing. Register knots through the CLI before making the first code change. An empty plan means coding must wait.

Work only on the first pending knot. Run `knot check "<name>"` when it is ready. If the test fails, fix that knot and retry. Advance only after the CLI ties it and records its proof. Use the CLI for all knot and proof writes. Keep both JSON files with the project for the next session.

Nodeknots saves the plan and passing test output in this project so another session can see what works and where to resume. Run `knot guide` to read the nodeknots README and a worked example.
