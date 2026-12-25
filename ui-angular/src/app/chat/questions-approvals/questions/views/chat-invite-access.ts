import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import type { SessionMemberPermissionLevel } from "@openclaw/gateway-protocol";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionSharingEnglish } from "@ui/i18n/locales/en-chat-session-sharing.ts";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { Menu, type MenuItem } from "../../../../shared/floating/menu";
import { MenuTrigger } from "../../../../shared/floating/menu-trigger.directive";
import { Button } from "../../../../shared/ui/button";
import { ComposerContextStripStyles } from "./composer-context-strip";

registerEnglishCatalog(registerChatSessionSharingEnglish);

const LABELS = {
  read: "chat.composer.inviteRead",
  suggest: "chat.composer.inviteSuggest",
  send: "chat.composer.inviteSend",
} as const satisfies Record<SessionMemberPermissionLevel, string>;

/** What the people whom a message invites may do in the session. */
@Component({
  selector: "app-chat-invite-access",
  imports: [Button, ComposerContextStripStyles, IconDirective, Menu, MenuTrigger],
  template: `
    @if (people().length > 0) {
      <app-composer-context-strip-styles />
    }
    @for (person of people(); track person.profileId) {
      <div class="chat-invite-access composer-context-strip">
        <span class="composer-context-strip__text">{{ person.text }}</span>
        <button
          appButton
          type="button"
          kind="ghost"
          [attr.aria-label]="person.label + ': ' + person.level"
          [appMenuTrigger]="menu"
        >
          {{ person.level }}
          <svg [appIcon]="icons.chevronDown"></svg>
        </button>
        <app-menu
          #menu
          placement="top-start"
          [label]="person.label"
          [items]="person.items"
          (itemSelect)="choose(menu, person.profileId, $event.detail.id)"
        />
      </div>
    }
  `,
  styles: `
    button {
      white-space: nowrap;
    }

    svg {
      flex: none;
      width: 16px;
      height: 16px;
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatInviteAccess {
  /** The draft that the mentions point into. */
  readonly text = input.required<string>();
  readonly mentions = input.required<readonly HumanMention[]>();
  readonly options = input.required<ReadonlyMap<string, readonly SessionMemberPermissionLevel[]>>();
  readonly mentionsChange = output<readonly HumanMention[]>();

  protected readonly icons = iconData;
  protected readonly people = computed(() => {
    const invited = new Map(
      this.mentions().flatMap((mention) =>
        mention.access ? [[mention.profileId, { ...mention, access: mention.access }]] : [],
      ),
    );
    return [...invited.values()].map(({ profileId, start, end, access }) => {
      const name = this.text().slice(start + 1, end);
      return {
        profileId,
        text: t("chat.composer.inviteAs", { name }),
        label: t("chat.composer.inviteLevel", { name }),
        level: t(LABELS[access]),
        items: this.levels(profileId, access).map((level): MenuItem => ({
          id: level,
          label: t(LABELS[level]),
          type: "radio",
          checked: level === access,
          closeOnSelect: false,
        })),
      };
    });
  });

  /** The menu closes first: the strip can move or go once the level is another one. */
  protected choose(menu: Menu, profileId: string, chosen: string): void {
    const access = this.mentions().find(
      (mention) => mention.profileId === profileId && mention.access,
    )?.access;
    const level = access && this.levels(profileId, access).find((option) => option === chosen);
    if (level && menu.close()) {
      this.mentionsChange.emit(
        this.mentions().map((mention) =>
          mention.profileId === profileId ? { ...mention, access: level } : mention,
        ),
      );
    }
  }

  private levels(
    profileId: string,
    access: SessionMemberPermissionLevel,
  ): readonly SessionMemberPermissionLevel[] {
    return this.options().get(profileId) ?? (access === "read" ? ["read"] : ["read", access]);
  }
}
