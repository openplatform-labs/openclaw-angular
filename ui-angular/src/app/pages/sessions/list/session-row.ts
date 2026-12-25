import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { normalizeOptionalString } from "@openclaw/normalization-core/string-coerce";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { handleContextMenuEvent } from "@ui/lib/keyboard-shortcuts.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { SESSION_DRAG_MIME } from "@ui/lib/sessions/drag.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SessionOwnerChip } from "../../../shared/identity/session-owner-chip";
import { Checkbox } from "../../../shared/ui/checkbox";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { SessionsPageStore } from "../state";
import { CategoryDrop } from "./category-drop.directive";
import { SessionAgentAvatar } from "./session-agent-avatar";
import {
  isViewerUnread,
  sessionAge,
  sessionCreator,
  sessionFacts,
  sessionHref,
  sessionRowAgentId,
  sessionTitle,
} from "./session-row-model";
import { SessionStateSlot } from "./session-state-slot";
import { SubagentRow } from "./subagent-row";

/** A session with its subagents. While the user selects, a click anywhere selects the row. */
@Component({
  selector: "app-session-row",
  imports: [
    CategoryDrop,
    Checkbox,
    IconButton,
    IconDirective,
    SessionAgentAvatar,
    SessionOwnerChip,
    SessionStateSlot,
    SubagentRow,
    TranslatePipe,
  ],
  templateUrl: "./session-row.html",
  styleUrls: ["./styles/session-row.css", "./styles/subagents.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "session-row-item",
    role: "listitem",
    "[class.session-row-item--subagents-open]": "subagentsOpen()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionRow {
  readonly row = input.required<GatewaySessionRow>();
  /** The rows around it are selected too, so the three look like one. */
  readonly joinsPrevious = input(false);
  readonly joinsNext = input(false);

  protected readonly store = inject(SessionsPageStore);
  private readonly menuTrigger = viewChild<string, ElementRef<HTMLElement>>("menuTrigger", {
    read: ElementRef,
  });

  protected readonly icons = {
    archive: iconFor("archive"),
    more: iconFor("moreHorizontal"),
    open: iconFor("chevronDown"),
    closed: iconFor("chevronRight"),
  };
  protected readonly icon = iconFor;
  protected readonly selecting = this.store.selecting;
  protected readonly selected = computed(
    () => this.selecting() && this.store.selectedKeys().has(this.row().key),
  );
  protected readonly unread = computed(() =>
    isViewerUnread(this.row(), this.store.viewerProfileId()),
  );
  protected readonly title = computed(() => sessionTitle(this.row()));
  protected readonly facts = computed(() => sessionFacts(this.row()));
  protected readonly factsId = computed(
    () => `session-facts-${encodeURIComponent(this.row().key)}`,
  );
  protected readonly age = computed(() => sessionAge(this.row()));
  protected readonly creator = computed(() => sessionCreator(this.row()));
  protected readonly agentId = computed(() =>
    sessionRowAgentId(this.row(), this.store.navigation().agentId),
  );
  protected readonly menuOpen = computed(() => this.store.menu()?.row.key === this.row().key);
  protected readonly href = computed(() => {
    const { agentId, mainKey } = this.store.navigation();
    return sessionHref(this.row(), { agentId, mainKey, basePath: this.store.basePath });
  });
  /** Without an address the row is a button, which does nothing but open the menu. */
  protected readonly isButton = computed(() => this.selecting() || !this.href());
  protected readonly draggable = computed(
    () => this.store.groupBy() === "category" && !this.selecting(),
  );
  protected readonly category = computed(
    () => normalizeOptionalString(this.row().category) ?? null,
  );
  protected readonly subagents = computed(
    () => this.store.list().subagents.get(this.row().key) ?? [],
  );
  protected readonly subagentsOpen = computed(
    () => this.subagents().length > 0 && this.store.openParents().has(this.row().key),
  );

  protected click(event: MouseEvent): void {
    const { key } = this.row();
    if (this.selecting()) {
      event.preventDefault();
      this.store.toggleSelect(key);
    } else if (this.href()) {
      handleNavigationClick(event, () => this.store.openSession(key));
    }
  }

  protected keydown(event: KeyboardEvent): void {
    if (!this.selecting()) {
      this.openMenuAt(event);
    } else if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      this.store.toggleSelect(this.row().key);
    }
  }

  protected openMenuAt(event: MouseEvent | KeyboardEvent): void {
    if (this.selecting()) {
      return;
    }
    const trigger =
      event instanceof KeyboardEvent ? (this.menuTrigger()?.nativeElement ?? null) : null;
    handleContextMenuEvent(event, trigger, (from, x, y) =>
      this.store.openMenu(this.row(), { x, y }, from),
    );
  }

  protected openMenuBelow(): void {
    const trigger = this.menuTrigger()?.nativeElement;
    if (!trigger) {
      return;
    }
    const { right, bottom } = trigger.getBoundingClientRect();
    this.store.openMenu(this.row(), { x: right, y: bottom + 4 }, trigger);
  }

  protected drag({ dataTransfer }: DragEvent): void {
    if (this.draggable() && dataTransfer) {
      dataTransfer.setData(SESSION_DRAG_MIME, this.row().key);
      dataTransfer.effectAllowed = "move";
    }
  }
}
