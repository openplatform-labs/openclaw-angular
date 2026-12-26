import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  type OnChanges,
  type OnInit,
  signal,
  type SimpleChanges,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import type {
  ControlUiSurface,
  ControlUiSurfaceProps,
  ControlUiView,
  ControlUiViewContext,
} from "@openclaw-src/plugin-sdk/control-ui.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import type { ControlUiRegistration } from "@ui/plugins/control-ui-capability.ts";
import { scopeControlUiHost } from "@ui/plugins/control-ui-scope.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { registerBoardForPlugins } from "../../board/plugin/registration";
import { Button } from "../../ui/button";
import { InlineAlert } from "../../ui/inline-alert";
import { loadPluginStyles } from "../styles/plugin-styles";
import { layoutlessContainer } from "./container";
import { PLUGIN_VIEW_TAG, PluginViewElement } from "./plugin-view.element";

registerEnglishCatalog(registerPluginManagementEnglish);
registerBoardForPlugins();

export type PluginViewKind =
  "pages" | "panels" | "accessories" | "widgets" | "inlineViews" | "noticeViews" | "replacements";

/** Shows our own content in a container of a plugin until it is disposed. */
export type PluginDefaultMount = (target: HTMLElement) => () => void;

type Registration = ControlUiRegistration<{ mount: ControlUiView<unknown> }>;
type SessionProps = { sessionKey?: string; agentId?: string; toolCallId?: string };

const ENDED = "This plugin UI view has ended.";

/**
 * Shows what a native plugin registered:
 *
 *     <openclaw-plugin-view kind="panels" [contributionKey]="key" [props]="{ sessionKey, agentId }" />
 *
 * The plugin brings its own framework and draws into a container that is new for every mount. A
 * view ends as soon as its session, its registration or the element goes: from then on every call
 * into the application fails. When a view fails, its error and our own content take its place.
 */
