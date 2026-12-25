import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  output,
} from "@angular/core";
import { isIconName } from "@ui/components/icon-data.ts";
import { observeScrollState } from "@ui/components/scroll-state-observer.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";

/** Says when the address is longer than its field. */
@Directive({ selector: "input[appAddressOverflow]" })
export class AddressOverflow {
  readonly appAddressOverflow = input.required<string>();

  constructor() {
    const element = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
    const observation = observeScrollState(
      element,
      ({ scrollable }) => {
        element.dataset["overflow"] = String(scrollable);
      },
      true,
    );
    effect(() => {
      this.appAddressOverflow();
      observation.schedule();
    });
    inject(DestroyRef).onDestroy(() => observation.disconnect());
  }
}

/** The field for a link, in a tab that has none yet. */
@Component({
  selector: "app-reader-address-form",
  imports: [AddressOverflow, IconDirective, InlineAlert, TranslatePipe],
  template: `
    <form class="lr-initial-form" (submit)="commit.emit($event)">
      @if (!mobile()) {
        <span class="lr-provider" aria-hidden="true"><svg [appIcon]="readerIcon()"></svg></span>
      }
      <input
        class="lr-url"
        type="text"
        spellcheck="false"
        autocomplete="off"
        [appAddressOverflow]="address()"
        [value]="address()"
        [attr.inputmode]="mobile() ? 'url' : null"
        [attr.autocapitalize]="mobile() ? 'off' : null"
        [attr.placeholder]="'linkReader.urlPlaceholder' | t"
        [attr.aria-label]="'linkReader.urlPlaceholder' | t"
        [attr.aria-invalid]="invalid()"
        [attr.aria-describedby]="invalid() ? noteId : null"
        #field
        (input)="edit.emit(field.value)"
        (keydown.escape)="clear($event)"
      />
      <button type="submit" [disabled]="disabled()">{{ "linkReader.openUrl" | t }}</button>
    </form>
    @if (invalid()) {
      <app-inline-alert compact class="lr-note" tone="danger" role="alert" [id]="noteId">{{
        "linkReader.invalidUrl" | t
      }}</app-inline-alert>
    }
  `,
  styleUrl: "./styles/address-form.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderAddressForm {
  readonly address = input.required<string>();
  readonly invalid = input(false);
  readonly disabled = input(false);
  readonly mobile = input(false);
  /** The icon of the readers, as they name it. */
  readonly icon = input<string>();
  readonly edit = output<string>();
  readonly commit = output<Event>();

  protected readonly noteId = `lr-address-note-${(instances += 1)}`;
  protected readonly readerIcon = computed(() => {
    const name = this.icon() ?? "globe";
    return iconFor(isIconName(name) ? name : "link");
  });

  /** Escape empties the field. It does not close the panel then. */
  protected clear(event: Event): void {
    event.preventDefault();
    this.edit.emit("");
  }
}

let instances = 0;
