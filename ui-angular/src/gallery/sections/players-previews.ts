import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from "@angular/core";
import type { YouTubeVideo } from "@ui/lib/chat/youtube-video.ts";
import type { FileReaderDownload } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { ChatAudioPlayer } from "../../app/chat/media/players/chat-audio-player";
import { ChatVideoPlayer } from "../../app/chat/media/players/chat-video-player";
import { ReadAloud } from "../../app/chat/media/players/read-aloud";
import { ReadAloudStatus } from "../../app/chat/media/players/read-aloud-status";
import { RecordingApiKeyNotice } from "../../app/chat/media/players/recording-api-key-notice";
import { YouTubeVideoCard } from "../../app/chat/media/players/youtube-video-card";
import { ChatPdfPreview } from "../../app/chat/media/previews/chat-pdf-preview";
import { ChatSourcePreviews } from "../../app/chat/media/previews/chat-source-previews";
import { ChatSvgAttachment } from "../../app/chat/media/previews/chat-svg-attachment";
import { ChatTextAttachment } from "../../app/chat/media/previews/chat-text-attachment";
import { FileDownloadButton } from "../../app/chat/media/previews/file-download-button";
import {
  HtmlPreview,
  HtmlPreviewError,
  HtmlPreviewSourceFallback,
} from "../../app/chat/media/previews/html-preview-view";
import { APPLICATION_GATEWAY } from "../../app/core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { createCardsContext } from "../../app/shared/cards/testing/cards-context";
import { GalleryState } from "../gallery-state";

const forever = () => new Promise<never>(() => undefined);
const LONG_NAME = "Recording of the meeting about the plans for next year, second part of three";

