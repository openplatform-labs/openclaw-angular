import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  signal,
} from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import launch from "@carbon/icons/es/launch/16.js";
import { createDockLayout } from "@ui/components/dock-layout.ts";
import { createDockPanelLayout } from "@ui/components/dock-panel-layout.ts";
import { flag } from "../../app/shared/carbon/carbon-element";
import { CdsButton } from "../../app/shared/carbon/elements/button";
import { DockPanel, readDock } from "../../app/shared/panel/dock";
import { PanelEmptyState } from "../../app/shared/panel/empty-state";
import {
  PanelLoadingSkeleton,
  type PanelSkeletonVariant,
} from "../../app/shared/panel/loading-skeleton";
import { PanelHeader } from "../../app/shared/panel/panel-header";
import { PanelRefreshStatus } from "../../app/shared/panel/refresh-status";
import { PanelDivider } from "../../app/shared/panel/resizable-divider";
import {
  PanelNewControl,
  type PanelTab,
  PanelTabIcon,
  type PanelTabMove,
  PanelTabStrip,
} from "../../app/shared/panel/tab-strip";
import { ErrorDetails } from "../../app/shared/ui/error-details";
import { IconButton } from "../../app/shared/ui/icon-button";
import { iconFor } from "../../app/shared/ui/icons";
import { GalleryState } from "../gallery-state";

let ids = 0;
const tab = (label: string, more: Partial<PanelTab> = {}): PanelTab => {
  const id = `gallery-tab-${(ids += 1)}`;
  return { id, domId: id, label, closeLabel: `Close ${label}`, icon: iconFor("terminal"), ...more };
};
const audio = (muted: boolean, audible: boolean) => ({
  muted,
  audible,
  label: muted ? "Unmute tab" : "Mute tab",
  toggle: async () => undefined,
});

