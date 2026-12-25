import { signal, untracked } from "@angular/core";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatUiError, UserFacingError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";

registerEnglishCatalog(registerSettingsEnglish);

const TYPING_MS = 400;

type Gateway = ApplicationContext["gateway"];
type GatewayClient = NonNullable<Gateway["snapshot"]["client"]>;

export type WakeWordsDraft =
  | {
      readonly kind: "ready";
      readonly text: string;
      readonly phase: "saved" | "pending" | "saving";
    }
  | {
      readonly kind: "ready";
      readonly text: string;
      readonly phase: "failed";
      readonly error: string;
    };

export type WakeWordsState =
  | { readonly kind: "loading" }
  | { readonly kind: "load-failed"; readonly error: string; readonly retrying: boolean }
  | { readonly kind: "unavailable" }
  | WakeWordsDraft;

type Connection = {
  readonly gatewayUrl: string;
  readonly client: GatewayClient | null;
  readonly connected: boolean;
};

type Write = {
  readonly connection: Connection;
  text: string;
  /** What has to be sent after the request that runs now. */
  next: string | null;
};

type Reply = { readonly triggers: readonly string[] };

const owners = new WeakMap<Gateway, WakeWords>();

/** The wake words of a gateway. Their draft outlives the page and a lost connection. */
export function wakeWordsOf(gateway: Gateway): WakeWords {
  let owner = owners.get(gateway);
  if (!owner) {
    owner = new WakeWords(gateway);
    owners.set(gateway, owner);
  }
  return owner;
}

function connectionOf(gateway: Gateway): Connection {
  const { client, hello, phase } = gateway.snapshot;
  return {
    gatewayUrl: gateway.connection.gatewayUrl,
    client,
    connected: phase === "connected" && hasOperatorReadAccess(hello?.auth ?? null),
  };
}

/** The reason that the gateway gave. Other errors have no text for people. */
function failureText(error: unknown, withReason: string, without: string): string {
  const reason = error instanceof GatewayRequestError ? error.message : "";
  return reason ? formatUiError(new UserFacingError(t(withReason, { error: reason }))) : t(without);
}

export class WakeWords {
  private readonly current = signal<WakeWordsState>({ kind: "unavailable" });
  private readonly writing = signal(false);
  private readonly online = signal(false);

  readonly state = this.current.asReadonly();
  /** From the first key until the words are stored or refused. */
  readonly saving = this.writing.asReadonly();
  readonly connected = this.online.asReadonly();

  private connection: Connection | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private write: Write | null = null;
  private reading: object | null = null;
  private readonly editors = new Set<object>();

  constructor(private readonly gateway: Gateway) {
    // For as long as the gateway exists, so that a draft follows its connection.
    gateway.subscribe(() => this.sync());
  }

  /** Reads the words for an editor on the page. Returns what ends its interest. */
  open(): () => void {
    const editor = {};
    this.editors.add(editor);
    this.sync();
    const { connection, now } = this;
    if (connection?.connected && (now.kind !== "ready" || now.phase === "saved")) {
      this.load(connection, { kind: "loading" });
    }
    return () => {
      this.editors.delete(editor);
      this.flush();
    };
  }

