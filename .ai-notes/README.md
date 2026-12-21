# Notes

| Area | State |
|---|---|
| [app](app/README.md) | Rearchitecture done (2026-11-24, branch `rearch`): one module per job, one adapter per external system, protocol v2 with acks, scripted SDK for checks; `app/check.sh --page` green. 2026-11-25: sessions in any folder built (folder list, n/o, one matcher, gone folders fork). Next: history scrub before any push, merge into `main`; open items in `docs/functional-requirements.md` "Known gaps" |
| [plumie](plumie/backend-port.md) | Phase 2 (chats, connections, files, asks) merged into main 2026-12-03. `backend-port.md`: every backend change to port to Synopia, and each branch's leftovers (Synopia is being dropped, 2026-12-04, so no more ports). [sessions.md](plumie/sessions.md): every AI session that worked on this area |
| [rearch](rearch/STATE.md) | Plumie rearchitecture, started 2026-12-21 on branch `rearch/2026-12-21`: drop Synopia, one requirements doc, split the biggest modules, merge guard. [sessions.md](rearch/sessions.md) |
