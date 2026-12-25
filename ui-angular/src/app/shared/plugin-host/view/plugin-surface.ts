import {
  type ComponentRef,
  computed,
  DestroyRef,
  Directive,
  effect,
  type EmbeddedViewRef,
  inject,
  input,
  inputBinding,
  TemplateRef,
  type Type,
  untracked,
  ViewContainerRef,
} from "@angular/core";
import type {
  ControlUiSurface,
  ControlUiSurfaceProps,
} from "@openclaw-src/plugin-sdk/control-ui.ts";
import { injectPresented } from "../../../chat/tools/cards/presented";
import { parkedSignal, subscribableSignal } from "../../../core/adapters/owner-signal";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { lazyComponent } from "../../content-views/lazy-component";
import { layoutlessContainer } from "./container";
import type { PluginDefaultMount, PluginView } from "./plugin-view";

/** Kept for all places: one that is drawn again shows its replacement at once. */
let loadedView: Type<PluginView> | undefined;

/** For where a replacement is selected, so that the first one does not come a moment late. */
export async function loadPluginView(): Promise<Type<PluginView>> {
  return (loadedView ??= (await import("./plugin-view")).PluginView);
}

/**
 * A place of the application that a plugin can replace with a view of its own:
 *
 *     <ng-template [appPluginSurface]="'composer'" [surfaceProps]="props()" [companion]="attachments">
 *       <app-chat-composer … />
 *     </ng-template>
 *     <ng-template #attachments>…</ng-template>
 *
 * It renders its template, without an element around it, until the person selects a replacement. A
 * replacement can show the template inside itself, which then keeps working there. `companion` are
 * the controls that stay beside a replacement that does not do that.
 */
@Directive({ selector: "ng-template[appPluginSurface]" })
export class PluginSurface<S extends ControlUiSurface> {
  readonly surface = input.required<S>({ alias: "appPluginSurface" });
  readonly surfaceProps = input.required<ControlUiSurfaceProps[S]>();
  readonly companion = input<TemplateRef<unknown>>();
  /** False while the place is kept, but not on screen. */
  readonly presented = input(true);
  /** Off, the surface always shows its template. */
  readonly enabled = input(true);
  /** Gets the element of a replacement while there is one, for example to give it the focus. */
  readonly replacementRef = input<(element: HTMLElement) => void | (() => void)>();
  /**
   * Keeps one instance of the template and moves it into a replacement and back, for content with a
   * state that has to survive that, such as the router outlet. Read once.
   */
  readonly retained = input(false);

  private readonly template = inject<TemplateRef<unknown>>(TemplateRef);
  private readonly container = inject(ViewContainerRef);
  private readonly context = inject(APPLICATION_CONTEXT, { optional: true });
  private readonly contentPresented = injectPresented();
  private readonly view = lazyComponent(loadPluginView);
  private readonly shown = computed(() => this.presented() && this.contentPresented());
  private readonly runtime = subscribableSignal(
    () => (this.shown() ? this.context?.plugins : undefined),
    () => undefined,
  );
  private readonly replaced = parkedSignal(() => {
    this.runtime();
    return this.enabled() && Boolean(this.context?.plugins.selectedReplacement(this.surface()));
  }, this.shown);

  /** The template in its own place, or the one instance of it that is kept. */
  private builtin: EmbeddedViewRef<unknown> | undefined;
  private replacement: ComponentRef<PluginView> | undefined;
  private releaseElement: (() => void) | undefined;

  constructor() {
    effect(() => {
      const replaced = this.replaced();
      const view = replaced ? (loadedView ?? this.view.component()) : undefined;
      const load = replaced && !view && !this.view.failure();
      untracked(() => {
        if (view) {
          this.showReplacement(view);
          return;
        }
        // Content that nobody selected must not flash, take the focus or load its data.
        if (!load || this.builtin || this.retained()) {
          this.showBuiltin();
        }
        if (load) {
          this.view.load();
        }
      });
    });
    inject(DestroyRef).onDestroy(() => this.releaseElement?.());
  }

  private showBuiltin(): void {
    if (this.replacement) {
      this.releaseElement?.();
      this.releaseElement = undefined;
      this.replacement.destroy();
      this.replacement = undefined;
      if (this.builtin) {
        this.container.move(this.builtin, 0);
      }
    }
    this.builtin ??= this.container.createEmbeddedView(this.template);
  }

  private showReplacement(view: Type<PluginView>): void {
    if (this.replacement) {
      return;
    }
    if (this.builtin) {
      if (this.retained()) {
        park(this.builtin);
      } else {
        this.builtin.destroy();
        this.builtin = undefined;
      }
    }
    const mountCompanion = computed(() => {
      const companion = this.companion();
      return companion && ((target: HTMLElement) => this.mountTemplate(companion, target));
    });
    this.replacement = this.container.createComponent(view, {
      bindings: [
        inputBinding("surface", this.surface),
        inputBinding("props", this.surfaceProps),
        inputBinding("presented", this.shown),
        inputBinding("mountDefaultView", () => this.mountBuiltin),
        inputBinding("mountReplacementCompanion", mountCompanion),
      ],
    });
    // SAFETY: PluginView has an HTML element.
    const element = this.replacement.location.nativeElement as HTMLElement;
    if (this.surface() === "composer") {
      element.dataset["pluginComposer"] = "";
    }
    this.releaseElement = this.replacementRef()?.(element) ?? undefined;
  }

  private readonly mountBuiltin: PluginDefaultMount = (target) => {
    if (!this.retained()) {
      return this.mountTemplate(this.template, target);
    }
    const builtin = (this.builtin ??= this.container.createEmbeddedView(this.template));
    const wrapper = moveInto(target, builtin);
    return () => {
      // Empty, another target has the content by now.
      if (wrapper.hasChildNodes() && !builtin.destroyed) {
        park(builtin);
      }
      wrapper.remove();
    };
  };

  private mountTemplate(template: TemplateRef<unknown>, target: HTMLElement): () => void {
    const view = this.container.createEmbeddedView(template);
    const wrapper = moveInto(target, view);
    view.detectChanges();
    return () => {
      if (!view.destroyed) {
        view.destroy();
      }
      wrapper.remove();
    };
  }
}

/** Angular goes on to update the nodes of a view where they are. */
function moveInto(target: HTMLElement, view: EmbeddedViewRef<unknown>): HTMLElement {
  const wrapper = layoutlessContainer("span");
  wrapper.dataset["pluginDefault"] = "";
  wrapper.append(...view.rootNodes);
  target.append(wrapper);
  return wrapper;
}

/** Takes the nodes of a view off the page, together and in their order. */
function park(view: EmbeddedViewRef<unknown>): void {
  document.createDocumentFragment().append(...view.rootNodes);
}
