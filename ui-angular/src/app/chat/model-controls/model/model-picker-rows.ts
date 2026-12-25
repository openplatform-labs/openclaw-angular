import { registerModelAccountListEnglish } from "@ui/i18n/locales/en-model-account-list.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChatModelAccountSection } from "@ui/pages/chat/components/chat-model-account-control.ts";
import type { ChatModelPickerOption } from "@ui/pages/chat/components/chat-model-picker-options.ts";
import type { CatalogStatus } from "./catalog-status";
import type { ModelRowPresentation } from "./model-row";
import type { PickerRowPlace } from "./picker-window";
import type { ProviderHeadingAuth } from "./provider-heading";
import type { RowReorder } from "./row-reorder";

registerEnglishCatalog(registerModelAccountListEnglish);

export type AccountSectionProps = ReturnType<ChatModelAccountSection["viewProps"]>;

interface PickerRowBase {
  readonly key: string;
  /** For `id`, which the search field names as its active descendant. */
  readonly id: string;
  /** Undefined for the accounts in a popover, which is not a window. */
  readonly place: PickerRowPlace | undefined;
  readonly highlighted: boolean;
  /** The place among the matches. */
  readonly rank: number | undefined;
  readonly keyShortcuts: string | undefined;
  /** For `aria-posinset` and `aria-setsize`. */
  readonly position: number | undefined;
  readonly size: number | undefined;
  /** The row takes the choice from a pointer or from the keyboard. */
  select(event: Event): void;
}

export interface ModelRow extends PickerRowBase, ModelRowPresentation {
  readonly kind: "model";
  readonly entry: ChatModelPickerOption;
  /** How long the model still cools down. */
  readonly cooldown: string | undefined;
  readonly favorite:
    | {
        readonly selected: boolean;
        readonly disabled: boolean;
        readonly label: string;
        toggle(event: Event): void;
      }
    | undefined;
  /** Undefined for a row that keeps its place. */
  readonly reorder: RowReorder | undefined;
  keydown(event: KeyboardEvent): void;
}

export interface TargetRow extends PickerRowBase {
  readonly kind: "target";
  readonly value: string;
  readonly label: string;
  readonly disabled: boolean;
}

export interface AccountRow extends PickerRowBase {
  readonly kind: "account";
  readonly value: string;
  readonly label: string;
  readonly description: string | undefined;
  readonly selected: boolean;
  readonly disabled: boolean;
  /** Opens the profile instead of choosing an account. */
  readonly manage: boolean;
}

export type PickerRow = ModelRow | TargetRow | AccountRow;

export interface AccountSection {
  readonly selectionKind: AccountSectionProps["selectionKind"];
  /** The chosen account, for the button. */
  readonly label: string;
  /** Another account cannot be chosen. */
  readonly locked: boolean;
  /** The accounts are loaded before the list opens. */
  readonly pending: boolean;
  readonly open: boolean;
  setOpen(open: boolean): void;
  readonly rows: readonly AccountRow[];
  readonly loading: AccountSectionProps["loading"];
  /** Call it when the end of the list comes into view. */
  readonly nextPage: (() => void) | undefined;
  readonly error: string | null;
  readonly retry: ((event: Event) => void) | undefined;
}

/** The account that pays for the models of a provider. */
export function resolveAccountSection(
  props: AccountSectionProps,
  rows: readonly AccountRow[],
): AccountSection {
  const automatic = props.selectionKind === "automatic";
  return {
    selectionKind: props.selectionKind,
    label: automatic
      ? t("chat.modelAccounts.automaticTrigger")
      : (props.options.find((option) => option.value === props.currentValue)?.label ??
        props.selectedIdentity),
    locked: props.disabled,
    pending: !props.disabled && !props.open && props.loading === "initial",
    open: props.open,
    setOpen: (open) => {
      if (open !== props.open) {
        props.onToggle();
      }
    },
    rows,
    loading: props.open ? props.loading : null,
    nextPage: props.open ? props.onNextPage : undefined,
    error: props.error,
    retry:
      props.error && !props.loading && !props.disabled
        ? (event) => props.onSelect("retry", asClick(event))
        : undefined,
  };
}

/** The account control takes a click. The keyboard makes one without a pointer. */
export const asClick = (event: Event) =>
  event instanceof MouseEvent ? event : new MouseEvent("click");

export interface PickerList {
  readonly id: string;
  readonly label: string;
  /** The rest of the models, behind the button. */
  readonly more: boolean;
  readonly rows: readonly PickerRow[];
}

export interface PickerSection {
  readonly id: string;
  readonly kind: "favorites" | "provider" | "target" | "accounts";
  readonly label: string;
  readonly heading:
    | {
        readonly place: PickerRowPlace;
        readonly label: string;
        readonly auth: ProviderHeadingAuth | undefined;
        readonly cooldown: string | undefined;
        readonly accounts: AccountSection | undefined;
        /** Opens the settings of the provider. */
        readonly configure: ((event: Event) => void) | undefined;
      }
    | undefined;
  readonly lists: readonly PickerList[];
  readonly moreToggle:
    | {
        readonly place: PickerRowPlace;
        readonly label: string;
        readonly controls: string;
        readonly disabled: boolean;
        expand(event: Event): void;
      }
    | undefined;
  /** Instead of the rows of a target. */
  readonly state:
    { readonly place: PickerRowPlace; readonly status: CatalogStatus | null } | undefined;
  readonly error: { readonly place: PickerRowPlace; readonly accounts: AccountSection } | undefined;
}