  edit(text: string): void {
    if (this.now.kind !== "ready") {
      return;
    }
    this.writing.set(true);
    this.current.set({ kind: "ready", text, phase: "pending" });
    const { write } = this;
    if (write?.connection === this.connection && write.next !== null) {
      write.next = text === write.text ? null : text;
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.save();
    }, TYPING_MS);
  }

  /** Reads again after a failure. */
  reload(): void {
    const { connection, now } = this;
    if (connection && now.kind === "load-failed") {
      this.load(connection, { ...now, retrying: true });
    }
  }

  /** Sends words again that were not stored. */
  retry(): void {
    const { now } = this;
    if (this.connection?.connected && now.kind === "ready" && now.phase === "failed") {
      this.writing.set(true);
      void this.save();
    }
  }

  private get now(): WakeWordsState {
    return untracked(this.current);
  }

  private flush(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
      void this.save();
    }
  }

  private sync(): void {
    const next = connectionOf(this.gateway);
    const previous = this.connection;
    if (
      previous?.gatewayUrl === next.gatewayUrl &&
      previous.client === next.client &&
      previous.connected === next.connected
    ) {
      return;
    }
    clearTimeout(this.timer);
    this.timer = undefined;
    const interrupted = this.write;
    if (interrupted) {
      interrupted.next = null;
      this.write = null;
    }
    const { now } = this;
    const draft =
      previous?.gatewayUrl === next.gatewayUrl && now.kind === "ready" && now.phase !== "saved"
        ? now
        : null;
    this.connection = next;
    this.reading = null;
    this.online.set(next.connected);
    this.writing.set(false);
    if (draft) {
      this.current.set({
        kind: "ready",
        text: draft.text,
        phase: "failed",
        error:
          draft.phase === "failed"
            ? draft.error
            : interrupted?.text === draft.text
              ? t("configPage.deviceTalk.triggerWordsSaveFailed")
              : t("configPage.deviceTalk.triggerWordsDisconnected"),
      });
      return;
    }
    this.current.set({ kind: "unavailable" });
    if (this.editors.size > 0) {
      this.load(next, { kind: "loading" });
    }
  }

  private load(connection: Connection, shown: WakeWordsState): void {
    const { client, connected } = connection;
    if (client && connected && !this.reading) {
      this.current.set(shown);
      void this.read(client);
    }
  }

  private async read(client: GatewayClient): Promise<void> {
    const reading = {};
    this.reading = reading;
    let result: WakeWordsState;
    try {
      const { triggers } = await client.request<Reply>("voicewake.get", {});
      result = { kind: "ready", text: triggers.join("\n"), phase: "saved" };
    } catch (error) {
      result = {
        kind: "load-failed",
        error: failureText(
          error,
          "configPage.deviceTalk.triggerWordsLoadError",
          "configPage.deviceTalk.triggerWordsLoadFailed",
        ),
        retrying: false,
      };
    }
    // Another connection clears it, and then this answer belongs to nobody.
    if (this.reading === reading) {
      this.reading = null;
      this.current.set(result);
    }
  }

  /** One request at a time. Words typed meanwhile follow it. */
  private async save(): Promise<void> {
    const { connection, now } = this;
    if (now.kind !== "ready" || now.phase === "saved") {
      return;
    }
    if (!connection?.client || !connection.connected) {
      this.fail(now.text, t("configPage.deviceTalk.triggerWordsDisconnected"));
      return;
    }
    if (this.write?.connection === connection) {
      this.write.next = now.text === this.write.text ? null : now.text;
      return;
    }
    const write: Write = { connection, text: now.text, next: now.text };
    this.write = write;
    let failure: string | undefined;
    while (write.next !== null) {
      write.text = write.next;
      write.next = null;
      if (this.draftOf(write) === write.text) {
        this.current.set({ kind: "ready", text: write.text, phase: "saving" });
      }
      failure = await this.send(connection.client, write);
    }
    if (this.write !== write) {
      return;
    }
    this.write = null;
    const { now: last } = this;
    if (last.kind !== "ready" || (last.phase !== "saved" && last.text !== write.text)) {
      return;
    }
    if (failure === undefined) {
      this.writing.set(false);
      return;
    }
    this.fail(last.text, failure);
    if (this.editors.size > 0) {
      showToast({ severity: "error", message: failure });
    }
  }

  /** Resolves to the reason when the gateway did not store the words. */
  private async send(client: GatewayClient, write: Write): Promise<string | undefined> {
    try {
      const { triggers } = await client.request<Reply>("voicewake.set", {
        triggers: write.text.split("\n"),
      });
      if (this.draftOf(write) === write.text) {
        this.current.set({ kind: "ready", text: triggers.join("\n"), phase: "saved" });
      }
      return undefined;
    } catch (error) {
      const text = this.draftOf(write);
      if (text !== undefined) {
        this.current.set({ kind: "ready", text, phase: "pending" });
      }
      return failureText(
        error,
        "configPage.deviceTalk.triggerWordsError",
        "configPage.deviceTalk.triggerWordsSaveFailed",
      );
    }
  }

  /** The words in the editor, as long as the write belongs to the connection. */
  private draftOf(write: Write): string | undefined {
    const { now } = this;
    return this.connection === write.connection && now.kind === "ready" ? now.text : undefined;
  }

  private fail(text: string, error: string): void {
    this.writing.set(false);
    this.current.set({ kind: "ready", text, phase: "failed", error });
  }
}
