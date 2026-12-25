import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import type { CanvasDocumentViewResult } from "@openclaw/gateway-protocol";
import type { WidgetInspectionListener } from "@ui/components/canvas-widget-inspection.ts";
import { createCanvasWidget } from "@ui/components/canvas-widget-view-owner.ts";
import type { CanvasWidgetViewProps } from "@ui/components/canvas-widget-view.types.ts";
import { resolveSandboxHostUrl } from "@ui/components/sandbox-host.ts";
import { registerBoardEnglish } from "@ui/i18n/locales/en-board.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { createResizeObserver } from "../../../../../core/adapters/observers";
import { sameScope } from "../../../../../core/adapters/owner-context";
import { TranslatePipe } from "../../../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../../../core/runtime/application-context.token";
import { storeSignal } from "../../../../../core/state/store-signal";
import { createDocumentVisibility } from "../../../../../shared/content/platform";
import { Button } from "../../../../../shared/ui/button";

registerEnglishCatalog(registerBoardEnglish);

const DEFAULT_HEIGHT = 420;

/** What the element of a widget offers to the parts around it. */
export type CanvasWidgetElement = HTMLElement & {
  /** The document of the widget, for an export as a picture. */
  readonly documentHtml: string | undefined;
  readonly previewFrame: HTMLIFrameElement | undefined;
  readonly previewFrameSize: { width: number; height: number } | undefined;
  readonly presentationActive: boolean;
  /** Lets the person pick a part of the widget. Undefined while the widget cannot do that. */
  startInspection(listener: WidgetInspectionListener): (() => void) | undefined;
};

type FrameIdentity = {
  readonly generation: number;
  readonly input: boolean;
  readonly src: string | undefined;
  readonly srcdoc: string | undefined;
  readonly sandbox: string;
};

type FrameSource = { src?: string; srcdoc?: string; error?: string };

function resolveFrameSource(
  view: CanvasDocumentViewResult | undefined,
  inputShell: string | undefined,
  allowScripts: boolean,
  gatewayUrl: string,
): FrameSource | undefined {
  if (inputShell) {
    return { srcdoc: inputShell };
  }
  if (!view) {
    return undefined;
  }
  try {
    return {
      src: allowScripts
        ? resolveSandboxHostUrl(
            view.sandboxUrl,
            view.sandboxPort,
            view.sandboxOrigin,
            gatewayUrl,
            window.location.origin,
          )
        : undefined,
    };
  } catch (error) {
    return { error: formatUiError(error) };
  }
}

/** The inputs as the owner reads them: always the present value, without following it. */
function ownerProps(view: CanvasWidgetView): CanvasWidgetViewProps {
  return {
    get docId() {
      return untracked(view.docId);
    },
    get sessionKey() {
      return untracked(view.sessionKey);
    },
    get messageTimestamp() {
      return untracked(view.messageTimestamp);
    },
    get title() {
      return untracked(view.title);
    },
    get onHeightChange() {
      return untracked(view.onHeightChange);
    },
    get onPresentationReady() {
      return untracked(view.onPresentationReady);
    },
    get connectionGeneration() {
      return untracked(view.connectionGeneration);
    },
    get presentationActive() {
      return untracked(view.presentationActive);
    },
    get allowScripts() {
      return untracked(view.allowScripts);
    },
    get inputPreview() {
      return untracked(view.inputPreview);
    },
  };
}

/**
 * A document of the `show_widget` tool in a sandboxed frame, or what the model has written of it so
 * far. The gateway supplies the document; ui/src/components/canvas-widget-view-owner.ts loads it,
 * watches over it and talks to the frame.
 *
 * The frame is created here, because Angular does not allow a binding for `sandbox`.
 *
 * Port of ui/src/components/canvas-widget-view.tsx and canvas-widget-frame.tsx.
 */
