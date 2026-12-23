# Sessions

One line per AI session that worked on this area, oldest first. Format and rules: the ai-notes skill, "Session log".

- 2026-12-22 | Claude Code | 8ed04d87-3ea3-4ea5-a6f1-7cf80fb317f7 | ~/dev/plumie | - | Closed the rearchitecture (Phase 26e, harness pin, full gate green, rearch: complete), merged it into main, backed up all refs, ran the history scrub in two verified passes, switched the local repo to a clean main; the author force-pushed it. Found the Linux CI cause (bash-mode tests need the macOS pty); session 510c6b7b merged and pushed that fix.
- 2026-12-23 | Claude Code | 510c6b7b-b620-4f47-beb9-9e6a63c12a07 | ~/dev/plumie | - | After the author's force push: merged and pushed the CI fixes (49d0e935, 734d2c79: bash-mode macOS-only, reap retries a failed ps, two page checks wait for the render pass); linux green, macOS job not picked up by a runner; removed the last worktrees and branches.
