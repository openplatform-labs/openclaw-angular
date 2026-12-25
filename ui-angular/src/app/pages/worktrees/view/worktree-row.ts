import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  Injector,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { WorktreeRecord } from "@openclaw/gateway-protocol";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuItem } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { worktreeActivity } from "../state/worktree-presentation";
import { WorktreesState } from "../state/worktrees-state.service";

/** The end of a name tells worktrees apart, so a narrow row shortens what is before it. */
const NAME_END = 10;

@Component({
  selector: "app-worktree-row",
  imports: [Button, IconButton, IconDirective, Menu, MenuTrigger, TranslatePipe],
  templateUrl: "./worktree-row.html",
  styleUrl: "./worktree-row.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "session-row-item", role: "listitem" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorktreeRow {
  readonly record = input.required<WorktreeRecord>();

  protected readonly state = inject(WorktreesState);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  protected readonly icons = {
    branch: iconFor("gitBranch"),
    board: iconFor("kanban"),
    more: iconFor("moreHorizontal"),
    stopped: iconFor("circleAlert"),
    trash: iconFor("trash"),
  };
  protected readonly factsId = computed(() => `worktree-facts-${this.record().id}`);
  protected readonly nameStart = computed(() => this.record().name.slice(0, -NAME_END));
  protected readonly nameEnd = computed(() => this.record().name.slice(-NAME_END));
  protected readonly owner = computed(() => this.state.ownerLink(this.record()));
  protected readonly activity = computed(() => worktreeActivity(this.record()));
  protected readonly stopped = computed(() => this.record().cleanup?.state === "preserved");
  protected readonly items = computed((): readonly MenuItem[] => [
    { id: "path", label: t("worktrees.copyPath"), icon: iconFor("copy") },
    { id: "branch", label: t("worktrees.copyBranch"), icon: this.icons.branch },
    {
      id: "cleanup",
      label: t(this.stopped() ? "worktrees.retryCleanup" : "common.delete"),
      icon: this.icons.trash,
      variant: "danger",
      disabled: this.state.actionsDisabled(),
    },
  ]);

  protected openOwner(event: MouseEvent, open: () => unknown): void {
    handleNavigationClick(event, () => void open());
  }

  protected choose(id: string, trigger: HTMLElement | undefined): void {
    if (id === "cleanup") {
      void this.run(trigger);
    } else {
      void this.state.copy(id === "path" ? this.record().path : this.record().branch);
    }
  }

  /** Deletes the worktree, or restores one that was. */
  protected async run(trigger: EventTarget | null | undefined): Promise<void> {
    const record = this.record();
    const current = await (record.removedAt
      ? this.state.restore(record)
      : this.state.remove(record));
    if (!current || !(trigger instanceof HTMLElement) || !trigger.isConnected) {
      return;
    }
    // The button is still disabled in the page until the next render.
    afterNextRender(
      () => {
        if (this.document.activeElement === this.document.body) {
          focusProgrammatically(trigger, { preventScroll: true });
        }
      },
      { injector: this.injector },
    );
  }
}
