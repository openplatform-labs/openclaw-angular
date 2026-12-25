import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type TemplateRef,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import chevronDown from "@carbon/icons/es/chevron--down/16.js";
import password from "@carbon/icons/es/password/20.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import type { MenuItem, MenuItemContext } from "../../../shared/floating/menu-types";
import {
  type ManualProvider,
  manualProviderMethod,
  manualProviderName,
} from "../state/manual-provider";
import type { ModelSetupModel } from "../state/model-setup-owner";
import { SetupIcon } from "./setup-icon";

/**
 * Chooses the provider of an API key. A menu with the markup and the two-line field of the original,
 * because no select of Carbon shows a picture and the access method below the name.
 */
@Component({
  selector: "app-provider-picker",
  imports: [IconDirective, Menu, MenuTrigger, SetupIcon, TranslatePipe],
  template: `
    <button
      #trigger
      type="button"
      class="model-setup-provider-select__trigger"
      [appMenuTrigger]="menu"
      [disabled]="disabled() || items().length === 0"
      [attr.aria-label]="('modelSetup.manual.provider' | t) + ': ' + triggerLabel()"
    >
      @if (provider(); as provider) {
        <app-setup-icon [entry]="provider" [view]="view()" [size]="28" />
        <span class="model-setup-provider-select__copy">
          <strong>{{ name(provider) }}</strong>
          @if (method(provider); as method) {
            <span>{{ method }}</span>
          }
        </span>
      } @else {
        <span class="model-setup-provider-select__placeholder-icon" aria-hidden="true"
          ><svg [appIcon]="password"></svg
        ></span>
        <span class="model-setup-provider-select__copy">
          <strong>{{ "modelSetup.manual.selectProvider" | t }}</strong>
          <span>{{ "modelSetup.manual.selectProviderHint" | t }}</span>
        </span>
      }
      <span class="model-setup-provider-select__chevron" aria-hidden="true"
        ><svg [appIcon]="chevronDown"></svg
      ></span>
    </button>
    <app-menu
      #menu
      panelClass="model-setup-provider-select__menu"
      [label]="'modelSetup.manual.provider' | t"
      [items]="items()"
      [tabFocusTarget]="tabTarget"
      (itemSelect)="choose($event.detail.id)"
    />

    <ng-template #artwork let-item>
      @if (find(item.id); as entry) {
        <app-setup-icon [entry]="entry" [view]="view()" [size]="28" />
      }
    </ng-template>
    <ng-template #copy let-item>
      @if (find(item.id); as entry) {
        <span class="model-setup-provider-select__copy">
          <strong>{{ name(entry) }}</strong>
          @if (method(entry); as method) {
            <span>{{ method }}</span>
          }
          @if (entry.hint) {
            <small>{{ entry.hint }}</small>
          }
        </span>
      }
    </ng-template>
  `,
  styleUrl: "./provider-picker.css",
  // The panel belongs to the menu, but its rows are styled here.
  encapsulation: ViewEncapsulation.None,
  host: { class: "model-setup-provider-select" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderPicker {
  readonly view = input.required<ModelSetupModel>();
  readonly providers = input.required<readonly ManualProvider[]>();
  readonly provider = input.required<ManualProvider | undefined>();
  readonly disabled = input.required<boolean>();
  /** The field after this one. Tab in the open menu goes there. */
  readonly nextField = input.required<() => HTMLElement | undefined>();

  protected readonly name = manualProviderName;
  protected readonly method = manualProviderMethod;
  protected readonly chevronDown = chevronDown;
  protected readonly password = password;

  private readonly trigger = viewChild.required<{ nativeElement: HTMLElement }>("trigger");
  private readonly artwork = viewChild.required<TemplateRef<MenuItemContext>>("artwork");
  private readonly copy = viewChild.required<TemplateRef<MenuItemContext>>("copy");

  protected readonly triggerLabel = computed(() => {
    const provider = this.provider();
    return provider
      ? [manualProviderName(provider), manualProviderMethod(provider)].filter(Boolean).join(", ")
      : t("modelSetup.manual.selectProvider");
  });
  protected readonly items = computed((): MenuItem[] =>
    this.providers()
      .toSorted((a, b) => manualProviderName(a).localeCompare(manualProviderName(b)))
      .map((entry) => {
        const selected = entry.id === this.provider()?.id;
        return {
          id: entry.id,
          label: [manualProviderName(entry), manualProviderMethod(entry), entry.hint]
            .filter(Boolean)
            .join(", "),
          class: "model-setup-provider-select__option",
          type: "radio",
          checked: selected,
          initialFocus: selected,
          disabled: this.disabled(),
          attributes: {
            "data-manual-provider": entry.id,
            ...(selected && { "data-selected": "" }),
          },
          icon: this.artwork(),
          content: this.copy(),
        };
      }),
  );
  protected readonly tabTarget = (backward: boolean): HTMLElement | undefined =>
    backward ? this.trigger().nativeElement : this.nextField()();

  protected find(id: string): ManualProvider | undefined {
    return this.providers().find((entry) => entry.id === id);
  }

  protected choose(id: string): void {
    if (id !== this.provider()?.id) {
      this.view().onManualProviderChange(id);
    }
  }
}
