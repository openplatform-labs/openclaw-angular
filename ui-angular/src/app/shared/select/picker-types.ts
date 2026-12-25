import { Directive, inject, input, TemplateRef } from "@angular/core";

export type PickerOption = {
  readonly value: string;
  readonly label: string;
  /** The end of `label` that stays visible when the start has to be cut off. */
  readonly labelSuffix?: string;
  readonly badgeText?: string;
  readonly description?: string;
  /** Inline CSS for the label, for example its own font in a list of fonts. */
  readonly labelStyle?: string;
  readonly disabled?: boolean;
  /**
   * Why a disabled option cannot be chosen. It is shown below the label, and the arrow keys then stop
   * at the option so that a screen reader reads it as well.
   */
  readonly disabledReason?: string;
};

export type PickerGroup = { readonly id: string; readonly label: string };

export type PickerPlacement = "top" | "bottom";

/** `true` leaves the search field out of a short list without groups. */
export type PickerSearch = boolean | "always";

/** Lets a template write `searchable` without a value. */
export function pickerSearchAttribute(value: PickerSearch | ""): PickerSearch {
  return value === "" || value;
}

/** The place of a row in a list of which only a part is in the document. */
export type PickerWindowPosition = {
  readonly index: number;
  readonly count: number;
  /** The distance from the top of the list in px. */
  readonly start: number;
};

export type PickerRowContext<Option extends PickerOption = PickerOption> = {
  readonly $implicit: Option;
  readonly window?: PickerWindowPosition;
};

/**
 * Artwork in front of the label, in the rows and in the trigger. Draw nothing for an option without
 * artwork; its label keeps to the same column. The binding only gives `let-option` its type:
 *
 *     <ng-template [appPickerLeading]="options()" let-option>
 *       <app-provider-icon [provider]="option.provider" />
 *     </ng-template>
 */
@Directive({ selector: "ng-template[appPickerLeading]" })
export class PickerLeading<Option extends PickerOption = PickerOption> {
  readonly appPickerLeading = input<readonly Option[] | "">("");
  readonly template = inject<TemplateRef<{ $implicit: Option }>>(TemplateRef);

  static ngTemplateContextGuard<Option extends PickerOption>(
    _directive: PickerLeading<Option>,
    context: unknown,
  ): context is { $implicit: Option } {
    return true;
  }
}

/** Artwork in front of the name of a group: `<ng-template appPickerGroupLeading let-group>`. */
@Directive({ selector: "ng-template[appPickerGroupLeading]" })
export class PickerGroupLeading {
  readonly template = inject<TemplateRef<{ $implicit: PickerGroup }>>(TemplateRef);

  static ngTemplateContextGuard(
    _directive: PickerGroupLeading,
    context: unknown,
  ): context is { $implicit: PickerGroup } {
    return true;
  }
}

/**
 * Replaces what is inside a row. The row itself, with its role, name and behaviour, stays:
 *
 *     <ng-template [appPickerRow]="options()" let-option let-selected="selected">
 */
@Directive({ selector: "ng-template[appPickerRow]" })
export class PickerRow<Option extends PickerOption = PickerOption> {
  readonly appPickerRow = input<readonly Option[] | "">("");
  readonly template =
    inject<TemplateRef<{ $implicit: Option; selected: boolean; active: boolean }>>(TemplateRef);

  static ngTemplateContextGuard<Option extends PickerOption>(
    _directive: PickerRow<Option>,
    context: unknown,
  ): context is { $implicit: Option; selected: boolean; active: boolean } {
    return true;
  }
}

/** Replaces what is inside the trigger, with the chevron: `let-option` is undefined without a value. */
@Directive({ selector: "ng-template[appPickerTrigger]" })
export class PickerTrigger<Option extends PickerOption = PickerOption> {
  readonly appPickerTrigger = input<readonly Option[] | "">("");
  readonly template =
    inject<TemplateRef<{ $implicit: Option | undefined; open: boolean }>>(TemplateRef);

  static ngTemplateContextGuard<Option extends PickerOption>(
    _directive: PickerTrigger<Option>,
    context: unknown,
  ): context is { $implicit: Option | undefined; open: boolean } {
    return true;
  }
}

/** Something above the options, for example a heading. Not shown together with the search field. */
@Directive({ selector: "ng-template[appPickerHeader]" })
export class PickerHeader {
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}
