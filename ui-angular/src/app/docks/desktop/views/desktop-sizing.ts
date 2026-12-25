import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { DesktopSizingMode } from "@ui/components/desktop/desktop-panel-state.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuEntry, type MenuItem } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { DESKTOP_ICONS, DESKTOP_SIZING_ICONS } from "../desktop-icons";

export type DesktopSizingOptions = {
  readonly mode: DesktopSizingMode;
  /** The size of the remote desktop can follow the panel. */
  readonly canResize: boolean;
  readonly onChange: (mode: DesktopSizingMode) => void;
};

const MODE_LABELS = {
  fit: "desktop.fit",
  actual: "desktop.actualSizeLabel",
  "fit-height": "desktop.fitHeight",
  "fit-width": "desktop.fitWidth",
  match: "desktop.match",
} as const satisfies Record<DesktopSizingMode, string>;

/** "Match" stays while it is chosen, also when control is lost, so that it can be left. */
function offersMatch({ canResize, mode }: DesktopSizingOptions): boolean {
  return canResize || mode === "match";
}

/** The sizes as items of a menu. `extended` adds those that fill one side only, and icons. */
export function desktopSizingItems(
  options: DesktopSizingOptions,
  extended: boolean,
  t: (key: string) => string,
): readonly MenuEntry[] {
  const modes: DesktopSizingMode[] = ["fit", "actual"];
  if (extended) {
    modes.push("fit-height", "fit-width");
  }
  if (offersMatch(options)) {
    modes.push("match");
  }
  return modes.map((mode): MenuItem => {
    const match = mode === "match";
    return {
      id: `sizing-${mode}`,
      label: t(MODE_LABELS[mode]),
      icon: extended ? DESKTOP_SIZING_ICONS[mode] : undefined,
      type: "radio",
      checked: options.mode === mode,
      disabled: match && !options.canResize,
      title: match ? t("desktop.matchRequirement") : undefined,
      onSelect: () => options.onChange(mode),
    };
  });
}

/** The size of the picture, in the toolbars: `<select appDesktopSizing [options]="…"></select>`. */
@Component({
  selector: "select[appDesktopSizing]",
  imports: [TranslatePipe],
  template: `
    @for (mode of modes(); track mode) {
      <option
        [value]="mode"
        [selected]="options().mode === mode"
        [disabled]="mode === 'match' && !options().canResize"
        [attr.title]="mode === 'match' ? ('desktop.matchRequirement' | t) : null"
      >
        {{ "desktop." + mode | t }}
      </option>
    }
  `,
  styleUrl: "../styles/desktop-sizing.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "desktop-sizing",
    "[attr.aria-label]": "i18n.t('desktop.sizing')",
    "[attr.data-sizing-labels]": "labels()",
    "(change)": "choose()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopSizing {
  readonly options = input.required<DesktopSizingOptions>();

  protected readonly i18n = inject(I18nService);
  private readonly select = inject<ElementRef<HTMLSelectElement>>(ElementRef).nativeElement;
  protected readonly modes = computed(() =>
    offersMatch(this.options())
      ? (["fit", "actual", "match"] as const)
      : (["fit", "actual"] as const),
  );
  /** Makes the field as wide as its longest option. */
  protected readonly labels = computed(() =>
    this.modes()
      .map((mode) => this.i18n.t(`desktop.${mode}`))
      .join("\n"),
  );

  constructor() {
    // The person may have chosen something that the panel did not take.
    afterRenderEffect({ write: () => void (this.select.value = this.options().mode) });
  }

  protected choose(): void {
    const { canResize, onChange } = this.options();
    const { value } = this.select;
    if (value === "fit" || value === "actual" || (value === "match" && canResize)) {
      onChange(value);
    }
  }
}

/** The size of the picture as a menu, for the bar of a phone. */
@Component({
  selector: "app-desktop-sizing-menu",
  imports: [IconDirective, Menu, MenuTrigger, TranslatePipe],
  template: `
    <button
      type="button"
      class="desktop-toolbar-action desktop-sizing-menu__trigger"
      [attr.aria-label]="('desktop.sizing' | t) + ': ' + (label() | t)"
      [appMenuTrigger]="menu"
    >
      <span class="desktop-sizing-menu__value"
        >{{ label() | t }}<svg [appIcon]="chevron"></svg
      ></span>
    </button>
    <app-menu
      #menu
      [label]="'desktop.sizing' | t"
      [items]="items()"
      [placement]="fullscreen() ? 'top-end' : 'bottom-end'"
    />
  `,
  host: { class: "desktop-sizing-menu" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopSizingMenu {
  readonly options = input.required<DesktopSizingOptions>();
  /** The bar is at the bottom of the screen. */
  readonly fullscreen = input(false, { transform: flag });

  private readonly i18n = inject(I18nService);
  protected readonly menu = viewChild.required(Menu);
  protected readonly chevron = DESKTOP_ICONS.chevronDown;
  protected readonly label = computed(() => MODE_LABELS[this.options().mode]);
  protected readonly items = computed(() =>
    desktopSizingItems(this.options(), false, (key) => this.i18n.t(key)),
  );
}
