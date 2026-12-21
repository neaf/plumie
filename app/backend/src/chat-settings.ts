// A chat's model, effort and permission mode: the choice stored per chat (state.json `models`), what a running
// process gets when you change one, what the next start passes, the mode before plan mode (a plan's approval
// returns to it) and what the folder's settings allow (sdk.ts ModeSettings).
import { APP } from './identity.ts';
import { MODES, NO_MODE_SETTINGS } from './sdk.ts';
import type { ModeSettings, Sdk, SessionProcess, StartOptions } from './sdk.ts';
import { resolveModel } from './session-types.ts';
import type { ModelChoice, SendResult } from './session-types.ts';
import type { Publisher } from './publisher.ts';
import type { Store } from './store.ts';
import type { Transcripts } from './transcripts.ts';
import type { Log } from './log.ts';

// What the settings read of their chat (session.ts): its current fields, never a copy.
export type SettingsCore = {
  id: () => string;
  placeholder: () => boolean;
  cwd: () => string;
  proc: () => SessionProcess | null;
  closed: () => boolean;
  // A terminal's Claude Code holds it (or would at a start): its CLI owns the mode.
  terminalHolds: () => boolean;
  store: Store;
  transcripts: Transcripts;
  publisher: Publisher;
  log: Log;
  sdk: Sdk;
  defaultMode?: string | null; // a new chat's start mode, in place of the identity's (tests)
};

export class ChatSettings {
  // A placeholder's model and effort, stored once it has its id (stored).
  private choice: ModelChoice | null = null;
  // The permission mode: its process's, by system/init and system/status; the one you chose while no process ran,
  // which the next start passes; the mode before plan mode, for a plan's approval; what its folder's settings
  // allow (null until read).
  private modeNow: string | null = null;
  private modeNext: string | null = null;
  private plan: string | null = null;
  private modeSettings: ModeSettings | null = null;
  private c: SettingsCore;

  constructor(core: SettingsCore) {
    this.c = core;
  }

  choiceOf(): ModelChoice | undefined {
    return this.c.store.state.models[this.c.id()] ?? this.choice ?? undefined;
  }

  // A new chat got its id (Session.rekeyTo): the model it chose before is kept under it in state.json `models`.
  stored(): void {
    if (!this.choice) return;
    this.c.store.state.models[this.c.id()] = this.choice;
    this.c.store.changed();
    this.choice = null;
  }

  // The mode before plan mode, which a plan's approval sets back (cards.ts).
  get beforePlan(): string | null {
    return this.plan;
  }

  // The chat was opened: the mode waits for the status's frame (quiet), so the two go in one.
  opened(): void {
    if (!this.c.sdk.modeSettings) this.modeSettings = NO_MODE_SETTINGS; // known at once: no read to wait for
    this.publish(true);
  }

  // The model, effort and mode a start passes (`fallback`: settings.model).
  startOptions(fallback?: string): Pick<StartOptions, 'model' | 'effort' | 'mode' | 'allowBypass'> {
    const facts = this.c.transcripts.facts(this.c.id());
    const m = resolveModel(this.choiceOf(), { model: facts?.model ?? null, effort: facts?.effort ?? null }, fallback);
    return {
      model: m.model && m.model !== 'default' ? m.model : undefined,
      effort: m.effort || undefined,
      ...this.startMode(facts?.permissionMode ?? null),
    };
  }

  // What the folder's settings say about the modes, read at open and at each process start (a setting may change),
  // for the list and the next start.
  readSettings(): void {
    void this.readModeSettings();
  }

  // The mode a process reports: at its system/init (the one it started in) and in system/status (after setMode, a
  // plan's approval, or a model switch).
  reported(mode: string, init: boolean): void {
    if (init) this.modeNext = null;
    this.note(mode);
  }

  // Its process ended: its last mode is the next start's (the transcript has it only with a prompt sent in it).
  ended(): void {
    if (this.modeNow) this.modeNext = this.modeNow;
    this.modeNow = null;
    this.publish();
  }

  // A terminal took the chat: the terminal's CLI sets the mode from here, and its transcript says it when the chat
  // comes back.
  yielded(): void {
    this.modeNow = null; this.modeNext = null; this.plan = null;
    this.publish();
  }

  // The model picker. Stored per chat and passed at the next start; a running process gets
  // setModel (when the model changed) and applyFlagSettings for the effort.
  async setModel(model: string, effort: string | null): Promise<SendResult> {
    const sid = this.c.id();
    if (!model) return { ok: false, error: 'No model was chosen.' };
    const facts = this.c.transcripts.facts(sid);
    const was = resolveModel(this.choiceOf(), { model: facts?.model ?? null, effort: facts?.effort ?? null });
    const choice: ModelChoice = { model, effort: effort || null };
    if (this.c.placeholder()) this.choice = choice;
    else {
      this.c.store.state.models[sid] = choice;
      this.c.store.changed();
    }
    this.c.publisher.setChoice(sid, choice);
    const proc = this.c.proc();
    this.c.log('sessions.setModel', { sid, model, effort: choice.effort ?? null, running: Boolean(proc) });
    if (!proc || proc.done) return { ok: true, sid };
    try {
      if (model !== was.model) await proc.setModel(model === 'default' ? undefined : model);
      if ((choice.effort ?? null) !== was.effort || model !== was.model) await proc.setEffort(choice.effort ?? null);
    } catch (e) {
      this.c.log('session.setModelFailed', { sid });
      return { ok: false, error: `${APP.name} stored the model, but Claude didn't take it now: ${String((e as Error)?.message ?? e).slice(0, 200)}. It applies when the session starts again.` };
    }
    return { ok: true, sid };
  }

