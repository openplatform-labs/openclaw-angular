import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { useNativeAttachmentSourceMenu } from "@ui/pages/chat/components/chat-attachment-picker-policy.ts";
import type { ChatComposerPlusMenuView } from "@ui/pages/chat/composer-capability-types.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { PluginArtwork } from "../../../../shared/cards/plugin-artwork";
import { MenuRow } from "../../../../shared/floating/menu-row.directive";
import type { MenuItem } from "../../../../shared/floating/menu-types";
import { ErrorDetails } from "../../../../shared/ui/error-details";
import {
  HeaderSearch,
  HeaderSearchField,
  HeaderSearchToggle,
} from "../../../../shared/ui/header-search";
import { iconFor } from "../../../../shared/ui/icons";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { SwitchIndicator } from "../../../../shared/ui/switch-indicator";
import type { PlusMenuState } from "../plus-menu/plus-menu";
import type { PlusMenuEntry, PlusMenuItem, PlusMenuServer } from "../plus-menu/plus-menu-entries";
import { isAttachmentSource } from "../plus-menu/root-view";
import { createPlusMenuHeight } from "./plus-menu-height";

type Shown = {
  readonly entries: readonly PlusMenuEntry[];
  readonly view: ChatComposerPlusMenuView;
};
type PlusMenuGroup = Extract<PlusMenuEntry, { kind: "group" }>;

@Directive({ selector: "ng-template[appPlusMenuEntries]" })
class PlusMenuEntriesTemplate {
  static ngTemplateContextGuard(
    _directive: PlusMenuEntriesTemplate,
    context: unknown,
  ): context is { $implicit: readonly PlusMenuEntry[] } {
    return true;
  }
}

@Directive({ selector: "ng-template[appPlusMenuItem]" })
class PlusMenuItemTemplate {
  static ngTemplateContextGuard(
    _directive: PlusMenuItemTemplate,
    context: unknown,
  ): context is { $implicit: PlusMenuItem } {
    return true;
  }
}

/** The groups that keep their height and let the rest of the menu shrink. */
const GROUP_CLASSES: Readonly<Record<string, string>> = {
  "skills-list": "agent-chat__capability-menu-scroll",
  "library-list": "agent-chat__capability-menu-scroll",
  "connectors-list": "agent-chat__capability-menu-scroll chat-plugin-menu-scroll",
};

const rows = new WeakMap<PlusMenuItem | PlusMenuServer, MenuItem>();

function createRow(entry: PlusMenuItem | PlusMenuServer): MenuItem {
  if (entry.kind === "server") {
    return { id: entry.id, label: entry.label };
  }
  const { id, label, reason: title, disabled, choice, checked, selected, danger, href } = entry;
  return {
    id,
    label,
    title,
    disabled,
    href,
    type: choice ? "radio" : checked === undefined ? undefined : "checkbox",
    checked: choice ? selected === true : checked,
    variant: danger ? "danger" : undefined,
  };
}

/** The rows of the plus menu, inside the panel of the menu. */
@Component({
  selector: "app-plus-menu-body",
  imports: [
    ErrorDetails,
    HeaderSearch,
    HeaderSearchField,
    HeaderSearchToggle,
    IconDirective,
    InlineAlert,
    MenuRow,
    NgTemplateOutlet,
    PlusMenuEntriesTemplate,
    PlusMenuItemTemplate,
    PluginArtwork,
    SwitchIndicator,
    TranslatePipe,
  ],
  templateUrl: "./plus-menu-body.html",
  styleUrls: ["./styles/plus-menu.css", "./styles/plus-menu-rows.css"],
  // The styles also set the size of the panel around it.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "agent-chat__capability-menu-body",
    "[class.agent-chat__capability-menu-body--locked]": "lockedHeight() !== undefined",
    "[style.height.px]": "lockedHeight()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlusMenuBody {
  readonly menu = input.required<PlusMenuState>();
  readonly trigger = input<HTMLElement>();

  protected readonly icon = iconFor;
  protected readonly search = computed(() => this.menu().search);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly searchHeight = signal<number | undefined>(undefined);
  /** What was on screen last stays there while the menu closes, and costs nothing afterwards. */
  protected readonly shown = linkedSignal<Shown | null, Shown>({
    source: () => {
      const menu = this.menu();
      return menu.open() ? { entries: menu.entries(), view: menu.view() } : null;
    },
    computation: (next, previous) => next ?? previous?.value ?? { entries: [], view: "root" },
  });
  /** The list does not jump while a search makes it shorter. */
  protected readonly lockedHeight = computed(() =>
    this.search().open() ? this.searchHeight() : undefined,
  );

  constructor() {
    createPlusMenuHeight({
      body: this.element,
      trigger: this.trigger,
      content: this.shown,
      root: computed(() => this.shown().view === "root"),
      locked: this.lockedHeight,
    });
  }

  protected row(entry: PlusMenuItem | PlusMenuServer): MenuItem {
    let row = rows.get(entry);
    if (!row) {
      row = createRow(entry);
      rows.set(entry, row);
    }
    return row;
  }

  protected rowClass(entry: PlusMenuItem): string {
    if (entry.checked !== undefined) {
      return "oc-menu-item--switch agent-chat__capability-menu-toggle agent-chat__capability-menu-toggle--switch";
    }
    if (entry.id === "tools-all") {
      return "agent-chat__capability-menu-tools-heading";
    }
    return this.isLibraryOffer(entry.id) ? "agent-chat__capability-menu-library-add" : "";
  }

  protected groupClass(entry: PlusMenuGroup): string {
    if (entry.id === "attachment-sources") {
      return entry.items.length > 1 ? "agent-chat__attachment-sources" : "";
    }
    return entry.scrolls ? (GROUP_CLASSES[entry.id] ?? "chat-plugin-menu-scroll") : "";
  }

  protected isSource(id: string): boolean {
    return isAttachmentSource(id);
  }

  /** One of the sources beside each other. */
  protected isTile(entry: PlusMenuItem): boolean {
    return isAttachmentSource(entry.id) && !useNativeAttachmentSourceMenu();
  }

  protected isLibraryOffer(id: string): boolean {
    return id.startsWith("library-attach:");
  }

  protected toggleSearch(): void {
    const search = untracked(this.search);
    if (!search.hide()) {
      this.searchHeight.set(this.element.offsetHeight);
      search.show();
    }
  }
}
