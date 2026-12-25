import {
  afterRenderEffect,
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  type ComponentRef,
  computed,
  createComponent,
  ElementRef,
  EnvironmentInjector,
  inject,
  Injector,
  input,
  signal,
  untracked,
} from "@angular/core";
import type { CanvasWidgetViewProps } from "@ui/components/canvas-widget-view.types.ts";
import { injectPresented } from "../../../cards/presented";
import {
  canMoveWidgets,
  type CanvasWidgetHandle,
  parkedWidget,
  parkWidget,
  takeParkedWidget,
} from "./canvas-widget-parking";
import { type CanvasWidgetElement, CanvasWidgetView } from "./canvas-widget-view";
import { WIDGET_ROW_REMOVAL } from "./widget-row-removal";

type WidgetInputs = Pick<
  CanvasWidgetViewProps,
  | "docId"
  | "sessionKey"
  | "messageTimestamp"
  | "title"
  | "preferredHeight"
  | "onHeightChange"
  | "allowScripts"
  | "inputPreview"
  | "connectionGeneration"
  | "presentationActive"
>;

/**
 * Puts a canvas widget here and keeps it as long as it is the same document of the same session. It
 * outlives this component for a moment, so that it can go on in another row.
 *
 * Port of ui/src/pages/chat/components/canvas-widget-mount.tsx.
 */
@Component({
  selector: "app-canvas-widget-mount",
  template: "",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CanvasWidgetMount {
  readonly docId = input.required<string>();
  readonly sessionKey = input.required<string>();
  readonly messageTimestamp = input<number>();
  readonly title = input.required<string>();
  readonly preferredHeight = input<number>();
  readonly onHeightChange = input<CanvasWidgetViewProps["onHeightChange"]>();
  readonly allowScripts = input.required<boolean>();
  readonly inputPreview = input<CanvasWidgetViewProps["inputPreview"]>();
  readonly connectionGeneration = input.required<number>();
  /** The document of the input preview that this widget is the result of. */
  readonly inputViewId = input<string>();
  /** A function, because it also runs while this component goes away. */
  readonly onElement = input<(element: CanvasWidgetElement | undefined) => void>();

  private readonly container = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly application = inject(ApplicationRef);
  private readonly environment = inject(EnvironmentInjector);
  private readonly injector = inject(Injector);
  private readonly presented = injectPresented();
  private readonly key = computed(() => `${this.sessionKey()}\0${this.docId()}`);
  private readonly current = signal<CanvasWidgetHandle | undefined>(undefined);
  private readonly inputs = computed(
    (): WidgetInputs => ({
      docId: this.docId(),
      sessionKey: this.sessionKey(),
      messageTimestamp: this.messageTimestamp(),
      title: this.title(),
      preferredHeight: this.preferredHeight(),
      onHeightChange: this.onHeightChange(),
      allowScripts: this.allowScripts(),
      inputPreview: this.inputPreview(),
      connectionGeneration: this.connectionGeneration(),
      presentationActive: this.presented(),
    }),
  );

  constructor() {
    const removal = inject(WIDGET_ROW_REMOVAL);
    afterRenderEffect((onCleanup) => {
      const key = this.key();
      const leave = untracked(() => this.mount(key));
      const stop = removal?.onRemove(leave);
      onCleanup(() => {
        stop?.();
        leave();
      });
    });
    afterRenderEffect(() => {
      const handle = this.current();
      const inputs = this.inputs();
      if (handle) {
        applyInputs(handle.view, inputs);
      }
    });
  }

  private mount(key: string): () => void {
    const { container } = this;
    const inputs = this.inputs();
    const movable = container.isConnected && canMoveWidgets();
    const retained = movable ? parkedWidget(key) : undefined;
    let handle: CanvasWidgetHandle;
    if (retained) {
      applyInputs(retained.view, inputs);
      takeParkedWidget(key, retained, container);
      handle = retained;
    } else {
      const element = document.createElement("openclaw-canvas-widget-view") as CanvasWidgetElement;
      const view = createComponent(CanvasWidgetView, {
        environmentInjector: this.environment,
        elementInjector: this.injector,
        hostElement: element,
      });
      applyInputs(view, inputs);
      const surface = (movable && this.coverWithInput(view, element)) || element;
      if (surface === element) {
        container.append(element);
      }
      this.application.attachView(view.hostView);
      handle = { view, element, surface };
    }
    this.current.set(handle);
    const onElement = this.onElement();
    onElement?.(handle.element);
    let left = false;
    return () => {
      if (left) {
        return;
      }
      left = true;
      this.current.set(undefined);
      onElement?.(undefined);
      if (canMoveWidgets() && handle.element.isConnected) {
        parkWidget(key, handle, container);
      } else {
        handle.surface.remove();
        handle.view.destroy();
      }
    };
  }

  /** Leaves the input preview in sight until the result has something to show. */
  private coverWithInput(
    view: ComponentRef<CanvasWidgetView>,
    element: CanvasWidgetElement,
  ): HTMLElement | undefined {
    const viewId = this.inputViewId();
    const inputKey = viewId && `${this.sessionKey()}\0${viewId}`;
    const prior = inputKey ? parkedWidget(inputKey) : undefined;
    if (!inputKey || !prior?.view.instance.inputPreview() || !prior.element.previewFrame) {
      return undefined;
    }
    const layers = document.createElement("span");
    const cover = document.createElement("span");
    const output = document.createElement("span");
    layers.style.cssText = "display:block;position:relative";
    cover.style.display = "contents";
    output.style.cssText = "position:absolute;inset:0;visibility:hidden";
    cover.inert = true;
    cover.setAttribute("aria-hidden", "true");
    layers.append(output, cover);
    this.container.append(layers);
    view.setInput(
      "inputFrameHeight",
      Number.parseFloat(prior.container.style.height) || undefined,
    );
    takeParkedWidget(inputKey, prior, cover);
    const uncover = () => {
      view.setInput("onPresentationReady", undefined);
      cover.remove();
      prior.view.destroy();
      layers.style.cssText = output.style.cssText = "display:contents";
    };
    view.setInput("onPresentationReady", uncover);
    view.onDestroy(() => prior.view.destroy());
    output.append(element);
    return layers;
  }
}

function applyInputs(view: ComponentRef<CanvasWidgetView>, inputs: WidgetInputs): void {
  for (const [name, value] of Object.entries(inputs)) {
    view.setInput(name, value);
  }
}