@Component({
  selector: "openclaw-canvas-widget-view",
  imports: [Button, TranslatePipe],
  templateUrl: "./canvas-widget-view.html",
  styles: `
    .board-widget__notice {
      padding: 4px 8px;
      overflow: hidden;
      color: var(--muted);
      font-size: 12px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .board-widget__error {
      display: grid;
      gap: 7px;
      align-content: center;
      justify-items: center;
      padding: 16px;
      color: var(--danger);
      text-align: center;
      overflow-wrap: anywhere;
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CanvasWidgetView {
  readonly docId = input("");
  readonly sessionKey = input("");
  /** When the message was written. A script error of an old widget is not reported any more. */
  readonly messageTimestamp = input<number>();
  readonly title = input("");
  readonly preferredHeight = input<number>();
  /** The height of the input preview that this widget replaces. */
  readonly inputFrameHeight = input<number>();
  readonly onHeightChange = input<CanvasWidgetViewProps["onHeightChange"]>();
  /** Called once there is something to see, also if it is an error. */
  readonly onPresentationReady = input<() => void>();
  readonly connectionGeneration = input(0);
  readonly presentationActive = input(true);
  readonly allowScripts = input(true);
  /** The document while the model still writes it. */
  readonly inputPreview = input<CanvasWidgetViewProps["inputPreview"]>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly slot = viewChild<ElementRef<HTMLElement>>("slot");
  private readonly revision = signal(0);
  private readonly frame = signal<HTMLIFrameElement | undefined>(undefined);
  private readonly widget: ReturnType<typeof createCanvasWidget>;

  protected readonly state = computed(() => {
    this.revision();
    return { ...this.widget.state };
  });
  protected readonly source = computed(
    () => {
      const allowScripts = this.allowScripts();
      const { view, inputShell, scriptFrameAdmitted } = this.state();
      return resolveFrameSource(
        allowScripts && !scriptFrameAdmitted ? undefined : view,
        inputShell,
        allowScripts,
        this.context.gateway.connection.gatewayUrl,
      );
    },
    { equal: sameScope },
  );
  protected readonly waiting = computed(() =>
    this.state().awaitingResult
      ? "board.widget.waitingForResult"
      : "board.widget.waitingForConnection",
  );
  protected readonly height = computed(
    () =>
      this.state().contentHeight ??
      (this.source() ? this.inputFrameHeight() : undefined) ??
      this.preferredHeight() ??
      (this.inputPreview() ? 0 : DEFAULT_HEIGHT),
  );
  /** Everything that a frame cannot change later. A frame never gets more rights than it had. */
  private readonly frameIdentity = computed(
    (): FrameIdentity | undefined => {
      const { error, view, sandboxGeneration } = this.state();
      const source = this.source();
      if (error || !source || source.error) {
        return undefined;
      }
      const allowScripts = this.allowScripts();
      const input = Boolean(this.inputPreview());
      return {
        generation: sandboxGeneration,
        input,
        src: source.src,
        srcdoc: source.srcdoc ?? (allowScripts ? undefined : view?.html),
        sandbox: input
          ? "allow-scripts"
          : allowScripts
            ? "allow-scripts allow-same-origin allow-forms"
            : "",
      };
    },
    { equal: sameScope },
  );

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let active = true;
    this.widget = createCanvasWidget(ownerProps(this), host, this.context, () => {
      if (active) {
        this.revision.update((value) => value + 1);
      }
    });
    const { widget } = this;
    inject(DestroyRef).onDestroy(() => {
      active = false;
      widget.clearView();
    });

    let frameSize: { width: number; height: number } | undefined;
    Object.defineProperties(host, {
      previewFrameSize: {
        configurable: true,
        get: () => (untracked(this.frame)?.isConnected ? frameSize : undefined),
      },
      presentationActive: {
        configurable: true,
        get: () => untracked(this.presentationActive),
      },
    });
    createResizeObserver(
      () => {
        const frame = this.frame();
        return frame && typeof ResizeObserver === "function" ? [frame] : [];
      },
      ([entry]) => {
        const size = entry?.borderBoxSize[0];
        if (size && size.inlineSize > 0 && size.blockSize > 0) {
          frameSize = { width: size.inlineSize, height: size.blockSize };
        }
      },
      { box: "border-box" },
    );

    // The next steps follow each other in this order. They wait for the page, because the owner
    // does nothing for an element that is not on it.
    let scripts: boolean | undefined;
    afterRenderEffect(() => {
      const allowed = this.allowScripts();
      const changed = scripts !== undefined && allowed !== scripts;
      scripts = allowed;
      if (changed) {
        untracked(() => {
          widget.retireScriptPolicy();
          widget.notify();
        });
      }
    });
    const gateway = storeSignal(this.context.gateway, () => this.context.gateway.snapshot);
    afterRenderEffect(() => {
      this.docId();
      this.sessionKey();
      this.connectionGeneration();
      this.allowScripts();
      this.inputPreview();
      this.presentationActive();
      gateway();
      untracked(() => {
        widget.reconcile();
        widget.notify();
      });
    });
    afterRenderEffect((onCleanup) => {
      const identity = this.frameIdentity();
      const slot = this.slot()?.nativeElement;
      if (!identity || !slot) {
        return;
      }
      // Untracked: a frame can load while it is put on the page.
      const frame = untracked(() => this.createFrame(identity));
      frameSize = undefined;
      widget.setFrame(frame);
      this.frame.set(frame);
      untracked(() => slot.append(frame));
      onCleanup(() => {
        frame.remove();
        this.frame.set(undefined);
      });
    });
    afterRenderEffect(() => {
      const frame = this.frame();
      if (frame) {
        frame.title = this.title();
        this.resize(frame, this.height());
      }
    });
    const visible = createDocumentVisibility();
    afterRenderEffect(() => {
      this.revision();
      this.presentationActive();
      this.frame();
      const documentVisible = visible();
      untracked(() => {
        widget.syncSandbox(documentVisible);
        const { pending, error, runtimeError, resourceError } = widget.state;
        if (pending || error || runtimeError || resourceError || this.source()?.error) {
          this.onPresentationReady()?.();
        }
      });
    });
  }

  protected retry(): void {
    this.widget.clearView();
    this.widget.reconcile();
    this.widget.notify();
  }

  private createFrame(identity: FrameIdentity): HTMLIFrameElement {
    const frame = document.createElement("iframe");
    frame.className = "chat-tool-card__preview-frame";
    frame.setAttribute("sandbox", identity.sandbox);
    frame.allow = "fullscreen";
    frame.referrerPolicy = "origin";
    frame.title = this.title();
    if (identity.input) {
      frame.tabIndex = -1;
      frame.style.pointerEvents = "none";
    }
    if (identity.srcdoc !== undefined) {
      frame.srcdoc = identity.srcdoc;
    }
    if (identity.src !== undefined) {
      frame.src = identity.src;
    }
    this.resize(frame, this.height());
    frame.addEventListener("error", () => {
      if (this.frame() === frame) {
        this.widget.syncFrameError();
      }
    });
    frame.addEventListener("load", () => {
      const inert = !this.allowScripts() && !this.inputPreview();
      if (this.frame() === frame && inert && this.state().view) {
        this.onPresentationReady()?.();
      }
    });
    return frame;
  }

  private resize(frame: HTMLIFrameElement, height: number): void {
    const size = height || this.inputPreview() ? `${height}px` : "";
    frame.style.height = size;
    frame.style.minHeight = size;
  }
}