/** Four seconds of a tone that swells and fades. */
function sound(): Uint8Array<ArrayBuffer> {
  const rate = 8_000;
  const samples = rate * 4;
  const view = new DataView(new ArrayBuffer(44 + samples));
  const text = (at: number, value: string) =>
    [...value].forEach((char, index) => view.setUint8(at + index, char.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, "data");
  view.setUint32(40, samples, true);
  for (let index = 0; index < samples; index += 1) {
    const time = index / rate;
    const loudness = Math.abs(Math.sin(time * 2.1)) * (0.4 + 0.6 * Math.abs(Math.sin(time * 9)));
    view.setUint8(44 + index, 128 + Math.round(100 * loudness * Math.sin(time * 2_000)));
  }
  return new Uint8Array(view.buffer);
}
const SOUND = sound();
const SOUND_URL = `data:audio/wav;base64,${btoa(Array.from(SOUND, (byte) => String.fromCharCode(byte)).join(""))}`;

const picture = (label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270" viewBox="0 0 480 270"><rect width="480" height="270" fill="#33485c"/><circle cx="350" cy="90" r="40" fill="#e0a458"/><path d="M0 270 150 120 260 220 330 160 480 270z" fill="#1f2d3a"/><text x="20" y="40" font-family="sans-serif" font-size="22" fill="#fff">${label}</text></svg>`;

const youTube = (id: string): YouTubeVideo => ({
  watchUrl: `https://www.youtube.com/watch?v=${id}`,
  embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
  thumbnailUrl: `data:image/svg+xml,${encodeURIComponent(picture("Thumbnail"))}`,
});

const MARKDOWN = `# Travel report

Written from the notes of **three people**. The numbers are in [the table](numbers.csv).

## What went well

- The train was on time.
- Nobody lost the keys.

> Next time earlier.

| Day | Distance |
| --- | --- |
| Monday | 420 km |
| Tuesday | 95 km |

\`\`\`ts
const distance = days.reduce((sum, day) => sum + day.distance, 0);
\`\`\`
`;
const CSV = `Rank,Request,Recommended next action\n1,188791,"Inspect the failed part, then run it again.\nReview the second one."\n2,190002,\n3,190417,Nothing to do\n`;
const PLAIN = `Notes\n  indented by two\n\nA line that is much longer than a phone is wide, so that it has to wrap somewhere in the middle of it.\n`;

/** The gateway would answer these. */
const FILES: Record<string, (() => Response | Promise<Response>) | undefined> = {
  "/media/notes.txt": () => new Response(PLAIN),
  "/media/report.md": () => new Response(MARKDOWN),
  "/media/queue.csv": () => new Response(CSV),
  "/media/page.html": () => new Response("<h1>Page</h1>\n<p>Its source.</p>\n"),
  "/media/missing.txt": () => new Response(null, { status: 404 }),
  "/media/drawing.svg": () => new Response(picture("drawing.svg")),
  "/media/broken.svg": () => new Response(null, { status: 404 }),
  "/media/brief.pdf": () => new Response("%PDF-1.7"),
  "/media/damaged.pdf": () => new Response(null, { status: 404 }),
  "/media/preparing.caf": () => new Response(null, { status: 202 }),
  "/media/preparing.avi": () => new Response(null, { status: 202 }),
  "/media/damaged.caf": () => new Response(null, { status: 500 }),
  "/media/damaged.avi": () => new Response(null, { status: 500 }),
};

function serveFiles(): () => void {
  const { fetch, IntersectionObserver, Worker } = globalThis;
  /** A picture of the whole page shows what lies below the fold. */
  globalThis.IntersectionObserver = class extends IntersectionObserver {
    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      super(callback, { ...options, rootMargin: "20000px" });
    }
  };
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (url.protocol === "data:") {
      return new Response(SOUND, { headers: { "content-type": "audio/wav" } });
    }
    return url.pathname.startsWith("/media/")
      ? (FILES[url.pathname]?.() ?? forever())
      : fetch(input, init);
  };
  /** The headless browser has no PDF reader: a page stands in for it. */
  class PdfWorker extends EventTarget {
    constructor() {
      super();
      this.answer({ type: "ready", acceptsPdfBlob: true });
    }
    postMessage(message: { type: string; generation?: number }): void {
      if (message.type === "dispose") {
        this.answer({ type: "disposed" });
        return;
      }
      const page = `<body style="margin:0;height:100vh;display:grid;place-items:center;font-family:sans-serif;background:#525659;color:#fff">The PDF reader of the browser</body>`;
      const url = URL.createObjectURL(new Blob([page], { type: "text/html" }));
      this.answer({ type: "shown", generation: message.generation, url });
    }
    terminate(): void {}
    private answer(data: unknown): void {
      queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data })));
    }
  }
  // SAFETY: the preview uses only these members.
  globalThis.Worker = PdfWorker as unknown as typeof Worker;
  return () => Object.assign(globalThis, { fetch, IntersectionObserver, Worker });
}

