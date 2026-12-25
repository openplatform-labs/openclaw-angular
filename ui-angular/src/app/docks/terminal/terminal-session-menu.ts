import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  type OnDestroy,
  type OnInit,
  output,
} from "@angular/core";
import add from "@carbon/icons/es/add/16.js";
import checkmark from "@carbon/icons/es/checkmark/16.js";
import chevronDown from "@carbon/icons/es/chevron--down/16.js";
import chevronLeft from "@carbon/icons/es/chevron--left/16.js";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import renew from "@carbon/icons/es/renew/16.js";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { useSessionPanelRailStyles } from "../../chat/side-panel/files/side-file-styles";
import { flag } from "../../shared/carbon/carbon-element";
import { CdsButton } from "../../shared/carbon/elements/button";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { PanelEmptyState } from "../../shared/panel/empty-state";
import { PanelLoadingSkeleton } from "../../shared/panel/loading-skeleton";
import { Button } from "../../shared/ui/button";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import { TerminalRef } from "./terminal-ref.directive";
import type { TerminalPanelView } from "./terminal-panel";
import type { TerminalSessionListView } from "./view-model";

/** What the menu calls. The panel owns the state, the focus and the reading of the list. */
export type TerminalSessionMenuPicker = Pick<
  TerminalPanelView["picker"],
  "menuRef" | "onAttach" | "onDismiss" | "onFocusOut" | "onRefresh" | "refreshRef"
>;

/**
 * The terminals that run on the Gateway. Below its button in a dock it is a popup that closes by
 * itself. `inline`, it is a page that lies over the embedded terminal.
 */
@Component({
  selector: "app-terminal-session-menu",
  imports: [
    Button,
    CdsButton,
    IconButton,
    IconDirective,
    NgTemplateOutlet,
    PanelEmptyState,
    PanelLoadingSkeleton,
    TerminalRef,
    TranslatePipe,
  ],
  templateUrl: "./terminal-session-menu.html",
  styleUrl: "./styles/session-menu.css",
  host: {
    class: "tp-session-menu",
    "[class.tp-session-menu--inline]": "inline()",
    "[class.is-mobile]": "mobile()",
    "[attr.role]": "inline() ? 'region' : 'dialog'",
    "[attr.aria-label]": "title.transform('terminal.sessions')",
    "(focusout)": "picker().onFocusOut($event)",
    "(keydown.escape)": "dismiss($event)",
  },
  providers: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TerminalSessionMenu implements OnInit, OnDestroy {
  readonly picker = input.required<TerminalSessionMenuPicker>();
  readonly list = input.required<TerminalSessionListView>();
  readonly inline = input(false, { transform: flag });
  readonly mobile = input(false, { transform: flag });

  readonly newSession = output();
  readonly dockBottom = output();

  protected readonly title = inject(TranslatePipe);
  protected readonly rail = computed(() => this.inline() && !this.mobile());
  protected readonly icons = {
    add,
    attach: chevronRight,
    back: chevronLeft,
    current: checkmark,
    dockBottom: iconFor("sessionPanelDockBottom"),
    open: chevronDown,
    refresh: renew,
    terminal: iconFor("terminal"),
  };
  readonly #element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    useSessionPanelRailStyles();
  }

  ngOnInit(): void {
    this.picker().menuRef(this.#element);
  }

  ngOnDestroy(): void {
    this.picker().menuRef(undefined);
  }

  /** Beside an embedded terminal the list is a part of the page, which Escape leaves open. */
  protected dismiss(event: Event): void {
    if (this.list().closesOnEscape) {
      event.preventDefault();
      event.stopPropagation();
      this.picker().onDismiss(true);
    }
  }
}
