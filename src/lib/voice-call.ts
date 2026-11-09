// 浏览器端的“语音电话”：麦克风 16k PCM 实时上行，豆包 24k PCM 下行连续播放；
// 老师一开口就停掉助教正在说的话（打断）。只在浏览器里使用。

export type VoiceTool = { name: string; description: string; parameters: Record<string, unknown> };
export type CallEvents = {
  onStatus: (s: "connecting" | "live" | "closed" | "error", why?: string) => void;
  onUserText: (text: string, final: boolean) => void;
  onBotText: (text: string, final: boolean) => void;
  onSpeaking: (speaking: boolean) => void;
  onLevel: (v: number) => void;
  onTool: (name: string, args: Record<string, unknown>) => Promise<string>;
};

const WORKLET = `
class Mic extends AudioWorkletProcessor {
  constructor(){ super(); this.buf = new Int16Array(320); this.n = 0; }
  process(inputs){
    const ch = inputs[0] && inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      const s = Math.max(-1, Math.min(1, ch[i]));
      this.buf[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.n === 320) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
    }
    return true;
  }
}
registerProcessor("mic-16k", Mic);`;

const b64 = (bytes: Uint8Array) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => { const bin = atob(s); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };

export class VoiceCall {
  private ws: WebSocket | null = null;
  private micCtx: AudioContext | null = null;
  private outCtx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private playAt = 0;
  private sources = new Set<AudioBufferSourceNode>();
  private muted = false;
  private botText = "";
  private closed = false;

  constructor(private ev: CallEvents) {}

  async start(opts: { token: string; instructions: string; tools: VoiceTool[]; voice?: string; greeting?: string }) {
    this.ev.onStatus("connecting");
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    this.outCtx = new AudioContext({ sampleRate: 24000 });
    this.micCtx = new AudioContext({ sampleRate: 16000 });
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    await this.micCtx.audioWorklet.addModule(url);
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/api/voice?token=${encodeURIComponent(opts.token)}`);
    this.ws = ws;
    ws.onopen = () => {
      this.send({
        type: "session.create",
        session: {
          model: "1.2.6.1",
          instructions: opts.instructions,
          audio: { input: { format: { type: "pcm", rate: 16000 } }, output: { format: { type: "pcm_s16le", rate: 24000 }, voice: opts.voice ?? "zh_female_vv_jupiter_bigtts" } },
          tools: opts.tools.map((t) => ({ type: "function", ...t })),
        },
      });
    };
    ws.onmessage = (e) => this.onMessage(JSON.parse(String(e.data)), opts.greeting);
    ws.onclose = () => { if (!this.closed) this.ev.onStatus("closed", "通话已断开"); this.teardown(); };
    ws.onerror = () => this.ev.onStatus("error", "连不上语音服务，请检查网络或稍后再试");
  }

  private startMic() {
    if (!this.micCtx || !this.stream) return;
    const src = this.micCtx.createMediaStreamSource(this.stream);
    const node = new AudioWorkletNode(this.micCtx, "mic-16k");
    node.port.onmessage = (e) => {
      const pcm = e.data as Int16Array;
      let peak = 0; for (let i = 0; i < pcm.length; i += 8) peak = Math.max(peak, Math.abs(pcm[i]!));
      this.ev.onLevel(this.muted ? 0 : peak / 32768);
      if (!this.muted) this.send({ type: "input_audio_buffer.append", audio: b64(new Uint8Array(pcm.buffer)) });
    };
    src.connect(node);
  }

  private onMessage(m: any, greeting?: string) {
    switch (m.type) {
      case "session.created":
        this.ev.onStatus("live");
        this.startMic();
        if (greeting) this.send({ type: "speech_text_buffer.commit", text: greeting });
        break;
      case "conversation.item.input_audio_transcription.started":
        this.flush(); // 老师开口 → 立刻停下
        break;
      case "conversation.item.input_audio_transcription.delta":
        this.ev.onUserText(m.delta ?? "", false); break;
      case "conversation.item.input_audio_transcription.completed":
        this.ev.onUserText(m.text ?? "", true); break;
      case "response.output_text.delta":
        this.botText += m.delta ?? ""; this.ev.onBotText(this.botText, false); break;
      case "response.output_text.done":
        this.ev.onBotText(m.text ?? this.botText, true); this.botText = ""; break;
      case "response.output_audio.delta":
        this.play(unb64(m.delta ?? m.audio ?? "")); break;
      case "response.function_call_arguments.done":
        for (const it of m.items ?? []) {
          let args: Record<string, unknown> = {};
          try { args = JSON.parse(it.arguments || "{}"); } catch { /* 空参数 */ }
          this.ev.onTool(it.name, args)
            .catch((err: Error) => JSON.stringify({ ok: false, error: err.message }))
            .then((text) => this.send({ type: "conversation.item.create", items: [{ call_id: it.call_id, role: "tool", content: [{ type: "input_text", text }] }] }));
        }
        break;
      case "error":
        this.ev.onStatus("error", m.error?.message ?? m.message ?? "语音服务出错");
        break;
    }
  }

  private play(bytes: Uint8Array) {
    const ctx = this.outCtx;
    if (!ctx || bytes.length < 2) return;
    const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length >> 1);
    const buf = ctx.createBuffer(1, pcm.length, 24000);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i]! / 32768;
    const s = ctx.createBufferSource();
    s.buffer = buf; s.connect(ctx.destination);
    const at = Math.max(ctx.currentTime + 0.03, this.playAt);
    s.start(at); this.playAt = at + buf.duration;
    this.sources.add(s); this.ev.onSpeaking(true);
    s.onended = () => { this.sources.delete(s); if (!this.sources.size) this.ev.onSpeaking(false); };
  }

  /** 停掉正在播放的话 */
  flush() {
    this.sources.forEach((s) => { try { s.stop(); } catch { /* */ } });
    this.sources.clear(); this.playAt = 0; this.ev.onSpeaking(false);
  }

  /** 屏幕上发生的事，让助教直接说出来 */
  say(text: string) { this.send({ type: "speech_text_buffer.commit", text }); }

  setMuted(v: boolean) {
    this.muted = v;
    this.send({ type: v ? "input_audio_mute.commit" : "input_audio_unmute.commit" });
  }

  private send(o: unknown) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(o)); }

  hangup() {
    this.closed = true;
    this.send({ type: "session.close" });
    this.ws?.close(); this.teardown();
    this.ev.onStatus("closed");
  }

  private teardown() {
    this.flush();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.micCtx?.close().catch(() => {}); this.outCtx?.close().catch(() => {});
    this.stream = null; this.micCtx = null; this.outCtx = null;
  }
}
