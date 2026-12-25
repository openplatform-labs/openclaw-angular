import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { AgentIdentityResult, GatewayAgentRow } from "@ui/api/types.ts";
import type { CommandPaletteItem } from "@ui/components/command-palette-catalog-search.ts";
import { normalizeAgentLabel, resolveAgentTextAvatar } from "@ui/lib/agents/display.ts";
import { resolveAgentAvatarUrl } from "@ui/lib/avatar.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { PluginArtTile, type RegisterPluginIcon } from "../../pages/plugins/detail/art-tile";
import { ThemeBrandingIcon } from "../../shared/brand/theme-brand-icon";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { AgentIdentityAvatar } from "../../shared/identity/agent-identity-avatar";
import { SessionOwnerAvatar } from "../../shared/identity/session-owner-chip";
import { iconFor } from "../../shared/ui/icons";
import { highlightMatch, highlightSnippet } from "./palette-highlight";
import { PaletteText } from "./palette-text";

/** One result: a picture, the title, whose session it is, and where the text was found. */
@Component({
  selector: "app-command-palette-result",
  imports: [
    AgentIdentityAvatar,
    IconDirective,
    PaletteText,
    PluginArtTile,
    SessionOwnerAvatar,
    ThemeBrandingIcon,
  ],
  template: `
    @if (avatar(); as avatar) {
      <span
        class="cmd-palette__avatar"
        aria-hidden="true"
        [class.cmd-palette__avatar--archived]="archived()"
      >
        <openclaw-agent-identity-avatar [agent]="avatar" />
        @if (owner(); as owner) {
          <span class="cmd-palette__owner"><openclaw-session-owner-avatar [owner]="owner" /></span>
        }
      </span>
    } @else if (item().pluginId; as pluginId) {
      <app-plugin-art-tile
        tileClass="cmd-palette__plugin-icon"
        [slug]="pluginId"
        [name]="item().label"
        [iconUrl]="pluginIconUrls()[pluginId]"
        [registerIcon]="registerPluginIcon()"
        (iconError)="onPluginIconError()?.(pluginId)"
      />
    } @else {
      <span class="nav-item__icon" aria-hidden="true">
        @if (item().id === "panel-custodian") {
          <openclaw-theme-branding-icon />
        } @else {
          <svg [appIcon]="icon()"></svg>
        }
      </span>
    }
    <span class="cmd-palette__item-copy">
      <span class="cmd-palette__item-heading">
        <span class="cmd-palette__item-title" [class.cmd-palette__item-title--archived]="archived()"
          ><app-palette-text [parts]="title()"
        /></span>
        @if (updated(); as updated) {
          <span class="cmd-palette__item-time">{{ updated }}</span>
        }</span
      >&ngsp;
      @if (item().session) {
        <span class="cmd-palette__item-meta"
          >{{ agentName() }}
          @if (ownedBy(); as ownedBy) {
            <span aria-hidden="true"> · </span>{{ ownedBy }}
          }</span
        >&ngsp;
      }
      @if (item().description) {
        <span class="cmd-palette__item-desc"><app-palette-text [parts]="description()" /></span>
      }
    </span>
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommandPaletteResult {
  readonly item = input.required<CommandPaletteItem>();
  /** What was searched, to mark it. */
  readonly query = input.required<string>();
  readonly agent = input<GatewayAgentRow>();
  readonly identity = input<AgentIdentityResult | null>();
  readonly pluginIconUrls = input<Readonly<Record<string, string>>>({});
  readonly registerPluginIcon = input<RegisterPluginIcon>();
  readonly onPluginIconError = input<(pluginId: string) => void>();

  protected readonly icon = computed(() => iconFor(this.item().icon));
  protected readonly archived = computed(() => this.item().category === "archived");
  protected readonly title = computed(() => highlightMatch(this.item().label, this.query()));
  protected readonly description = computed(() => {
    const { description, session } = this.item();
    return description
      ? (session ? highlightSnippet : highlightMatch)(description, this.query())
      : [];
  });
  protected readonly updated = computed(() => {
    const updatedAt = this.item().session?.updatedAt;
    return updatedAt ? formatRelativeTimestamp(updatedAt, { fallback: "" }) : "";
  });
  protected readonly avatar = computed(() => {
    const agent = this.agent();
    const identity = this.identity();
    return agent
      ? {
          id: agent.id,
          avatar: resolveAgentAvatarUrl(agent, identity),
          textAvatar: resolveAgentTextAvatar(agent, identity),
        }
      : null;
  });
  protected readonly agentName = computed(() => {
    const agent = this.agent();
    return agent ? normalizeAgentLabel(agent, this.identity()) : "";
  });
  protected readonly owner = computed(() => {
    const actor = this.item().session?.owner?.actor;
    return actor?.id ? { ...actor, id: actor.id } : null;
  });
  protected readonly ownedBy = computed(() => {
    const owner = this.owner();
    return owner ? t("sessionsView.ownedBy", { name: owner.label || owner.id }) : "";
  });
}
