import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { BOARD_SIZE_PRESETS } from "@ui/components/board/board-widget-cell-options.ts";
import { registerBoardEnglish } from "@ui/i18n/locales/en-board.ts";
import type { BoardTab, BoardWidget } from "@ui/lib/board/types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { MenuEntry } from "../../../shared/floating/menu-types";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerBoardEnglish);

@Component({
  selector: "app-board-widget-menu-empty",
  template: `{{ "board.widget.noOtherTabs" | t }}`,
  imports: [TranslatePipe],
  host: { class: "board-widget__menu-empty" },
  styles: `
    :host {
      display: block;
      padding: 5px 9px;
      color: var(--muted);
      font-size: calc(11px * var(--control-ui-text-scale));
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class BoardWidgetMenuEmpty {}

/**
 * What can be done with one widget of a dashboard: `move:<tab>`, `resize:<preset>`, `height:auto`
 * and `remove`. Port of boardWidgetMenuEntries in ui/src/components/board/board-widget-menu.tsx.
 */
export function boardWidgetMenuEntries(params: {
  readonly widget: BoardWidget;
  readonly tabs: readonly BoardTab[];
  readonly disabled: boolean;
}): readonly MenuEntry[] {
  const { disabled, widget } = params;
  const tabs = params.tabs.filter((tab) => tab.tabId !== widget.tabId);
  return [
    { kind: "heading", id: "move-heading", label: t("board.widget.moveToTab") },
    ...tabs.map((tab) => ({ id: `move:${tab.tabId}`, label: tab.title, disabled })),
    ...(tabs.length
      ? []
      : [
          {
            kind: "content" as const,
            id: "no-tabs",
            content: { component: BoardWidgetMenuEmpty },
          },
        ]),
    { kind: "heading", id: "resize-heading", label: t("board.widget.resize") },
    ...Object.entries(BOARD_SIZE_PRESETS).map(([label, size]) => ({
      id: `resize:${label}`,
      label: label.toUpperCase(),
      class: "board-widget__preset",
      disabled,
      details: `${size.w}×${size.h}`,
    })),
    ...(widget.contentKind === "html"
      ? [
          {
            id: "height:auto",
            label: t("board.widget.autoHeight"),
            class: "board-widget__preset",
            type: "checkbox" as const,
            checked: widget.heightMode !== "fixed",
            disabled,
          },
        ]
      : []),
    { kind: "separator", id: "separator" },
    {
      id: "remove",
      label: t("board.widget.remove"),
      class: "board-widget__menu-danger",
      variant: "danger",
      disabled,
      icon: iconFor("trash"),
    },
  ];
}

/** What a widget may reach after it was allowed to: servers, tools and data. */
export function boardWidgetCapabilities(widget: BoardWidget): readonly string[] {
  const { declared, grantState } = widget;
  if (grantState !== "granted" || !declared) {
    return [];
  }
  return [
    ...(declared.netOrigins ?? []).map((origin) =>
      t("board.widget.networkCapability", { capability: origin }),
    ),
    ...(declared.tools ?? []).map((tool) =>
      t("board.widget.toolCapability", { capability: tool }),
    ),
    ...(declared.queries ?? []).map((query) =>
      t("board.widget.queryCapability", {
        name: query.name,
        selectors: Object.entries(query.params)
          .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
          .join("; "),
        fields: query.fields.join(", "),
      }),
    ),
  ];
}

/** The same as a list in a menu. Source: BoardGrantedCapabilities with presentation "details". */
@Component({
  selector: "app-board-granted-capabilities",
  imports: [TranslatePipe],
  template: `
    @if (capabilities().length) {
      <div
        class="board-widget__menu-capabilities"
        role="note"
        [attr.aria-label]="'board.widget.activeCapabilities' | t"
      >
        <strong>{{ "board.widget.activeCapabilities" | t }}</strong>
        <ul>
          @for (capability of capabilities(); track $index) {
            <li>{{ capability }}</li>
          }
        </ul>
      </div>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .board-widget__menu-capabilities {
      padding: 0 12px 8px;
      color: var(--muted);
      font-size: calc(11px * var(--control-ui-text-scale));
      overflow-wrap: anywhere;
    }

    ul {
      margin: 4px 0 0;
      padding-inline-start: 16px;
      list-style: disc;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardGrantedCapabilities {
  readonly widget = input.required<BoardWidget>();
  protected readonly capabilities = computed(() => boardWidgetCapabilities(this.widget()));
}

/** Names the widget above its rows in the session menu, with what it may reach. */
@Component({
  selector: "app-board-widget-menu-heading",
  imports: [BoardGrantedCapabilities],
  template: `
    <div class="board-widget__page-menu-heading">
      <strong>{{ widget().title || widget().name }}</strong>
    </div>
    <app-board-granted-capabilities [widget]="widget()" />
  `,
  styles: `
    :host {
      display: contents;
    }

    .board-widget__page-menu-heading {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
    }

    strong {
      overflow: hidden;
      font-size: calc(12px * var(--control-ui-text-scale));
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardWidgetMenuHeading {
  readonly widget = input.required<BoardWidget>();
}
