/**
 * VideoScrubber maps a normalised progress value (0–1) to a frame of a paused,
 * muted video and drives the element's currentTime without ever stacking
 * seeks:
 *
 *  - only the most recent target is kept (request coalescing);
 *  - a new seek is issued only after the previous one reports `seeked`;
 *  - progress 0 → first frame, progress 1 → duration minus one frame;
 *  - no React state is touched; callers update the DOM directly.
 *
 * The file is fetched whole into a Blob URL where possible so that seeks are
 * bounded by decode time rather than network range requests. If that fails,
 * the element falls back to streaming the original URL.
 */

export type ScrubberStatus = "idle" | "loading" | "ready" | "error";

export interface ScrubberOptions {
  src: string;
  fps?: number;
  /** Called once when the first scrubbed frame has been decoded and presented. */
  onFirstFrame?: () => void;
  onStatus?: (status: ScrubberStatus) => void;
  /** Called after each completed seek with the frame index now on screen. */
  onFrame?: (frame: number, totalFrames: number) => void;
}

/** Abort a seek that never reports `seeked` (decoder stall, tab throttling). */
const SEEK_TIMEOUT_MS = 1200;

/** Optional QA hook: when a test harness defines this array, seek durations (ms) are appended. */
declare global {
  interface Window {
    __noerSeekLog?: { src: string; ms: number; frame: number }[];
  }
}

type FrameCallbackVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: () => void) => number;
};

export class VideoScrubber {
  private readonly video: FrameCallbackVideo;
  private readonly opts: Required<Pick<ScrubberOptions, "fps">> & ScrubberOptions;

  private status: ScrubberStatus = "idle";
  private totalFrames = 0;
  private targetFrame = 0;
  /** Last requested progress; resolved to a frame once the duration is known. */
  private targetProgress = 0;
  private shownFrame = -1;
  private pendingFrame = -1;
  private seeking = false;
  private seekTimer: ReturnType<typeof setTimeout> | null = null;
  private seekStartedAt = 0;
  private firstFrameShown = false;
  private objectUrl: string | null = null;
  private abort: AbortController | null = null;
  private destroyed = false;

  constructor(video: HTMLVideoElement, options: ScrubberOptions) {
    this.video = video as FrameCallbackVideo;
    this.opts = { fps: 24, ...options };

    // Defensive: the main films must never autoplay or make sound.
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.autoplay = false;
    video.loop = false;
    video.pause();

    video.addEventListener("loadedmetadata", this.handleMetadata);
    video.addEventListener("seeked", this.handleSeeked);
    video.addEventListener("error", this.handleError);
  }

  get state(): ScrubberStatus {
    return this.status;
  }

  /** Begin loading the film. Safe to call repeatedly. */
  load(): void {
    if (this.destroyed || this.status !== "idle") return;
    this.setStatus("loading");

    const { src } = this.opts;
    if (typeof fetch !== "function" || typeof URL.createObjectURL !== "function") {
      this.assignSource(src);
      return;
    }

    this.abort = new AbortController();
    fetch(src, { signal: this.abort.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.blob();
      })
      .then((blob) => {
        if (this.destroyed) return;
        this.objectUrl = URL.createObjectURL(blob);
        this.assignSource(this.objectUrl);
      })
      .catch((error: unknown) => {
        if (this.destroyed || (error instanceof DOMException && error.name === "AbortError")) return;
        // Network-level failure for the blob path: let the media element try
        // directly (it may succeed with range requests, or report an error).
        this.assignSource(src);
      });
  }

  /** Request the frame for a progress value between 0 and 1. */
  setProgress(progress: number): void {
    this.targetProgress = Math.min(1, Math.max(0, progress));
    this.resolveTarget();
    this.pump();
  }

