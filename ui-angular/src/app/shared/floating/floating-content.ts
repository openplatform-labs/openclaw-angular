import {
  type ComponentRef,
  Directive,
  type EmbeddedViewRef,
  inject,
  type Injector,
  input,
  type OnChanges,
  type SimpleChanges,
  TemplateRef,
  type Type,
  ViewContainerRef,
} from "@angular/core";

export type ComponentContent = {
  readonly component: Type<unknown>;
  readonly inputs?: Readonly<Record<string, unknown>>;
};

/** A text, a template, or a component for code that has no template at hand. */
export type FloatingContent<Context = unknown> = string | TemplateRef<Context> | ComponentContent;

/**
 * Renders any kind of content in place, without an element around it. The element that carries the
 * directive is only for a text:
 *
 *     <ng-container *appFloatingContent="content; context: { $implicit: item }">{{ content }}</ng-container>
 */
@Directive({ selector: "[appFloatingContent]" })
export class FloatingContentOutlet implements OnChanges {
  readonly content = input.required<FloatingContent>({ alias: "appFloatingContent" });
  readonly context = input<object>(undefined, { alias: "appFloatingContentContext" });
  /** Resolves what the content injects. By default the place of this directive. */
  readonly injector = input<Injector>(undefined, { alias: "appFloatingContentInjector" });

  private readonly container = inject(ViewContainerRef);
  private readonly text = inject<TemplateRef<unknown>>(TemplateRef);
  private view: EmbeddedViewRef<unknown> | undefined;
  private viewContext: object = {};
  private component: ComponentRef<unknown> | undefined;
  private rendered: unknown;

  ngOnChanges(changes: SimpleChanges): void {
    const content = this.content();
    const source = typeof content === "string" ? this.text : content;
    if (source instanceof TemplateRef) {
      Object.assign(this.viewContext, this.context());
      if (this.view && !changes["injector"] && source === this.rendered) {
        this.view.markForCheck();
        return;
      }
      this.clear(source);
      this.viewContext = { ...this.context() };
      this.view = this.container.createEmbeddedView(source, this.viewContext, {
        injector: this.injector(),
      });
      return;
    }
    if (!this.component || changes["injector"] || source.component !== this.rendered) {
      this.clear(source.component);
      this.component = this.container.createComponent(source.component, {
        injector: this.injector(),
      });
    }
    for (const [name, value] of Object.entries(source.inputs ?? {})) {
      this.component.setInput(name, value);
    }
  }

  private clear(next: unknown): void {
    this.container.clear();
    this.view = undefined;
    this.component = undefined;
    this.rendered = next;
  }
}