@Component({
  selector: "openclaw-plugin-view",
  imports: [Button, InlineAlert, TranslatePipe],
  template: `
    @if (error(); as message) {
      <app-inline-alert tone="danger" class="plugin-view-error">
        {{ message }}
        <button data-alert-action appButton kind="secondary" size="sm" (click)="retry()">
          {{ "pluginUi.retryView" | t }}
        </button>
      </app-inline-alert>
    }
  `,
  styles: `
    openclaw-plugin-view {
      display: contents;
    }

    /* Above the fade at the top of a transcript. */
    .plugin-view-error {
      position: relative;
      z-index: 3;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginView implements OnChanges, OnInit {
  readonly kind = input<PluginViewKind>("replacements");
  /** `<plugin>/<id>` of the registration. A replacement goes by its surface instead. */
  readonly contributionKey = input("");
  readonly surface = input<ControlUiSurface>("workspace");
  readonly props = input<unknown>({});
  readonly mountDefaultView = input<PluginDefaultMount>();
  /** Our controls that a replacement keeps beside it, unless it shows our own content. */
  readonly mountReplacementCompanion = input<PluginDefaultMount>();
  /** False while the view is kept, but not on screen. */
  readonly presented = input(true);

  private readonly context = inject(APPLICATION_CONTEXT, { optional: true });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly error = signal("");

  private registration: Registration | undefined;
  /** Ends what the mounted view may do. */
  private mountAbort: AbortController | undefined;
  /** Ends when the view leaves the page, which can be a moment later. */
  private mountRemoval: AbortController | undefined;
  private viewContext: ControlUiViewContext<unknown> | undefined;
  private handle: ReturnType<ControlUiView<unknown>> = undefined;
  private readonly defaults = new Map<HTMLElement, () => void>();
  private root: HTMLElement | undefined;
  private fallback: OwnContent | undefined;
  private companion: OwnContent | undefined;
  private stopRuntime: (() => void) | undefined;
  private composerGeneration = 0;
  private ownerChanged = false;
  private initialized = false;
  private queued = false;
  private active = false;
  private disposed = false;

  constructor() {
    const { host } = this;
    if (!(host instanceof PluginViewElement)) {
      throw new Error(`A plugin view needs the element "${PLUGIN_VIEW_TAG}".`);
    }
    host.controller = {
      connect: () => untracked(() => this.connect()),
      disconnect: () => queueMicrotask(() => this.disconnect()),
      focus: (options) => untracked(() => this.focusView(options)),
    };
    inject(DestroyRef).onDestroy(() => {
      host.controller = undefined;
      this.disposed = true;
      untracked(() => this.end());
    });
  }

  ngOnChanges(changes: SimpleChanges<PluginView>): void {
    if (!this.initialized) {
      return;
    }
    if (changes.presented) {
      this.composerGeneration += 1;
    }
    if (
      changes.kind ||
      changes.contributionKey ||
      changes.surface ||
      (changes.props && this.isOtherOwner(changes.props.previousValue, changes.props.currentValue))
    ) {
      this.retire();
    }
    this.schedule();
  }

  ngOnInit(): void {
    this.initialized = true;
    this.connect();
  }

  protected retry(): void {
    const hadFocus = this.host.contains(document.activeElement);
    this.error.set("");
    this.sync();
    if (hadFocus) {
      this.host.focus({ preventScroll: true });
    }
  }

  private connect(): void {
    if (!this.initialized || this.active || this.disposed || !this.host.isConnected) {
      return;
    }
    this.active = true;
    this.registration = this.resolve();
    this.stopRuntime = this.context?.plugins.subscribe(() => {
      if (this.isRetired(this.resolve())) {
        this.retire();
      }
      this.schedule();
    });
    // After the rendering: a plugin may change the state of the application while it mounts.
    this.schedule();
  }

  /** Moving the element disconnects it as well, but only for a moment. */
  private disconnect(): void {
    if (!this.host.isConnected && !this.disposed) {
      untracked(() => {
        this.end();
        this.error.set("");
      });
    }
  }

  private end(): void {
    this.active = false;
    this.stopRuntime?.();
    this.stopRuntime = undefined;
    this.unmount();
    this.setFallback(undefined);
    this.setCompanion(undefined);
  }

  private schedule(): void {
    if (this.queued || !this.active) {
      return;
    }
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      untracked(() => this.sync());
    });
  }

  private retire(): void {
    this.ownerChanged = true;
    this.mountAbort?.abort();
  }

  private resolve(): Registration | undefined {
    const runtime = this.context?.plugins;
    return untracked(() => {
      const kind = this.kind();
      const entry =
        kind === "replacements"
          ? runtime?.selectedReplacement(this.surface())
          : runtime
              ?.registrations(kind)
              .find((candidate) => candidate.key === this.contributionKey());
      // SAFETY: whoever renders the view pairs a kind and surface with the SDK props of that pair.
      return entry as Registration | undefined;
    });
  }

  private isRetired(next: Registration | undefined): boolean {
    return this.registration?.value !== next?.value || this.registration?.signal !== next?.signal;
  }

  private isOtherOwner(before: unknown, after: unknown): boolean {
    // SAFETY: every view that belongs to a session names it in these props. Pages may omit them.
    const previous = before as SessionProps | undefined;
    const next = after as SessionProps | undefined;
    return (
      previous?.sessionKey !== next?.sessionKey ||
      previous?.agentId !== next?.agentId ||
      (this.kind() === "inlineViews" && previous?.toolCallId !== next?.toolCallId)
    );
  }

  private sync(): void {
    if (!this.active || !this.host.isConnected) {
      return;
    }
    const next = this.resolve();
    if (this.isRetired(next) || this.ownerChanged) {
      this.ownerChanged = false;
      this.unmount();
      this.registration = next;
      this.error.set("");
    }
    if (!this.registration || this.error()) {
      this.setCompanion(undefined);
      this.setFallback(this.mountDefaultView());
      return;
    }
    this.setFallback(undefined);
    if (this.root) {
      this.update();
    } else {
      this.mount();
    }
    this.updateCompanion();
  }

  private mount(): void {
    const { registration } = this;
    if (!registration || registration.signal.aborted) {
      return;
    }
    loadPluginStyles();
    const root = layoutlessContainer();
    root.dataset["pluginViewRoot"] = "";
    this.root = root;
    this.host.append(root);
    const abort = new AbortController();
    this.mountAbort = abort;
    const ended = () => {
      this.unmount();
      this.schedule();
    };
    // Also for a view that has been retired: when its plugin goes too, a drawing that the plugin has
    // queued must not find the ended host any more.
    const removal = new AbortController();
    this.mountRemoval = removal;
    listen(registration.signal, "abort", ended, { once: true, signal: removal.signal });
    try {
      this.viewContext = {
        reportError: (failure) => {
          if (
            this.mountAbort === abort &&
            !abort.signal.aborted &&
            this.host.isConnected &&
            !this.disposed
          ) {
            untracked(() => this.fail(failure));
          }
        },
        host: scopeControlUiHost(registration.host, abort.signal, () => this.host.isConnected),
        signal: abort.signal,
        props: this.scopedProps(abort.signal),
        presented: this.presented(),
        mountDefault: (target) => untracked(() => this.mountDefault(target, abort.signal)),
      };
      const mounted = registration.value.mount(root, this.viewContext);
      if (abort.signal.aborted) {
        mounted?.dispose?.();
      } else {
        this.handle = mounted;
      }
    } catch (failure) {
      this.fail(failure);
    }
  }

  private mountDefault(target: HTMLElement, signal: AbortSignal): () => void {
    if (!this.host.isConnected || signal.aborted) {
      throw new Error(ENDED);
    }
    this.defaults.get(target)?.();
    const dispose = this.mountDefaultView()?.(target) ?? (() => {});
    this.defaults.set(target, dispose);
    this.setCompanion(undefined);
    return () => {
      if (this.defaults.get(target) === dispose) {
        this.defaults.delete(target);
        untracked(dispose);
        this.schedule();
      }
    };
  }

  private update(): void {
    if (!this.mountAbort || !this.viewContext) {
      return;
    }
    try {
      this.viewContext = {
        ...this.viewContext,
        props: this.scopedProps(this.mountAbort.signal),
        presented: this.presented(),
      };
      this.handle?.update?.(this.viewContext);
    } catch (failure) {
      this.fail(failure);
    }
  }

  private unmount(): void {
    this.mountAbort?.abort();
    this.mountAbort = undefined;
    this.mountRemoval?.abort();
    this.mountRemoval = undefined;
    this.viewContext = undefined;
    const { handle, root } = this;
    this.handle = undefined;
    this.root = undefined;
    try {
      handle?.dispose?.();
    } catch (failure) {
      this.context?.plugins.reportError(this.registration?.pluginId ?? "host", failure);
    }
    const defaults = [...this.defaults.values()];
    this.defaults.clear();
    defaults.forEach((dispose) => dispose());
    root?.remove();
  }

  private fail(failure: unknown): void {
    const { registration } = this;
    const pluginId = registration?.pluginId ?? "host";
    this.unmount();
    this.error.set(formatUiError(failure));
    if (this.kind() === "pages" && registration) {
      this.context?.plugins.reportError(pluginId, failure, registration.signal);
    } else {
      this.context?.plugins.reportError(pluginId, failure);
    }
    this.schedule();
  }

  private scopedProps(signal: AbortSignal): unknown {
    if (this.kind() !== "replacements" || this.surface() !== "composer") {
      return structuredClone(this.props());
    }
    // SAFETY: whoever renders the composer surface passes the SDK props of the composer.
    const value = this.props() as ControlUiSurfaceProps["composer"];
    const generation = this.composerGeneration;
    const { registration } = this;
    const check = () => {
      if (
        this.disposed ||
        !this.host.isConnected ||
        !untracked(this.presented) ||
        generation !== this.composerGeneration ||
        signal.aborted ||
        registration?.signal.aborted
      ) {
        throw new Error(ENDED);
      }
    };
    return {
      ...value,
      setDraft: (text: string) => {
        check();
        value.setDraft(text);
      },
      send: async () => {
        check();
        const result = await value.send();
        check();
        return result;
      },
      abort: value.abort
        ? () => {
            check();
            value.abort?.();
          }
        : undefined,
    };
  }

  private updateCompanion(): void {
    const shown = this.root !== undefined && this.defaults.size === 0;
    this.setCompanion(shown ? this.mountReplacementCompanion() : undefined);
  }

  private setFallback(mount: PluginDefaultMount | undefined): void {
    this.fallback = this.replaceContent(this.fallback, mount);
  }

  private setCompanion(mount: PluginDefaultMount | undefined): void {
    this.companion = this.replaceContent(this.companion, mount);
  }

  private replaceContent(
    content: OwnContent | undefined,
    mount: PluginDefaultMount | undefined,
  ): OwnContent | undefined {
    if (content?.mount === mount) {
      return content;
    }
    content?.dispose();
    content?.container.remove();
    if (!mount) {
      return undefined;
    }
    const container = layoutlessContainer();
    this.host.insertBefore(container, this.root ?? null);
    return { mount, container, dispose: mount(container) };
  }

  private focusView(options?: FocusOptions): boolean {
    if (this.handle?.focus) {
      this.handle.focus();
      return true;
    }
    const field = this.host.querySelector<HTMLElement>("textarea, input, [contenteditable=true]");
    field?.focus(options);
    return field !== null;
  }
}

type OwnContent = {
  readonly mount: PluginDefaultMount;
  readonly container: HTMLElement;
  readonly dispose: () => void;
};

declare global {
  interface HTMLElementTagNameMap {
    [PLUGIN_VIEW_TAG]: PluginViewElement;
  }
}
