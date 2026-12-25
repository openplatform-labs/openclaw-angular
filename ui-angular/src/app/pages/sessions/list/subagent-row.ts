import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { SubagentAvatarBadge } from "../../../chat/tools/cards/subagent-badge";
import { SessionsPageStore } from "../state";
import {
  isViewerUnread,
  sessionHref,
  sessionTitle,
  subagentDuration,
  subagentModel,
} from "./session-row-model";
import { SessionStateSlot } from "./session-state-slot";

@Component({
  selector: "app-session-subagent-row",
  imports: [SessionStateSlot, SubagentAvatarBadge],
  template: `
    <span class="session-row__lead"><app-subagent-avatar-badge [sessionKey]="row().key" /></span>
    <a
      class="session-row__main"
      [attr.href]="href()"
      [attr.aria-label]="title()"
      (click)="click($event)"
    >
      <span class="session-row__title" [attr.title]="title()">{{ title() }}</span>
      @if (model(); as model) {
        <span class="session-row__facts"
          ><span class="session-row__fact">{{ model }}</span></span
        >
      }
    </a>
    <span class="session-row__end">
      <app-session-state-slot [row]="row()" [unread]="unread()" [idle]="duration()" />
    </span>
  `,
  styleUrl: "./styles/subagents.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "session-subagent",
    role: "listitem",
    "[attr.data-session-key]": "row().key",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubagentRow {
  readonly row = input.required<GatewaySessionRow>();

  private readonly store = inject(SessionsPageStore);
  protected readonly title = computed(() => sessionTitle(this.row()));
  protected readonly model = computed(() => subagentModel(this.row()));
  protected readonly duration = computed(() => subagentDuration(this.row()));
  protected readonly unread = computed(() =>
    isViewerUnread(this.row(), this.store.viewerProfileId()),
  );
  protected readonly href = computed(() => {
    const { agentId, mainKey } = this.store.navigation();
    return sessionHref(this.row(), { agentId, mainKey, basePath: this.store.basePath });
  });

  protected click(event: MouseEvent): void {
    handleNavigationClick(event, () => this.store.openSession(this.row().key));
  }
}