/** A strip that does what its owner would do. */
@Component({
  selector: "gallery-tabs",
  imports: [PanelNewControl, PanelTabIcon, PanelTabStrip],
  template: `
    <app-panel-tab-strip
      [reorderable]="reorderable()"
      [separateTabs]="separated()"
      [tabs]="tabs()"
      [activeId]="activeId()"
      [controls]="panelId"
      [newLabel]="fixed() ? undefined : 'New tab'"
      (tabSelect)="activeId.set($event.id)"
      (tabClose)="close($event)"
      (tabMove)="move($event)"
      (newTab)="open()"
    >
      @if (letters()) {
        <ng-template [panelTabIcon]="tabs()" let-tab>
          <span class="letter">{{ tab.label.charAt(0) }}</span>
        </ng-template>
        <ng-template panelNewControl>
          <button class="control" type="button" (click)="open()">All files</button>
        </ng-template>
      }
    </app-panel-tab-strip>
    <span class="sr-only" role="tabpanel" [id]="panelId" [attr.aria-labelledby]="activeId()"></span>
  `,
  styles: `
    :host {
      display: flex;
      min-width: 0;
    }

    .letter {
      display: grid;
      place-items: center;
      width: 16px;
      height: 16px;
      border-radius: var(--radius-full);
      background: var(--surface-selected-hover);
      font-size: 10px;
    }

    .control {
      height: 28px;
      padding: 0 8px;
      border: 0;
      border-radius: var(--radius-md);
      background: transparent;
      color: var(--link);
      font-size: var(--control-ui-text-sm);
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryTabs {
  readonly initial = input.required<readonly PanelTab[]>();
  readonly active = input(0);
  readonly reorderable = input(true);
  readonly separated = input(false, { transform: flag });
  readonly letters = input(false, { transform: flag });
  readonly fixed = input(false, { transform: flag });
  protected readonly tabs = linkedSignal(() => this.initial());
  protected readonly activeId = linkedSignal(() => this.initial()[this.active()]?.id ?? null);
  protected readonly panelId = `gallery-tabpanel-${(ids += 1)}`;

  protected close(id: string): void {
    const index = this.tabs().findIndex((entry) => entry.id === id);
    this.tabs.update((tabs) => tabs.filter((entry) => entry.id !== id));
    if (this.activeId() === id) {
      this.activeId.set((this.tabs()[index] ?? this.tabs().at(-1))?.id ?? null);
    }
  }

  protected open(): void {
    const added = tab("New tab");
    this.tabs.update((tabs) => [...tabs, added]);
    this.activeId.set(added.id);
  }

  protected move({ sourceId, targetId, placement }: PanelTabMove): void {
    this.tabs.update((tabs) => {
      const source = tabs.find((entry) => entry.id === sourceId);
      const others = tabs.filter((entry) => entry.id !== sourceId);
      const target = others.findIndex((entry) => entry.id === targetId);
      return source && target >= 0
        ? others.toSpliced(placement === "after" ? target + 1 : target, 0, source)
        : tabs;
    });
  }
}

type Placement = "bottom" | "right" | "main";

function createDock(name: string, defaultDock: Placement) {
  const revision = signal(0);
  const layout = createDockLayout<Placement>({
    layout: createDockPanelLayout<Placement>({
      storageKey: `gallery.${name}.panel`,
      minHeight: 110,
      minWidth: 150,
      defaultDock,
      supportedDocks: ["bottom", "right", "main"],
      defaultHeight: 190,
      defaultWidth: 210,
    }),
    reservationPrefix: `gallery-${name}`,
    isAvailable: () => true,
    notify: () => revision.update((value) => value + 1),
  });
  layout.connect();
  layout.setOpen(true, false);
  inject(DestroyRef).onDestroy(() => layout.dispose());
  return {
    layout,
    view: computed(() => {
      revision();
      return readDock(layout);
    }),
  };
}

@Component({
  selector: "gallery-panel",
  imports: [
    CdsButton,
    DockPanel,
    ErrorDetails,
    GalleryState,
    GalleryTabs,
    IconButton,
    PanelDivider,
    PanelEmptyState,
    PanelHeader,
    PanelLoadingSkeleton,
    PanelRefreshStatus,
  ],
  templateUrl: "./panel.html",
  styles: `
    /* The docks are fixed to the window. Here the box takes its place. */
    .window {
      position: relative;
      contain: layout paint;
      height: 460px;
      border: 1px solid var(--border);
      background: var(--bg-content);
    }

    .page {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      padding: var(--space-3);
    }

    .content {
      flex: 1;
      min-height: 0;
      padding: var(--space-3);
      overflow: auto;
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }

    .strips {
      display: grid;
      gap: var(--space-3);
      min-width: 0;
    }

    .boxes {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
      gap: var(--space-4);
    }

    .box {
      position: relative;
      display: flex;
      flex-direction: column;
      min-width: 0;
      border: 1px solid var(--border);
    }

    .tall {
      min-height: 420px;
    }

    .low {
      height: 200px;
    }

    h3 {
      margin: 0;
      padding: 6px 10px;
      border-bottom: 1px solid var(--border);
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
      font-weight: 400;
    }

    .split {
      display: flex;
      height: 160px;
      border: 1px solid var(--border);

      > div {
        min-width: 0;
        min-height: 0;
        overflow: hidden;
        color: var(--muted);
        font-size: var(--control-ui-text-sm);
      }

      &.rows {
        flex-direction: column;
      }
    }

    .alerts {
      display: grid;
      gap: var(--space-3);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class PanelSection {
  protected readonly icons = {
    close,
    launch,
    globe: iconFor("globe"),
    terminal: iconFor("terminal"),
  };
  protected readonly terminal = createDock("terminal", "bottom");
  protected readonly browser = createDock("browser", "right");
  protected readonly placements: readonly Placement[] = ["bottom", "right", "main"];

  protected readonly sessions = [
    tab("zsh"),
    tab("node", { badge: "Agent" }),
    tab("python3", { className: "is-exited", statusLabel: "Exited" }),
  ];
  protected readonly pages = [tab("Example Domain", { icon: iconFor("globe") })];
  protected readonly states = [
    tab("Active"),
    tab("Fixed", { closable: false }),
    tab("Cannot close", { closeDisabled: true }),
    tab("Connecting", { className: "is-connecting", statusLabel: "Connecting" }),
    tab("Ended", { className: "is-exited", statusLabel: "Exited (code 1)" }),
    tab("Agent", { badge: "Agent" }),
    tab("A label that is far too long for a tab"),
  ];
  protected readonly sounds = [
    tab("Music", { audio: audio(false, true), icon: iconFor("globe") }),
    tab("Muted", { audio: audio(true, false), icon: iconFor("globe") }),
    tab("Silent", { audio: audio(false, false), icon: iconFor("globe") }),
    tab("Mail", { icon: iconFor("mail") }),
  ];
  protected readonly many = Array.from({ length: 14 }, (_, index) => tab(`Session ${index + 1}`));
  protected readonly groups = [
    tab("Chat", { closable: false }),
    tab("First page", { group: "browser", icon: iconFor("globe") }),
    tab("Second page", { group: "browser", icon: iconFor("globe") }),
    tab("Files", { group: "files" }),
    tab("Terminal", { group: "terminal" }),
  ];
  protected readonly files = [tab("README.md"), tab("package.json")];
  protected readonly single = [tab("Only one")];
  protected readonly none: readonly PanelTab[] = [];

  protected readonly column = signal(0.4);
  protected readonly row = signal(0.5);
  protected readonly presentations = [undefined, "desktop", "mobile"] as const;
  protected readonly variants: readonly PanelSkeletonVariant[] = [
    "board",
    "browser",
    "browser-viewport",
    "chat",
    "desktop",
    "discussion",
    "document",
    "file-list",
    "files",
    "review",
    "terminal",
  ];
  protected readonly loaded = {
    error: null,
    hasLoaded: true,
    stale: false,
    awaitingGateway: false,
  };
  protected readonly failure = new Error("Synthetic failure while the page was loaded");

  protected start(dock: Placement): void {
    this.terminal.layout.setDock(dock);
    this.terminal.layout.setOpen(true);
  }
}
