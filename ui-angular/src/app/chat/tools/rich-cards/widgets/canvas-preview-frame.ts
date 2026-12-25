import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from "@angular/core";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { sameScope } from "../../../../core/adapters/owner-context";
import { subscribableSignal } from "../../../../core/adapters/owner-signal";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { hasLoadedPage, hasPromptPort, hostWidgetFrame } from "./widget-frame-messages";

export type PreviewFrameParams = {
  readonly title: string;
  readonly src?: string;
  /** The document. Another one gets another frame. */
  readonly frameKey?: string;
  readonly height?: number;
  readonly onHeightChange?: (height: number | null, settled?: boolean) => number | undefined;
  readonly sandbox: string;
  /** The page may offer to write messages for the person. */
  readonly promptCapable: boolean;
};

/**
 * A page of the gateway or of the web in a sandboxed frame. The page goes away with the access to
 * the gateway. A renewed address does not reset a page that already runs.
 *
 * Port of PreviewFrame and WidgetFrame in ui/src/pages/chat/components/widget-card-view.tsx, and of
 * ui/src/lib/chat/canvas-frame-presentation.ts.
 */
@Component({
  selector: "app-canvas-preview-frame",
  template: "",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CanvasPreviewFrame {
  readonly params = input.required<PreviewFrameParams>();
  /** A function, because it also runs while this component goes away. */
  readonly onFrame = input<(frame: HTMLIFrameElement | undefined) => void>();

  private readonly context = inject(APPLICATION_CONTEXT, { optional: true });
  private readonly frame = signal<HTMLIFrameElement | undefined>(undefined);
  private readonly snapshot = subscribableSignal(
    () => this.context?.gateway,
    (gateway) => gateway.snapshot,
  );
  private readonly identity = computed(
    () => {
      const snapshot = this.snapshot();
      if (
        snapshot &&
        (!snapshot.client ||
          snapshot.phase === "stopped" ||
          snapshot.lastErrorAuthReason ||
          (snapshot.phase === "connected" &&
            snapshot.hello &&
            !hasOperatorReadAccess(snapshot.hello.auth ?? null)))
      ) {
        return undefined;
      }
      const { sandbox, frameKey, src } = this.params();
      return {
        sandbox,
        frameKey,
        hasPage: Boolean(src),
        client: snapshot?.client,
        scope: this.context ? gatewayPresentationScope(this.context.gateway).key : 0,
      };
    },
    { equal: sameScope },
  );
  private readonly page = linkedSignal<
    {
      identity: ReturnType<CanvasPreviewFrame["identity"]>;
      src: string | undefined;
      online: boolean;
    },
    { identity: NonNullable<ReturnType<CanvasPreviewFrame["identity"]>>; src?: string } | undefined
  >({
    source: () => {
      const snapshot = this.snapshot();
      return {
        identity: this.identity(),
        src: this.params().src,
        online: !snapshot || snapshot.phase === "connected",
      };
    },
    computation: ({ identity, src, online }, previous) => {
      if (!identity) {
        return undefined;
      }
      const shown = previous?.value;
      return shown?.identity === identity && (!online || this.running())
        ? shown
        : { identity, src };
    },
    equal: sameScope,
  });
  /** What the page itself reported. */
  private readonly reportedHeight = linkedSignal<unknown, number | undefined>({
    source: this.identity,
    computation: () => undefined,
  });
  private readonly height = computed(() => this.reportedHeight() ?? this.params().height);

  constructor() {
    const container = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect((onCleanup) => {
      const page = this.page();
      if (!page) {
        return;
      }
      const { identity, src } = page;
      const { promptCapable, title } = untracked(this.params);
      const onFrame = untracked(this.onFrame);
      const frame = container.ownerDocument.createElement("iframe");
      frame.className = "chat-tool-card__preview-frame";
      frame.setAttribute("sandbox", identity.sandbox);
      frame.title = title;
      const messages = hostWidgetFrame(frame, {
        promptCapable,
        promptAllowed: () => this.promptAllowed(),
        resize: (height) =>
          this.reportedHeight.set(untracked(this.params).onHeightChange?.(height, true) ?? height),
      });
      const stopError = listen(frame, "error", () =>
        untracked(this.params).onHeightChange?.(null, true),
      );
      const stopLoad = listen(frame, "load", messages.loaded);
      if (src) {
        frame.src = src;
      }
      this.frame.set(frame);
      // Untracked: an empty frame loads while it is put on the page.
      untracked(() => {
        container.append(frame);
        onFrame?.(frame);
      });
      onCleanup(() => {
        stopError();
        stopLoad();
        messages.release();
        frame.remove();
        this.frame.set(undefined);
        onFrame?.(undefined);
      });
    });
    effect(() => {
      const frame = this.frame();
      if (!frame) {
        return;
      }
      const height = this.height();
      frame.title = this.params().title;
      frame.style.height = frame.style.minHeight = height ? `${height}px` : "";
    });
  }

  private running(): boolean {
    const frame = untracked(this.frame);
    return Boolean(
      frame &&
      (hasPromptPort(frame) ||
        (!untracked(this.params).sandbox.includes("allow-scripts") && hasLoadedPage(frame))),
    );
  }

  private promptAllowed(): boolean {
    const snapshot = this.context?.gateway.snapshot;
    return (
      !snapshot ||
      (snapshot.phase === "connected" &&
        !snapshot.lastErrorAuthReason &&
        hasOperatorReadAccess(snapshot.hello?.auth ?? null))
    );
  }
}
