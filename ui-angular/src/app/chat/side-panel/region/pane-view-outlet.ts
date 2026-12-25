import {
  type ComponentRef,
  Directive,
  type EmbeddedViewRef,
  inject,
  Injector,
  input,
  type OnChanges,
  TemplateRef,
  type Type,
  ViewContainerRef,
} from "@angular/core";
import type { PaneView } from "../../contracts";

/**
 * Draws a PaneView in its own place, without an element around it:
 *
 *     <ng-container [appPaneView]="definition().view" />
 *
 * Other inputs for the same component keep it, with everything that it holds.
 */
@Directive({ selector: "ng-container[appPaneView], ng-template[appPaneView]" })
export class PaneViewOutlet implements OnChanges {
  readonly view = input.required<PaneView | null | undefined>({ alias: "appPaneView" });

  private readonly container = inject(ViewContainerRef);
  private readonly injector = inject(Injector);
  private current:
    | { readonly template: TemplateRef<unknown>; readonly ref: EmbeddedViewRef<unknown> }
    | { readonly component: Type<unknown>; readonly ref: ComponentRef<unknown>; names: string[] }
    | undefined;

  ngOnChanges(): void {
    const view = this.view();
    if (view instanceof TemplateRef) {
      if (this.current && "template" in this.current && this.current.template === view) {
        return;
      }
      this.container.clear();
      const ref = this.container.createEmbeddedView(view, null, { injector: this.injector });
      this.current = { template: view, ref };
      return;
    }
    if (!view) {
      this.container.clear();
      this.current = undefined;
      return;
    }
    const inputs = view.inputs ?? {};
    let current = this.current;
    if (!current || !("component" in current) || current.component !== view.component) {
      this.container.clear();
      const ref = this.container.createComponent(view.component);
      current = { component: view.component, ref, names: [] };
      this.current = current;
    }
    const names = Object.keys(inputs);
    for (const name of current.names) {
      if (!names.includes(name)) {
        current.ref.setInput(name, undefined);
      }
    }
    for (const name of names) {
      current.ref.setInput(name, inputs[name]);
    }
    current.names = names;
  }
}
