import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { ignoreOptionalImportFailure } from "@ui/app/stale-chunk-reload.ts";
import type { RealtimeTalkLevelSignal } from "@ui/pages/chat/talk/level.ts";
import type {
  createMicrophoneMeter,
  MicrophoneMeterStatus,
} from "@ui/pages/chat/talk/microphone-meter.ts";
import type { RealtimeTalkStatus } from "@ui/pages/chat/talk/session.ts";
import { createMediaQuerySource } from "../../../shared/content/platform";

type MeterPhase = {
  readonly status: MicrophoneMeterStatus;
  readonly source: RealtimeTalkLevelSignal | undefined;
};

/** Draws one phase of the meter on a canvas of its own. */
class MeterCanvas {
  private readonly canvas: HTMLCanvasElement;
  private meter: ReturnType<typeof createMicrophoneMeter> | undefined;
  /** The loudest level while the code of the meter loads. */
  private pendingPeak: number | undefined;
  private disposed = false;
  private readonly stop: (() => void) | undefined;

  constructor(
    private readonly host: HTMLElement,
    private readonly phase: MeterPhase,
    private readonly reducedMotion: ReturnType<typeof createMediaQuerySource>,
  ) {
    this.canvas = host.ownerDocument.createElement("canvas");
    this.canvas.className = "agent-chat__voice-activity-canvas";
    this.canvas.ariaHidden = "true";
    host.append(this.canvas);
    if (phase.source) {
      this.stop = phase.source.subscribe((level) => this.setLevel(level));
    } else {
      this.setLevel(0);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stop?.();
    this.meter?.dispose();
    this.canvas.remove();
  }

  private setLevel(level: number): void {
    const { dataset } = this.host;
    const value = String(level);
    if (dataset["level"] !== value) {
      dataset["level"] = value;
    }
    if (this.meter) {
      this.meter.setLevel(level);
    } else if (this.pendingPeak !== undefined) {
      this.pendingPeak = Math.max(this.pendingPeak, level);
    } else if (this.phase.status === "thinking" || level > 0) {
      this.pendingPeak = level;
      this.start(this.phase).catch(ignoreOptionalImportFailure);
    }
  }

  private async start({ status, source }: MeterPhase): Promise<void> {
    const initial = source?.value ?? 0;
    const { createMicrophoneMeter } = await import("@ui/pages/chat/talk/microphone-meter.ts");
    if (this.disposed) {
      return;
    }
    const meter = createMicrophoneMeter(this.host, this.canvas, status, this.reducedMotion);
    this.meter = meter;
    meter.setLevel(initial);
    const latest = source?.value ?? 0;
    if (this.pendingPeak !== undefined && this.pendingPeak > latest) {
      meter.setLevel(this.pendingPeak);
    }
    meter.setLevel(latest);
  }
}

/**
 * Moves with the voice of the user. The meter itself is loaded with the first sound; until then,
 * and with reduced motion, the style sheet draws a line of dots.
 *
 * Port of MicrophoneActivity in ui/src/pages/chat/components/chat-voice-activity.tsx.
 */
@Component({
  selector: "openclaw-microphone-activity",
  template: "",
  styleUrl: "./styles/voice-activity.css",
  // The buttons and the status of a dictation size it by its class.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "agent-chat__voice-activity",
    "aria-hidden": "true",
    "data-level": "0",
    "data-source": "microphone",
    "[attr.data-status]": "phase().status",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MicrophoneActivity {
  readonly status = input<RealtimeTalkStatus>();
  readonly inputLevel = input<RealtimeTalkLevelSignal>();

  protected readonly phase = computed(
    (): MeterPhase => {
      const status = this.status();
      return {
        status: status === "connecting" || status === "thinking" ? status : "listening",
        source: this.inputLevel(),
      };
    },
    {
      equal: (previous, next) => previous.status === next.status && previous.source === next.source,
    },
  );

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const reducedMotion = createMediaQuerySource("(prefers-reduced-motion: reduce)");
    effect((onCleanup) => {
      const phase = this.phase();
      if (phase.status !== "connecting") {
        const canvas = untracked(() => new MeterCanvas(host, phase, reducedMotion));
        onCleanup(() => canvas.dispose());
      }
    });
  }
}