  // Change mode…: a running process gets setPermissionMode, which applies from Claude's next step and never stops a
  // tool that runs; with none the choice waits for the next start (startMode). A chat a terminal holds is refused:
  // its CLI owns the mode, and Shift+Tab there changes it.
  async setMode(mode: string): Promise<SendResult> {
    const sid = this.c.id();
    if (!MODES.includes(mode)) return { ok: false, error: 'No such mode.' };
    if (mode !== this.shownMode() && !this.offered().includes(mode)) return { ok: false, error: `Your Claude Code settings don't allow that mode here.` };
    if (this.c.terminalHolds()) {
      return { ok: false, error: `This chat is open in a terminal. Change its mode there with Shift+Tab, and ${APP.name} shows it too.` };
    }
    const proc = this.c.proc();
    this.c.log('session.setMode', { sid, mode, running: Boolean(proc && !proc.done) });
    if (!proc || proc.done) {
      this.note(mode, true);
      return { ok: true, sid };
    }
    try {
      await proc.setPermissionMode(mode);
    } catch (e) {
      this.c.log('session.setModeFailed', { sid });
      return { ok: false, error: `Claude didn't change its mode: ${String((e as Error)?.message ?? e).slice(0, 200)}` };
    }
    if (this.c.proc() === proc) this.note(mode); // its system/status says the same
    return { ok: true, sid };
  }

  // The mode the chat shows: its process's, else the one its next start takes, else its transcript's last, else
  // the one its folder's settings start in.
  private shownMode(): string | null {
    return this.modeNow ?? this.modeNext ?? this.c.transcripts.facts(this.c.id())?.permissionMode ?? this.defaultMode() ?? this.modeSettings?.usual ?? null;
  }

  // A new chat's mode (the identity's: Plumie's is 'auto'): none where its folder's settings don't allow it, so the
  // settings' own default shows and applies, as for any mode they don't allow.
  private defaultMode(): string | null {
    const m = this.c.defaultMode !== undefined ? this.c.defaultMode : APP.defaultMode;
    const s = this.modeSettings ?? NO_MODE_SETTINGS;
    return m && MODES.includes(m) && (m !== 'auto' || s.auto) && (m !== 'bypassPermissions' || s.bypass) ? m : null;
  }

  // The modes Change mode… offers: Ask each time, Accept edits and Plan first; Auto unless your settings turn it
  // off; Skip all permission checks only where they allow it.
  private offered(): string[] {
    const s = this.modeSettings ?? NO_MODE_SETTINGS;
    return ['default', 'acceptEdits', 'plan', ...(s.auto ? ['auto'] : []), ...(s.bypass ? ['bypassPermissions'] : [])];
  }

  // A mode the process reports (`next`: one chosen for the next start). Going into plan mode keeps the mode before
  // it, which the plan's approval sets back (cards.ts); leaving it forgets that.
  private note(mode: string, next = false): void {
    const was = this.shownMode();
    if (mode === 'plan' && was && was !== 'plan') this.plan = was;
    else if (mode !== 'plan') this.plan = null;
    if (next) this.modeNext = mode; else this.modeNow = mode;
    this.publish();
  }

  private publish(quiet = false): void {
    this.c.publisher.setMode(this.c.id(), { now: this.modeNow ?? this.modeNext, usual: this.modeSettings?.usual ?? null, offer: this.offered() }, quiet);
  }

  // What the folder's settings say about the modes, read at open and before each start (a setting may change).
  private async readModeSettings(): Promise<void> {
    const read = this.c.sdk.modeSettings, cwd = this.c.cwd();
    const s = read && cwd ? await read(cwd).catch(() => NO_MODE_SETTINGS) : NO_MODE_SETTINGS;
    if (this.c.closed() || JSON.stringify(s) === JSON.stringify(this.modeSettings)) return;
    this.modeSettings = s;
    this.publish();
  }

  // The start's mode: the one you chose while no process ran, else the transcript's last (a plan session stays in
  // plan mode), else the app's default for a new chat. One the settings don't allow (now) isn't passed: your own
  // setting applies.
  private startMode(transcript: string | null): Pick<StartOptions, 'mode' | 'allowBypass'> {
    const s = this.modeSettings ?? NO_MODE_SETTINGS;
    const mode = this.modeNext ?? transcript ?? this.defaultMode();
    const ok = mode && MODES.includes(mode) && (mode !== 'auto' || s.auto) && (mode !== 'bypassPermissions' || s.bypass);
    return { ...(ok ? { mode } : {}), ...(s.bypass ? { allowBypass: true } : {}) };
  }
}