/** One second of a moving picture. */
async function film(): Promise<string> {
  const canvas = Object.assign(document.createElement("canvas"), { width: 480, height: 270 });
  const context = canvas.getContext("2d")!;
  const recorder = new MediaRecorder(canvas.captureStream(25), { mimeType: "video/webm" });
  const parts: Blob[] = [];
  recorder.ondataavailable = ({ data }) => parts.push(data);
  const stopped = new Promise((resolve) => (recorder.onstop = resolve));
  recorder.start();
  for (let step = 0; step < 20; step += 1) {
    context.fillStyle = "#33485c";
    context.fillRect(0, 0, 480, 270);
    context.fillStyle = "#e0a458";
    context.beginPath();
    context.arc(60 + step * 18, 135, 40, 0, Math.PI * 2);
    context.fill();
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  recorder.stop();
  await stopped;
  return URL.createObjectURL(new Blob(parts, { type: "video/webm" }));
}

const base = createCardsContext({
  methods: ["tts.speak"],
  request: (method) =>
    method === "tts.speak"
      ? Promise.reject(new Error("The speech service did not answer"))
      : method === "canvas.document.preview"
        ? Promise.reject(new Error("The gateway could not read the file"))
        : forever(),
});
const app = {
  ...base.context,
  runtimeConfig: {
    state: { configSnapshot: { runtimeConfig: { tts: { provider: "openai" } } } },
    subscribe: () => () => undefined,
    ensureDisplayLoaded: async () => undefined,
  },
};

@Component({
  selector: "gallery-players-previews",
  imports: [
    ChatAudioPlayer,
    ChatPdfPreview,
    ChatSourcePreviews,
    ChatSvgAttachment,
    ChatTextAttachment,
    ChatVideoPlayer,
    FileDownloadButton,
    GalleryState,
    HtmlPreview,
    HtmlPreviewError,
    HtmlPreviewSourceFallback,
    ReadAloud,
    ReadAloudStatus,
    RecordingApiKeyNotice,
    YouTubeVideoCard,
  ],
  providers: [
    { provide: APPLICATION_CONTEXT, useValue: app },
    { provide: APPLICATION_GATEWAY, useValue: base.gateway },
  ],
  template: `
    <gallery-state label="SVG: shown and unavailable">
      <div class="message">
        <div>
          <openclaw-chat-svg-attachment
            src="/media/drawing.svg"
            sourceIdentity="drawing"
            label="drawing.svg"
            [onOpen]="nothing"
          />
        </div>
        <div>
          <openclaw-chat-svg-attachment
            src="/media/broken.svg"
            sourceIdentity="broken"
            label="broken.svg"
            downloadHref="/media/broken.svg"
            [sizeBytes]="1200"
            [onExpand]="nothing"
          />
        </div>
      </div>
    </gallery-state>
    <gallery-state label="Audio: a file, not opened elsewhere, and a voice note">
      <div class="message">
        @for (player of audio; track player.sourceIdentity) {
          <openclaw-chat-audio-player
            [src]="player.src"
            [sourceIdentity]="player.sourceIdentity"
            [label]="player.label"
            [playback]="player.playback"
            [serverDurationMs]="player.durationMs"
            [sizeBytes]="player.sizeBytes"
            [voiceNote]="player.voiceNote ?? false"
            [onExpand]="player.opens ? nothing : undefined"
            mimeType="audio/wav"
          />
        }
      </div>
    </gallery-state>
    <gallery-state label="Audio: a recording in the bubble of its author">
      <div class="bubble">
        <openclaw-chat-audio-player
          voiceNote
          recording
          caption="Please call me back before noon, I have found the second part."
          label="clip.wav"
          sourceIdentity="recording"
          mimeType="audio/wav"
          [src]="sound"
          [serverDurationMs]="4000"
        />
      </div>
    </gallery-state>
    <gallery-state label="Video: ready, loading, being prepared and unavailable">
      <div class="message">
        @if (video(); as src) {
          <openclaw-chat-video-player
            preview
            sourceIdentity="film"
            mimeType="video/webm"
            [src]="src"
            [label]="longName + '.webm'"
            [sizeBytes]="48211"
            [onExpand]="nothing"
          />
        }
        <openclaw-chat-video-player
          preview
          src="/media/waiting.avi"
          sourceIdentity="waiting"
          label="waiting.avi"
          mimeType="video/x-msvideo"
          playback="transcode"
        />
        <openclaw-chat-video-player
          src="/media/preparing.avi"
          sourceIdentity="preparing"
          label="preparing.avi"
          mimeType="video/x-msvideo"
          playback="transcode"
        />
        <openclaw-chat-video-player
          autoplay
          src="/media/damaged.avi"
          sourceIdentity="damaged"
          label="damaged.avi"
          mimeType="video/x-msvideo"
          playback="transcode"
          [onFallbackExpand]="nothing"
        />
      </div>
    </gallery-state>
    <gallery-state label="YouTube: playable, strict, narrow and without a picture">
      <div class="message">
        <openclaw-youtube-video [video]="youTube" videoTitle="How the harbour was built" enabled />
        <openclaw-youtube-video
          [video]="youTubeStrict"
          videoTitle="How the harbour was built, in a much longer version with all interviews"
          [enabled]="false"
        />
        <div class="narrow">
          <openclaw-youtube-video [video]="youTube" videoTitle="Narrow" enabled />
        </div>
      </div>
    </gallery-state>
    <gallery-state label="Reading aloud: the button, and why it failed">
      <div class="row">
        <div class="chat-group-footer-actions">
          <app-read-aloud text="Good morning." sessionKey="agent:main:main" />
        </div>
        <app-read-aloud-status [error]="failure" sessionKey="agent:main:main" />
      </div>
      <app-recording-api-key-notice provider="openai" />
    </gallery-state>
    <gallery-state label="Sources of a reply">
      <div class="message">
        <openclaw-chat-sources [sources]="sources" [fetchFavicon]="favicon" />
      </div>
    </gallery-state>
    <gallery-state label="Downloads: ready, running, disabled, with a name">
      <div class="row">
        @for (state of downloads; track state.key) {
          <app-file-download-button
            [scopeKey]="state.key"
            [download]="download"
            [disabled]="state.disabled ?? false"
            [showLabel]="state.named ?? false"
            [buttonClass]="'download-' + state.key"
          />
        }
      </div>
    </gallery-state>
    <gallery-state label="Text files in the side panel">
      <div class="panels sidebar-panel-host--fill">
        @for (file of files; track file.name) {
          <div class="panel" [class.tall]="file.tall" [attr.data-file]="file.name">
            <div class="sidebar-attachment-preview">
              <openclaw-chat-text-attachment
                [src]="'/media/' + file.name"
                [sourceIdentity]="file.name"
                [label]="file.name"
                [mimeType]="file.mimeType"
                [sizeBytes]="file.sizeBytes"
                [onBrowseFiles]="nothing"
              />
            </div>
          </div>
        }
      </div>
    </gallery-state>
    <gallery-state label="PDF: shown, loading, unavailable, unavailable in the session">
      <div class="panels sidebar-panel-host--fill">
        @for (file of pdfs; track file.src) {
          <div class="panel">
            <div class="sidebar-attachment-preview">
              <openclaw-chat-pdf-preview
                [src]="file.src"
                [sourceIdentity]="file.src"
                [label]="file.label"
                [file]="file.file"
                [sizeBytes]="48000"
                mimeType="application/pdf"
              />
            </div>
          </div>
        }
      </div>
    </gallery-state>
    <gallery-state label="HTML: refused, no sandbox host, notices, the code is missing">
      <div class="panels">
        <div class="panel column">
          <div class="chat-html-preview"><app-html-preview [source]="page" /></div>
        </div>
        <div class="panel column">
          <app-html-preview-error unreachable message="Could not reach the sandbox host." />
        </div>
        <div class="panel">
          <app-html-preview-source-fallback [error]="failure" text="<h1>Page</h1>" />
        </div>
      </div>
    </gallery-state>
  `,
  styles: `
    .message {
      display: grid;
      gap: var(--space-3);
      max-width: 640px;
      > * {
        min-width: 0;
      }
    }
    .bubble {
      width: fit-content;
      max-width: min(100%, 420px);
      padding: 10px 14px;
      border-radius: var(--radius-lg);
      background: var(--secondary);
    }
    .narrow {
      width: 190px;
    }
    /* The footer of a message brings these along. */
    .chat-group-footer-actions {
      display: flex;
      gap: var(--space-2);
      align-items: center;
    }
    .chat-group-footer-actions ::ng-deep .chat-footer-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 24px;
      min-height: 24px;
      padding: 4px;
      border: none;
      border-radius: var(--radius-md);
      background: none;
      color: var(--muted);
      > svg {
        width: 14px;
        height: 14px;
      }
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
      align-items: center;
      margin-block-end: var(--space-3);
    }
    .panels {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
      gap: var(--space-3);
    }
    .panel {
      min-width: 0;
      height: 260px;
      overflow: auto;
      border: 1px solid var(--border);
      background: var(--bg);
    }
    .column {
      display: flex;
      flex-direction: column;
    }
    .tall {
      height: 720px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PlayersPreviewsSection {
  protected readonly longName = LONG_NAME;
  protected readonly sound = SOUND_URL;
  protected readonly nothing = () => undefined;
  protected readonly failure = new Error("The speech service did not answer");
  protected readonly video = signal("");

  protected readonly audio: readonly {
    src: string;
    sourceIdentity: string;
    label: string;
    durationMs?: number;
    sizeBytes?: number;
    playback?: "native" | "transcode";
    voiceNote?: boolean;
    opens?: boolean;
  }[] = [
    {
      src: SOUND_URL,
      sourceIdentity: "file",
      label: `${LONG_NAME}.wav`,
      durationMs: 4_000,
      sizeBytes: 32_044,
      opens: true,
    },
    {
      src: SOUND_URL,
      sourceIdentity: "note",
      label: "note.wav",
      durationMs: 4_000,
      voiceNote: true,
    },
    {
      src: "/media/preparing.caf",
      sourceIdentity: "preparing",
      label: "preparing.caf",
      playback: "transcode",
    },
    {
      src: "/media/damaged.caf",
      sourceIdentity: "damaged",
      label: "damaged.caf",
      playback: "transcode",
      sizeBytes: 2_048,
      opens: true,
    },
  ];
  protected readonly youTube = youTube("AbCdEfGhI_1");
  protected readonly youTubeStrict = {
    ...youTube("JkLmNoPqR_2"),
    thumbnailUrl: "data:image/png,x",
  };

  protected readonly sources = [
    {
      url: "https://example.com/harbour",
      title: "The harbour, its history and the people who still work there",
      domain: "example.com",
      excerpt:
        "The first quay was finished in 1842. It was extended twice before the railway came.",
      excerptKind: "page" as const,
    },
    {
      url: "https://a-very-long-name-of-a-site.example.org/x",
      title: "Quay",
      domain: "a-very-long-name-of-a-site.example.org",
      excerpt: "A quay is a structure on the shore.",
      excerptKind: "search" as const,
    },
    { url: "https://example.net", title: "Plans", domain: "example.net" },
  ];
  protected readonly favicon = async (url: string) =>
    url.includes("example.com")
      ? URL.createObjectURL(new Blob([picture("")], { type: "image/svg+xml" }))
      : null;

  protected readonly downloads: readonly { key: string; disabled?: boolean; named?: boolean }[] = [
    { key: "idle" },
    { key: "running" },
    { key: "disabled", disabled: true },
    { key: "named", named: true },
  ];
  protected readonly download = (): Promise<FileReaderDownload | null> => forever();

  protected readonly files = [
    { name: "report.md", mimeType: "text/markdown", sizeBytes: 612, tall: true },
    { name: "queue.csv", mimeType: "text/csv", sizeBytes: 154, tall: true },
    { name: "notes.txt", mimeType: "text/plain", sizeBytes: 120, tall: false },
    { name: "page.html", mimeType: "text/html", sizeBytes: 40, tall: false },
    { name: "waiting.txt", mimeType: "", sizeBytes: undefined, tall: false },
    {
      name: "missing.txt",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sizeBytes: 40,
      tall: false,
    },
  ];
  protected readonly pdfs = [
    { src: "/media/brief.pdf", label: "brief.pdf", file: undefined },
    { src: "/media/waiting.pdf", label: "waiting.pdf", file: undefined },
    { src: "/media/damaged.pdf", label: "damaged.pdf", file: undefined },
    {
      src: "",
      label: "session.pdf",
      file: { path: "session.pdf", download: () => Promise.reject(new Error("refused")) },
    },
  ];
  protected readonly page = {
    html: "<h1>Page</h1>",
    sourceIdentity: "page",
    title: "Page",
    embedSandboxMode: "scripts" as const,
  };

  constructor() {
    const stop = serveFiles();
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(stop);
    void film().then((url) => this.video.set(url));
  }
}

export default PlayersPreviewsSection;