  /**
   * Release the decoded film and its Blob URL but keep the instance usable:
   * a later load() fetches it again (normally from the HTTP cache). Used to
   * bound memory on phones, where only the active and adjacent films stay
   * resident. Aborts an in-flight download.
   */
  unload(): void {
    if (this.destroyed || this.status === "idle") return;
    this.abort?.abort();
    this.abort = null;
    if (this.seekTimer) clearTimeout(this.seekTimer);
    this.seekTimer = null;
    const v = this.video;
    v.pause();
    v.removeAttribute("src");
    v.load();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
    this.totalFrames = 0;
    this.shownFrame = -1;
    this.pendingFrame = -1;
    this.seeking = false;
    this.firstFrameShown = false;
    this.setStatus("idle");
  }

  destroy(): void {
    this.destroyed = true;
    this.abort?.abort();
    if (this.seekTimer) clearTimeout(this.seekTimer);
    const v = this.video;
    v.removeEventListener("loadedmetadata", this.handleMetadata);
    v.removeEventListener("seeked", this.handleSeeked);
    v.removeEventListener("error", this.handleError);
    v.pause();
    v.removeAttribute("src");
    v.load();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
  }

  private assignSource(url: string) {
    const v = this.video;
    v.preload = "auto";
    v.src = url;
    v.load();
  }

  // Progress requested before metadata (a jump, a rotation, a reload
  // mid-chapter) must not collapse to frame 0 while totalFrames is unknown.
  private resolveTarget() {
    this.targetFrame = this.totalFrames ? Math.round(this.targetProgress * (this.totalFrames - 1)) : 0;
  }

  private setStatus(status: ScrubberStatus) {
    if (this.status === status) return;
    this.status = status;
    this.opts.onStatus?.(status);
  }

  private handleMetadata = () => {
    const duration = this.video.duration;
    if (!Number.isFinite(duration) || duration <= 0) {
      this.handleError();
      return;
    }
    this.totalFrames = Math.max(1, Math.round(duration * this.opts.fps));
    this.resolveTarget();
    this.setStatus("ready");
    this.pump();
  };

  private handleError = () => {
    if (this.destroyed || this.status === "idle") return;
    this.setStatus("error");
  };

  private frameToTime(frame: number) {
    // Seeking exactly to a frame boundary can resolve to the previous frame
    // on some decoders; aim a hair inside the frame instead. The last frame
    // maps to (duration − one frame), never to the very end of the file.
    const t = frame / this.opts.fps + 0.001;
    const max = this.video.duration - 1 / this.opts.fps + 0.001;
    return Math.min(t, max);
  }

  private pump() {
    if (this.destroyed || this.status !== "ready" || this.seeking) return;
    if (this.targetFrame === this.shownFrame) return;
    const v = this.video;
    if (v.seekable.length === 0) return;

    this.seeking = true;
    this.pendingFrame = this.targetFrame;
    this.seekStartedAt = performance.now();
    v.currentTime = this.frameToTime(this.pendingFrame);

    if (this.seekTimer) clearTimeout(this.seekTimer);
    this.seekTimer = setTimeout(() => {
      // Seek never resolved: release the lock so the latest target can retry.
      this.seeking = false;
      this.pump();
    }, SEEK_TIMEOUT_MS);
  }

  private handleSeeked = () => {
    if (this.seekTimer) clearTimeout(this.seekTimer);
    this.seekTimer = null;
    this.seeking = false;
    this.shownFrame = this.pendingFrame;
    window.__noerSeekLog?.push({ src: this.opts.src, ms: performance.now() - this.seekStartedAt, frame: this.shownFrame });
    this.opts.onFrame?.(this.shownFrame, this.totalFrames);

    if (!this.firstFrameShown) {
      this.firstFrameShown = true;
      let revealed = false;
      const reveal = () => {
        if (revealed || this.destroyed) return;
        revealed = true;
        this.opts.onFirstFrame?.();
      };
      // Wait until the decoded frame is actually composited before hiding the poster.
      if (typeof this.video.requestVideoFrameCallback === "function") {
        this.video.requestVideoFrameCallback(reveal);
        // rVFC does not fire for paused, hidden or throttled elements in every
        // browser; fall back after two animation frames.
        requestAnimationFrame(() => requestAnimationFrame(reveal));
      } else {
        requestAnimationFrame(() => requestAnimationFrame(reveal));
      }
    }

    this.pump();
  };
}
