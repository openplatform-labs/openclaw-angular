import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  model,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../carbon/carbon-element";
import { CdsSearch } from "../carbon/elements/search";

/**
 * A filter above a list. For the search at the top of a menu or a picker, which owns the keys,
 * use HeaderSearch.
 *
 * `cds-search` keeps every Escape to itself. Here an empty field leaves it to the dialog or the
 * panel around it, and Escape that ends an IME composition does not clear the text.
 */
@Component({
  selector: "app-search-field",
  imports: [CdsSearch, TranslatePipe],
  template: `
    <cds-search
      #search
      type="search"
      [size]="size()"
      [labelText]="label()"
      [placeholder]="placeholder() ?? label()"
      [closeButtonLabelText]="'common.clearSearch' | t"
      [disabled]="disabled()"
      [class.invalid]="invalid()"
      [(value)]="query"
    />
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .invalid::part(input) {
      outline: 2px solid var(--cds-support-error);
      outline-offset: -2px;
    }

    /* Carbon paints the placeholder of a disabled search in the colour of the field. */
    cds-search[disabled]::part(input)::placeholder {
      color: var(--cds-text-disabled);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchField {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly query = model("");
  readonly label = input.required<string>();
  readonly placeholder = input<string>();
  readonly size = input<"sm" | "md" | "lg">("md");
  readonly disabled = input(false, { transform: flag });
  /** Why the text cannot be used. The field is marked with it, and the page shows it as an alert. */
  readonly invalid = input("");

  private readonly search =
    viewChild.required<ElementRef<HTMLElementTagNameMap["cds-search"]>>("search");

  constructor() {
    this.host.addEventListener("keydown", (event) => this.guardEscape(event), { capture: true });
    // Carbon's search has no invalid state.
    afterRenderEffect(() => {
      const reason = this.invalid();
      const search = this.search().nativeElement;
      if (!reason && !search.hasUpdated) return;
      void search.updateComplete.then(() => {
        const field = search.shadowRoot?.querySelector("input");
        if (reason) {
          field?.setAttribute("aria-invalid", "true");
          field?.setAttribute("aria-description", reason);
        } else {
          field?.removeAttribute("aria-invalid");
          field?.removeAttribute("aria-description");
        }
      });
    });
  }

  focus(options?: FocusOptions): void {
    const search = this.search().nativeElement;
    // A new element has no field to focus until Carbon has drawn it.
    if (search.hasUpdated) search.focus(options);
    else void search.updateComplete.then(() => search.focus(options));
  }

  private guardEscape(event: KeyboardEvent): void {
    if (event.key !== "Escape" || event.target === this.host) return;
    const composing = event.isComposing || event.keyCode === 229;
    if (this.query() && !composing) return;
    event.stopPropagation();
    if (composing) return;
    const { altKey, ctrlKey, metaKey, shiftKey } = event;
    const passedOn = new KeyboardEvent("keydown", {
      key: "Escape",
      code: event.code,
      bubbles: true,
      cancelable: true,
      composed: true,
      altKey,
      ctrlKey,
      metaKey,
      shiftKey,
    });
    if (!this.host.dispatchEvent(passedOn)) event.preventDefault();
  }
}
