import { Directive, ElementRef, effect, inject, input, Renderer2 } from "@angular/core";

type Attributes = Readonly<Record<string, string | number | boolean | null | undefined>>;

/** Sets `data-` and `aria-` attributes that arrive as data. `false` counts as a value. */
@Directive({ selector: "[appAttributes]" })
export class AttributesDirective {
  readonly attributes = input<Attributes | undefined>(undefined, { alias: "appAttributes" });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const renderer = inject(Renderer2);
    let applied: string[] = [];
    effect(() => {
      const attributes = this.attributes() ?? {};
      const names = Object.keys(attributes).filter(
        (name) => /^(?:data|aria)-/u.test(name) && attributes[name] != null,
      );
      applied
        .filter((name) => !names.includes(name))
        .forEach((name) => renderer.removeAttribute(element, name));
      names.forEach((name) => renderer.setAttribute(element, name, String(attributes[name])));
      applied = names;
    });
  }
}
