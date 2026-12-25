import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { fnv1aUtf16 } from "@openclaw-src/shared/fnv1a.js";
import { hasProviderBrandIcon } from "@ui/components/provider-icon-data.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { injectProviderCatalog } from "../../../shared/model/provider-presentation";
import { iconFor } from "../../../shared/ui/icons";

/** The picture of a subagent. Its colour comes from the key of the session. */
@Component({
  selector: "app-subagent-avatar-badge",
  imports: [IconDirective],
  template: `<svg [appIcon]="bot"></svg><ng-content />`,
  host: {
    class: "chat-subagent-avatar",
    "aria-hidden": "true",
    "[style.--subagent-avatar-hue]": "hue()",
  },
  styleUrl: "./styles/subagent-avatar.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubagentAvatarBadge {
  readonly sessionKey = input.required<string>();
  protected readonly hue = computed(() => fnv1aUtf16(this.sessionKey()) % 360);
  protected readonly bot = iconFor("bot");
}

@Component({
  selector: "app-subagent-name",
  imports: [SubagentAvatarBadge],
  template: `@if (sessionKey(); as key) {
      <app-subagent-avatar-badge class="chat-subagent-avatar--inline" [sessionKey]="key" />
    }
    <ng-container>{{ name() }}</ng-container>`,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubagentName {
  readonly name = input.required<string>();
  readonly sessionKey = input<string>();
}

/** The larger picture in the subagent panel and its reader, with a spinner while it works. */
@Component({
  selector: "app-subagent-desktop-avatar",
  imports: [IconDirective],
  template: `
    <svg [appIcon]="bot"></svg>
    @if (working()) {
      <span class="subagents-desktop__spinner"></span>
    }
  `,
  host: {
    class: "subagents-desktop__avatar",
    "aria-hidden": "true",
    "[style.--subagent-hue]": "hue()",
  },
  styleUrl: "./styles/subagent-desktop-avatar.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubagentDesktopAvatar {
  readonly sessionKey = input.required<string>();
  readonly working = input(false);
  protected readonly hue = computed(() => fnv1aUtf16(this.sessionKey()) % 360);
  protected readonly bot = iconFor("bot");
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Cuts a long name in the middle, so that the numbered end of similar names stays readable. */
function splitListName(name: string): { head: string; tail: string } | undefined {
  if (name.length <= 16) {
    return undefined;
  }
  const tail = graphemes.segment(name).containing(name.length - 12)?.index ?? 0;
  const separator = Math.max(
    name.lastIndexOf(" ", tail),
    name.lastIndexOf("-", tail),
    name.lastIndexOf("/", tail),
  );
  const cut = separator >= 0 && separator >= tail - 12 ? separator + 1 : tail;
  return cut > 0 ? { head: name.slice(0, cut), tail: name.slice(cut) } : undefined;
}

@Component({
  selector: "app-subagent-list-name",
  template: `
    @if (parts(); as parts) {
      <span class="subagent-list-name" [attr.title]="name()"
        ><span class="subagent-list-name__head">{{ parts.head }}</span
        ><span class="subagent-list-name__tail">{{ parts.tail }}</span></span
      >
    } @else {
      <ng-container>{{ name() }}</ng-container>
    }
  `,
  host: { style: "display: contents" },
  styles: `
    .subagent-list-name {
      display: flex;
      min-width: 0;
      white-space: pre;
    }

    .subagent-list-name__head {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .subagent-list-name__tail {
      flex: none;
      max-width: 75%;
      overflow: hidden;
      direction: rtl;
      unicode-bidi: plaintext;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubagentListName {
  readonly name = input.required<string>();
  protected readonly parts = computed(() => splitListName(this.name()));
}

/** The model of a subagent. Beside the icon of the provider the short name is enough. */
@Component({
  selector: "app-subagent-model",
  imports: [ProviderIcon],
  template: `
    @if (mark(); as provider) {
      <app-provider-icon [provider]="provider" [size]="14" />
    }
    @if (compact(); as compact) {
      <span aria-hidden="true">{{ compact }}</span>
      <span class="sr-only">{{ label() }}</span>
    } @else {
      <ng-container>{{ label() }}</ng-container>
    }
  `,
  host: { class: "chat-subagents__model", "[attr.title]": "label()" },
  styles: `
    :host {
      display: inline-block;
      min-width: 0;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    app-provider-icon {
      margin-inline-end: 4px;
      vertical-align: -0.15em;
      color: inherit;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubagentModel {
  private readonly catalog = injectProviderCatalog();

  readonly label = input.required<string>();
  readonly compactLabel = input<string>();
  readonly provider = input<string>();

  protected readonly mark = computed(() => {
    const provider = this.provider();
    return provider &&
      (hasProviderBrandIcon(provider) || this.catalog.presentation(provider)?.providerIcon)
      ? provider
      : undefined;
  });
  protected readonly compact = computed(() => {
    const provider = this.mark();
    const compact = this.compactLabel();
    return provider &&
      !this.catalog.presentation(provider)?.providerIcon &&
      compact &&
      compact !== this.label()
      ? compact
      : undefined;
  });
}
