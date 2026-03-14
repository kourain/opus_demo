"use client";
import "client-only";
/**
 * <opus-audio> Custom Element
 * Tự động fallback sang WASM khi trình duyệt không hỗ trợ Opus native.
 * API tương thích với thẻ <audio> HTML tiêu chuẩn.
 *
 * Cài đặt:
 *   npm install ogg-opus-decoder
 *
 * Sử dụng:
 *   import '@/components/OpusAudio';
 *   <opus-audio src="/audio.opus" controls></opus-audio>
 */
const CHUNK_SIZE = 256 * 1024; // 256KB mỗi lần fetch
const SCHEDULE_AHEAD = 2; // Số giây lên lịch trước

// ─── Kiểm tra hỗ trợ Opus native ─────────────────────────────────────────────
function canPlayOpusNative(): boolean {
  const audio = document.createElement("audio");
//   return (
//     audio.canPlayType("audio/ogg; codecs=opus") !== "" ||
//     audio.canPlayType("audio/webm; codecs=opus") !== ""
//   );
return false; // Tạm tắt kiểm tra native để test WASM fallback
}

// ─── Template UI controls ─────────────────────────────────────────────────────
function createTemplate(): HTMLTemplateElement {
  const tpl = document.createElement("template");
  tpl.innerHTML = `
    <style>
      :host {
        display: block;
        font-family: system-ui, sans-serif;
      }

      /* Khi dùng native <audio>, ẩn UI tự làm */
      :host([native]) .wasm-controls { display: none !important; }

      .wasm-controls {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 10px;
        background: #f1f3f4;
        border-radius: 24px;
        user-select: none;
      }

      button {
        background: none;
        border: none;
        cursor: pointer;
        padding: 4px;
        display: flex;
        align-items: center;
        color: #333;
      }

      button:disabled { opacity: 0.4; cursor: not-allowed; }

      .time {
        font-size: 12px;
        color: #555;
        min-width: 90px;
        text-align: center;
      }

      input[type=range] {
        flex: 1;
        height: 4px;
        accent-color: #1a73e8;
        cursor: pointer;
      }

      input[type=range].volume {
        flex: 0 0 64px;
      }

      .loading {
        font-size: 11px;
        color: #888;
      }
    </style>

    <!-- Native fallback: hiển thị khi trình duyệt hỗ trợ -->
    <audio part="native"></audio>

    <!-- WASM controls: hiển thị khi cần fallback -->
    <div class="wasm-controls" part="controls">
      <button class="btn-play" title="Phát/Dừng">
        <!-- Play icon -->
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <path class="icon-play" d="M8 5v14l11-7z"/>
          <path class="icon-pause" d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" style="display:none"/>
        </svg>
      </button>

      <span class="time">0:00:00 / 0:00:00</span>

      <input type="range" class="seekbar" min="0" max="100" value="0" step="0.1">

      <svg width="16" height="16" viewBox="0 0 24 24" fill="#555">
        <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02z"/>
      </svg>
      <input type="range" class="volume" min="0" max="1" step="0.01" value="1" title="Âm lượng">

      <span class="loading" hidden>Đang tải...</span>
    </div>
  `;
  return tpl;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// ─── Custom Element ───────────────────────────────────────────────────────────
class OpusAudioElement extends HTMLElement {
  // ── Shadow DOM ──
  private shadow: ShadowRoot;
  private nativeAudio!: HTMLAudioElement;
  private wasmControls!: HTMLElement;
  private btnPlay!: HTMLButtonElement;
  private seekBar!: HTMLInputElement;
  private volumeBar!: HTMLInputElement;
  private timeLabel!: HTMLSpanElement;
  private loadingLabel!: HTMLSpanElement;

  // ── WASM state ──
  private audioCtx: AudioContext | null = null;
  private scheduledNodes: AudioBufferSourceNode[] = [];
  private gainNode: GainNode | null = null;
  private abortCtrl: AbortController | null = null;

  private _src = "";
  private _duration = 0;
  private _currentTime = 0;
  private _volume = 1;
  private _playing = false;
  private _useNative = false;

  private seekOffset = 0;
  private playStartCtxTime = 0;
  private timerInterval: ReturnType<typeof setInterval> | null = null;
  private totalBytes = 0;

  // ── Observed attributes ──
  static get observedAttributes() {
    return ["src", "controls", "volume", "autoplay"];
  }

  constructor() {
    super();
    this.shadow = this.attachShadow({ mode: "open" });
    this.shadow.appendChild(createTemplate().content.cloneNode(true));
    this.bindElements();
    this.bindEvents();
  }

  // ─── Bind elements ──────────────────────────────────────────────────────────
  private bindElements() {
    this.nativeAudio = this.shadow.querySelector("audio")!;
    this.wasmControls = this.shadow.querySelector(".wasm-controls")!;
    this.btnPlay = this.shadow.querySelector(".btn-play")!;
    this.seekBar = this.shadow.querySelector(".seekbar")!;
    this.volumeBar = this.shadow.querySelector(".volume")!;
    this.timeLabel = this.shadow.querySelector(".time")!;
    this.loadingLabel = this.shadow.querySelector(".loading")!;
  }

  // ─── Bind UI events ─────────────────────────────────────────────────────────
  private bindEvents() {
    this.btnPlay.addEventListener("click", () => {
      if (this._playing) {
        this.pause();
      } else {
        this.play();
      }
    });

    this.seekBar.addEventListener("input", () => {
      const t = parseFloat(this.seekBar.value);
      this.currentTime = t;
    });

    this.volumeBar.addEventListener("input", () => {
      this.volume = parseFloat(this.volumeBar.value);
    });
  }

  // ─── Attribute changed ──────────────────────────────────────────────────────
  attributeChangedCallback(name: string, _old: string, value: string) {
    if (name === "src") this.src = value;
    if (name === "volume") this.volume = parseFloat(value);
    if (name === "autoplay") this.play();
  }

  // ─── Public API: src ────────────────────────────────────────────────────────
  get src() {
    return this._src;
  }
  set src(value: string) {
    this._src = value;
    this._useNative = canPlayOpusNative();

    if (this._useNative) {
      // Dùng <audio> native hoàn toàn
      this.setAttribute("native", "");
      this.nativeAudio.src = value;
      this.nativeAudio.controls = this.hasAttribute("controls");

      // Proxy sự kiện từ native sang Custom Element
      this.nativeAudio.onplay = () => this.dispatchEvent(new Event("play"));
      this.nativeAudio.onpause = () => this.dispatchEvent(new Event("pause"));
      this.nativeAudio.onended = () => this.dispatchEvent(new Event("ended"));
      this.nativeAudio.ontimeupdate = () => {
        this._currentTime = this.nativeAudio.currentTime;
        this.dispatchEvent(new Event("timeupdate"));
      };
      this.nativeAudio.onloadedmetadata = () => {
        this._duration = this.nativeAudio.duration;
        this.dispatchEvent(new Event("loadedmetadata"));
      };
    } else {
      // Ẩn native audio, dùng WASM
      this.removeAttribute("native");
      this.nativeAudio.removeAttribute("src");
      this.loadMeta();
    }
  }

  // ─── Lấy Content-Length để tính seek offset ─────────────────────────────────
  private async readDuration(): Promise<number> {
    try {
      // Lấy 8KB cuối file — đủ để chứa Ogg page cuối
      const res = await fetch(this._src, {
        headers: { Range: "bytes=-8192" },
      });

      if (!res.ok) return 0;

      const buf = new Uint8Array(await res.arrayBuffer());

      // Tìm Ogg page cuối cùng bằng magic number "OggS" = 0x4F676753
      let lastGranule = 0;
      let preSkip = 0;

      for (let i = buf.length - 4; i >= 0; i--) {
        if (
          buf[i] === 0x4f && // O
          buf[i + 1] === 0x67 && // g
          buf[i + 2] === 0x67 && // g
          buf[i + 3] === 0x53 // S
        ) {
          // Granule position nằm ở offset +6, 8 bytes (little-endian int64)
          // JavaScript không có int64 native, dùng 2 uint32
          const lo = new DataView(
            buf.buffer,
            buf.byteOffset + i + 6,
            4,
          ).getUint32(0, true);
          const hi = new DataView(
            buf.buffer,
            buf.byteOffset + i + 10,
            4,
          ).getUint32(0, true);

          // Bỏ qua nếu granule = 0xFFFFFFFFFFFFFFFF (invalid)
          if (lo === 0xffffffff && hi === 0xffffffff) continue;

          lastGranule = hi * 2 ** 32 + lo;
          break;
        }
      }

      // Đọc pre_skip từ OpusHead (bytes đầu file)
      const headRes = await fetch(this._src, {
        headers: { Range: "bytes=0-127" },
      });
      const headBuf = new Uint8Array(await headRes.arrayBuffer());

      // OpusHead bắt đầu bằng "OpusHead" ở offset 28
      // pre_skip ở offset 28+10 = 38, 2 bytes little-endian
      const opusHeadIdx = 28;
      if (
        headBuf[opusHeadIdx] === 0x4f && // O
        headBuf[opusHeadIdx + 1] === 0x70 // p
      ) {
        preSkip = new DataView(
          headBuf.buffer,
          headBuf.byteOffset + opusHeadIdx + 10,
          2,
        ).getUint16(0, true);
      }

      if (lastGranule > 0) {
        return (lastGranule - preSkip) / 48000;
      }
    } catch {}

    return 0;
  }
  private async loadMeta() {
    if (!this._src) return;

    const res = await fetch(this._src, { method: "HEAD" });
    this.totalBytes = parseInt(res.headers.get("content-length") ?? "0");

    // Ưu tiên header nếu có
    const dur =
      res.headers.get("x-duration") ?? res.headers.get("content-duration");
    if (dur) {
      this._duration = parseFloat(dur);
    } else {
      // Tự đọc granule position
      this._duration = await this.readDuration();
    }

    this.seekBar.max = String(this._duration);
    this.updateTimeLabel();
    this.dispatchEvent(new Event("loadedmetadata"));
  }

  // ─── Public API: play() ─────────────────────────────────────────────────────
  async play(seekTo?: number) {
    if (this._useNative) {
      if (seekTo !== undefined) this.nativeAudio.currentTime = seekTo;
      return this.nativeAudio.play();
    }

    // Hủy stream cũ
    this.abortCtrl?.abort();
    this.abortCtrl = new AbortController();
    const { signal } = this.abortCtrl;

    // Dừng tất cả node đang phát
    this.scheduledNodes.forEach((n) => {
      try {
        n.stop();
      } catch {}
    });
    this.scheduledNodes = [];

    // Khởi tạo AudioContext
    if (!this.audioCtx) {
      this.audioCtx = new AudioContext();
      this.gainNode = this.audioCtx.createGain();
      this.gainNode.connect(this.audioCtx.destination);
    }
    if (this.audioCtx.state === "suspended") {
      await this.audioCtx.resume();
    }

    this.seekOffset = seekTo ?? this._currentTime;
    this.playStartCtxTime = this.audioCtx.currentTime;
    this._playing = true;
    this.updatePlayIcon();
    this.startTimer();
    this.dispatchEvent(new Event("play"));

    this.setLoading(true);

    try {
      const decoder = new window["opus-decoder"].OpusDecoderWebWorker();
    //   const decoder = new Opusde
      await decoder.ready;

      // Tính byte offset theo tỉ lệ thời gian (xấp xỉ)
      let byteOffset =
        this._duration > 0 && this.totalBytes > 0
          ? Math.floor((this.seekOffset / this._duration) * this.totalBytes)
          : 0;

      let nextPlayAt = this.audioCtx!.currentTime;
      this.setLoading(false);

      while (byteOffset < this.totalBytes || this.totalBytes === 0) {
        if (signal.aborted) break;

        const end =
          this.totalBytes > 0
            ? Math.min(byteOffset + CHUNK_SIZE - 1, this.totalBytes - 1)
            : byteOffset + CHUNK_SIZE - 1;

        const res = await fetch(this._src, {
          signal,
          headers: { Range: `bytes=${byteOffset}-${end}` },
        });

        // Nếu server không hỗ trợ Range → tải toàn bộ
        if (res.status === 200 && byteOffset > 0) {
          console.warn("Server không hỗ trợ Range Request, tải toàn bộ file");
          const all = new Uint8Array(await res.arrayBuffer());
          const result = await decoder.decodeFrame(all);
          await this.scheduleBuffer(result, nextPlayAt);
          break;
        }

        const chunk = new Uint8Array(await res.arrayBuffer());
        if (chunk.length === 0) break;

        const result = await decoder.decodeFrame(chunk);
        if (result.samplesDecoded > 0) {
          nextPlayAt = await this.scheduleBuffer(result, nextPlayAt);
        }

        byteOffset += chunk.length;

        // Cập nhật totalBytes nếu chưa biết
        if (this.totalBytes === 0) {
          const cr = res.headers.get("content-range");
          if (cr) {
            const match = cr.match(/\/(\d+)$/);
            if (match) this.totalBytes = parseInt(match[1]);
          }
        }

        if (res.status !== 206) break;
      }

      decoder.free();
    } catch (e: any) {
      if (e?.name !== "AbortError") {
        console.error("[OpusAudio] Lỗi decode:", e);
        this.dispatchEvent(new ErrorEvent("error", { message: e.message }));
      }
    } finally {
      this.setLoading(false);
      if (!signal.aborted) {
        this._playing = false;
        this.updatePlayIcon();
        this.stopTimer();
        this.dispatchEvent(new Event("ended"));
      }
    }
  }

  // ─── Schedule AudioBuffer vào AudioContext ───────────────────────────────────
  private async scheduleBuffer(
    result: {
      channelData: Float32Array[];
      samplesDecoded: number;
      sampleRate: number;
    },
    nextPlayAt: number,
  ): Promise<number> {
    const { channelData, samplesDecoded, sampleRate } = result;
    const ctx = this.audioCtx!;

    const audioBuf = ctx.createBuffer(
      channelData.length,
      samplesDecoded,
      sampleRate,
    );
    channelData.forEach((ch, i) => {
      const new_ch = new Float32Array(audioBuf.length);
      audioBuf.copyToChannel(new_ch, i);
    });

    // Cập nhật duration nếu chưa có
    if (this._duration === 0) {
      // Ước tính dựa vào tỉ lệ đã decode
      // (sẽ chính xác dần khi decode thêm)
    }

    const source = ctx.createBufferSource();
    source.buffer = audioBuf;
    source.connect(this.gainNode!);

    const startAt = Math.max(
      ctx.currentTime + SCHEDULE_AHEAD * 0.1,
      nextPlayAt,
    );
    source.start(startAt);
    this.scheduledNodes.push(source);

    // Giải phóng node sau khi phát xong
    source.onended = () => {
      const idx = this.scheduledNodes.indexOf(source);
      if (idx !== -1) this.scheduledNodes.splice(idx, 1);
    };

    return startAt + audioBuf.duration;
  }

  // ─── Public API: pause() ────────────────────────────────────────────────────
  pause() {
    if (this._useNative) return this.nativeAudio.pause();

    this.abortCtrl?.abort();
    this.audioCtx?.suspend();
    this._playing = false;
    this.updatePlayIcon();
    this.stopTimer();
    this.dispatchEvent(new Event("pause"));
  }

  // ─── Public API: currentTime ────────────────────────────────────────────────
  get currentTime() {
    return this._currentTime;
  }
  set currentTime(value: number) {
    this._currentTime = value;
    if (this._useNative) {
      this.nativeAudio.currentTime = value;
    } else if (this._playing) {
      this.play(value);
    } else {
      this.seekOffset = value;
      this.updateTimeLabel();
    }
  }

  // ─── Public API: duration ───────────────────────────────────────────────────
  get duration() {
    return this._useNative ? this.nativeAudio.duration : this._duration;
  }

  // ─── Public API: volume ─────────────────────────────────────────────────────
  get volume() {
    return this._volume;
  }
  set volume(value: number) {
    this._volume = Math.max(0, Math.min(1, value));
    if (this._useNative) {
      this.nativeAudio.volume = this._volume;
    } else if (this.gainNode) {
      this.gainNode.gain.value = this._volume;
    }
    this.volumeBar.value = String(this._volume);
  }

  // ─── Public API: paused ─────────────────────────────────────────────────────
  get paused() {
    return this._useNative ? this.nativeAudio.paused : !this._playing;
  }

  // ─── canPlayType() — tương thích API HTMLMediaElement ───────────────────────
  canPlayType(type: string): "" | "maybe" | "probably" {
    if (
      type.includes("opus") ||
      type === "audio/ogg" ||
      type === "audio/webm"
    ) {
      return canPlayOpusNative() ? "probably" : "maybe"; // 'maybe' vì có WASM fallback
    }
    return "";
  }

  // ─── Timer cập nhật currentTime ─────────────────────────────────────────────
  private startTimer() {
    this.stopTimer();
    this.timerInterval = setInterval(() => {
      if (!this.audioCtx) return;
      const elapsed = this.audioCtx.currentTime - this.playStartCtxTime;
      this._currentTime = this.seekOffset + elapsed;
      this.updateTimeLabel();
      this.seekBar.value = String(this._currentTime);
      this.dispatchEvent(new Event("timeupdate"));
    }, 250);
  }

  private stopTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  // ─── UI helpers ─────────────────────────────────────────────────────────────
  private updatePlayIcon() {
    const play = this.shadow.querySelector(".icon-play") as SVGElement;
    const pause = this.shadow.querySelector(".icon-pause") as SVGElement;
    if (this._playing) {
      play.style.display = "none";
      pause.style.display = "";
    } else {
      play.style.display = "";
      pause.style.display = "none";
    }
  }

  private updateTimeLabel() {
    const cur = formatTime(this._currentTime);
    const dur = this._duration > 0 ? formatTime(this._duration) : "--:--:--";
    this.timeLabel.textContent = `${cur} / ${dur}`;
    if (this._duration > 0) {
      this.seekBar.max = String(this._duration);
    }
  }

  private setLoading(value: boolean) {
    this.loadingLabel.hidden = !value;
    this.btnPlay.disabled = value;
  }

  // ─── Cleanup ────────────────────────────────────────────────────────────────
  disconnectedCallback() {
    this.abortCtrl?.abort();
    this.stopTimer();
    this.audioCtx?.close();
    this.audioCtx = null;
  }
}

// ─── Đăng ký Custom Element ──────────────────────────────────────────────────
if (typeof window !== "undefined" && !customElements.get("opus-audio")) {
  customElements.define("opus-audio", OpusAudioElement);
}

export default OpusAudioElement;

// ─── Type augmentation cho JSX (Next.js / React) ────────────────────────────
declare global {
  interface HTMLElementTagNameMap {
    "opus-audio": OpusAudioElement;
  }
  namespace JSX {
    interface IntrinsicElements {
      "opus-audio": React.DetailedHTMLProps<
        React.HTMLAttributes<OpusAudioElement> & {
          src?: string;
          controls?: boolean;
          autoplay?: boolean;
          volume?: number;
        },
        OpusAudioElement
      >;
    }
  }
}
