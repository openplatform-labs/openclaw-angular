import { computed, effect, inject, signal, untracked } from "@angular/core";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { currentDisplaySpeechConfig } from "@ui/lib/config/config-state-model.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { GatewaySpeechPlayback, resolveSpeechTextLimit } from "@ui/lib/speech-playback.ts";
import { sameScope } from "../../../core/adapters/owner-context";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";

/** The speech of one reply. Create it in the injection context of its component. */
export class ReadAloudPlayback {
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly snapshot = storeSignal(
    this.context.gateway,
    () => this.context.gateway.snapshot,
  );
  private readonly config = storeSignal(this.context.runtimeConfig, () => this.speechConfig());

  readonly playing = signal(false);
  /** Why the last attempt failed. */
  readonly failure = signal<{ readonly error: unknown } | undefined>(undefined);
  readonly available = computed(() => {
    this.snapshot();
    this.config();
    return this.canSpeak();
  });

  private readonly playback = new GatewaySpeechPlayback();
  private generation = 0;

  constructor(
    private readonly text: () => string,
    sessionKey: () => string | undefined,
  ) {
    /** Speech belongs to this text on this connection. A short interruption does not end it. */
    const connection = computed(
      () => {
        const snapshot = this.snapshot();
        const { client } = snapshot;
        return [
          client,
          client?.recoveryScope,
          client?.offlineRecoveryRetired,
          this.context.gateway.connectionRevision,
          text(),
          sessionKey(),
          snapshot.phase === "connected" &&
            snapshot.hello !== null &&
            !canCallGatewayMethod(snapshot, "tts.speak", "operator.write"),
        ] as const;
      },
      { equal: sameScope },
    );
    effect(() => {
      connection();
      untracked(() => {
        this.stop();
        this.failure.set(undefined);
        const config = this.speechConfig();
        if (!config || !Object.hasOwn(config, "tts")) {
          void this.context.runtimeConfig
            .ensureDisplayLoaded({ background: true })
            .catch(() => undefined);
        }
      });
    });
  }

  /** Call it from the click itself: the browser allows sound only then. */
  toggle(): void {
    if (untracked(this.playing)) {
      this.stop();
      return;
    }
    const { client } = this.context.gateway.snapshot;
    if (client && this.canSpeak()) {
      this.failure.set(undefined);
      this.playing.set(true);
      void this.speak(client);
    }
  }

  stop(): void {
    this.generation += 1;
    this.playing.set(false);
    this.playback.stop();
  }

  private async speak(client: GatewayBrowserClient): Promise<void> {
    const generation = (this.generation += 1);
    const { connectionGeneration } = client;
    const isCurrent = () =>
      generation === this.generation && this.context.gateway.snapshot.client === client;
    try {
      await this.playback.speak(
        client,
        untracked(this.text),
        "tts.speak",
        () =>
          isCurrent() &&
          this.canSpeak() &&
          client.connectionGeneration === connectionGeneration,
        resolveSpeechTextLimit(this.speechConfig()),
      );
    } catch (error) {
      if (isCurrent()) {
        this.failure.set({ error });
      }
    } finally {
      if (generation === this.generation) {
        this.stop();
      }
    }
  }

  private speechConfig() {
    return currentDisplaySpeechConfig(this.context.runtimeConfig.state);
  }

  private canSpeak(): boolean {
    return (
      Boolean(asOptionalRecord(this.speechConfig())?.tts) &&
      canCallGatewayMethod(this.context.gateway.snapshot, "tts.speak", "operator.write")
    );
  }
}
