// The text Claude is writing in the main conversation, shown before its record lands in the transcript: built from
// the SDK's stream events, pushed to the publisher at most once per STREAM_MS, at once when a block lands or the
// preview clears. The publisher sends it to the pages as appends from an offset (publisher.ts setStream).

// At most one push per this many ms and chat.
export const STREAM_MS = 50;

// The streaming preview: text deltas of the main conversation, per message id
// and block index, until that block's record lands in the JSONL.
export class StreamPreview {
  private blocks: { msg: string; index: number; type: string; text: string }[] = [];
  private msg = '';

  // Returns true when the preview text changed.
  event(m: { event: unknown; parent_tool_use_id: string | null }): boolean {
    if (m.parent_tool_use_id) return false; // a subagent's
    const ev = m.event as { type?: string; index?: number; message?: { id?: string }; content_block?: { type?: string; text?: string }; delta?: { type?: string; text?: string } };
    if (ev.type === 'message_start') {
      this.msg = ev.message?.id ?? '';
      return false;
    }
    if (ev.type === 'content_block_start' && typeof ev.index === 'number') {
      const type = ev.content_block?.type ?? '';
      this.blocks.push({ msg: this.msg, index: ev.index, type, text: type === 'text' ? ev.content_block?.text ?? '' : '' });
      return Boolean(ev.content_block?.text);
    }
    if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta' && typeof ev.index === 'number') {
      const b = this.blocks.find((x) => x.msg === this.msg && x.index === ev.index);
      if (!b) return false;
      b.text += ev.delta.text ?? '';
      return true;
    }
    return false;
  }

  // An assistant record landed: the CLI writes one per finished block, with the message's id.
  // It takes the oldest preview block of that message with the same block type.
  land(msg: string, types: string[]): boolean {
    let changed = false;
    for (const type of types) {
      const i = this.blocks.findIndex((b) => b.msg === msg && b.type === type);
      if (i === -1) continue;
      changed ||= Boolean(this.blocks[i].text);
      this.blocks.splice(i, 1);
    }
    return changed;
  }

  // The message whose text is being streamed, if any text came: the reply an interrupt cuts short.
  writing(): string | null {
    return this.blocks.some((b) => b.msg === this.msg && b.text) ? this.msg || null : null;
  }

  clear(): boolean {
    const had = this.text() !== null;
    this.blocks = [];
    return had;
  }

  text(): string | null {
    const t = this.blocks.filter((b) => b.type === 'text' && b.text).map((b) => b.text).join('\n\n');
    return t || null;
  }
}

// A chat's preview and its throttle: `push` gets the whole text (null: cleared) at most once per STREAM_MS while
// deltas come, and at once when a block lands or the preview clears.
export class StreamPusher {
  private preview = new StreamPreview();
  private timer: NodeJS.Timeout | null = null;
  private push: (text: string | null) => void;

  constructor(push: (text: string | null) => void) {
    this.push = push;
  }

  // An SDK stream event of the chat.
  event(m: { event: unknown; parent_tool_use_id: string | null }): void {
    if (!this.preview.event(m) || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.push(this.preview.text());
    }, STREAM_MS);
  }

  // An assistant record of the main conversation landed: its preview block goes.
  land(messageId: string, types: string[]): void {
    if (this.preview.land(messageId, types)) this.now();
  }

  // The turn ended, the conversation was reset or the process ended.
  clear(): void {
    if (this.preview.clear() || this.timer) this.now();
  }

  writing(): string | null {
    return this.preview.writing();
  }

  // Close and quit: no push after this.
  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private now(): void {
    this.stop();
    this.push(this.preview.text());
  }
}
