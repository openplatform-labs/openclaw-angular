import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  createEnvironmentInjector,
  DestroyRef,
  EnvironmentInjector,
  inject,
  signal,
} from "@angular/core";
import type { CronCompactJob, CronJob } from "@ui/api/types.ts";
import type { ControlUiBuildInfo } from "@ui/build-info.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { automationRecovery } from "@ui/lib/cron/reset-recovery.ts";
import { templateCategories } from "@ui/lib/template-categories.ts";
import type { TemplateReferenceIntent } from "../../app/chat/transcript/view/transcript-surface";
import { APPLICATION_GATEWAY, GatewayService } from "../../app/core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { IconDirective } from "../../app/shared/carbon/icon.directive";
import {
  AutomationCard,
  AutomationCardClock,
  AutomationCardCopy,
} from "../../app/shared/cards/automation-card";
import { AutomationResetReviewPanel } from "../../app/shared/cards/automation-reset-review";
import {
  AutomationRowMenu,
  type AutomationMenuPoint,
} from "../../app/shared/cards/automation-row-menu";
import { BuildLabel } from "../../app/shared/cards/build-label";
import {
  CapacityMeter,
  type CapacityMeterTone,
  type CapacityMeterValue,
} from "../../app/shared/cards/capacity-meter";
import { CatalogPageSentinel } from "../../app/shared/cards/catalog-page-sentinel";
import { registryCategoryIcon, templateCategoryIcon } from "../../app/shared/cards/category-icons";
import { CronJobsPagination } from "../../app/shared/cards/cron-jobs-pagination";
import { PluginArtwork } from "../../app/shared/cards/plugin-artwork";
import { PluginSvgIcon } from "../../app/shared/cards/plugin-svg-icon";
import {
  SkillFileHovercard,
  type SkillFileOpening,
} from "../../app/shared/cards/skill-file-hovercard";
import {
  TemplateReference,
  TemplateReferenceDialog,
} from "../../app/shared/cards/template-reference";
import { createCardsContext } from "../../app/shared/cards/testing/cards-context";
import { WorkerCapacity, workerCapacity } from "../../app/shared/cards/worker-capacity";
import { WorkspaceIcon } from "../../app/shared/cards/workspace-icon";
import { TemplateArtwork } from "../../app/shared/content-views/template-artwork-view";
import { DialogHost } from "../../app/shared/dialogs/dialog-host";
import { ModalDialog } from "../../app/shared/dialogs/modal-dialog";
import { ToastHost } from "../../app/shared/dialogs/toast-host";
import { Menu, type MenuEntry } from "../../app/shared/floating/menu";
import { MenuTrigger } from "../../app/shared/floating/menu-trigger.directive";
import { IconButton } from "../../app/shared/ui/icon-button";
import { GalleryState } from "../gallery-state";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const forever = () => new Promise<never>(() => undefined);

const DROP = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#0f62fe" d="M12 2s8 9 8 14a8 8 0 0 1-16 0c0-5 8-14 8-14z"/><circle cx="12" cy="16" r="3" fill="#fff"/></svg>`;
const DROP_URL = `data:image/svg+xml,${encodeURIComponent(DROP)}`;

/** The gateway would send this. */
function servePictures(): () => void {
  const { fetch } = globalThis;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (!/icon/u.test(url.pathname)) {
      return fetch(input, init);
    }
    if (url.pathname.includes("slow")) {
      return forever();
    }
    return url.pathname.includes("missing")
      ? new Response(null, { status: 404 })
      : new Response(DROP, { headers: { "content-type": "image/svg+xml" } });
  };
  return () => (globalThis.fetch = fetch);
}

const job = (id: string, name: string, more: Partial<CronJob> = {}) =>
  ({
    id,
    name,
    enabled: true,
    createdAtMs: 0,
    updatedAtMs: 1,
    configRevision: `revision-${id}`,
    schedule: { kind: "cron", expr: "0 9 * * *" },
    sessionTarget: "isolated",
    wakeMode: "now",
    payload: { kind: "agentTurn", message: "Go" },
    state: {},
    ...more,
  }) as CronJob;

const jobs = [
  job("digest", "Morning digest"),
  job("report", "Travel report for the whole of next year with every connection", {
    enabled: false,
  }),
  job("shared", "Nothing is possible with this one", { configRevision: undefined }),
  job("backup", "Backup"),
];

const paused = [
  { id: "one", name: "Morning digest", revision: "1", wasEnabled: true },
  { id: "two", name: "Travel report", revision: "2", wasEnabled: false },
  { id: "three", name: "Folder monitor", revision: "3", wasEnabled: true, recreate: true },
  ...Array.from({ length: 9 }, (_, index) => ({
    id: `more-${index}`,
    name: `Reminder ${index + 1}`,
    revision: "1",
    wasEnabled: true,
  })),
];

const SKILL = `---
name: release-notes
description: "Writes the notes for a release"
version: 2
enabled: true
---

# Release notes

- Read the [changelog](CHANGELOG.md) from the last tag on.
- Group what users notice; leave the rest out, because nobody reads a list of every single commit.

## Format

One sentence for each change.
`;

const template = (packageName: string, displayName: string, summary: string) => ({
  packageName,
  displayName,
  summary,
  ownerHandle: "ada",
  channel: "community",
  iconUrl: packageName.endsWith("plain") ? undefined : DROP_URL,
});
const templates = [
  template(
    "@ada/release-captain",
    "Release captain",
    "Prepares each release from the first draft of the notes to the last check, asks before anything is published, and keeps a list of what is left to do until everyone has signed off on it.",
  ),
  template("@ada/plain", "Garden diary", "Notes what grows."),
];

const app = createCardsContext({
  request: async (method, params) => {
    const { id, path, query } = params as Record<"id" | "path" | "query", string | undefined>;
    await pause(150);
    switch (method) {
      case "cron.get":
        return jobs.find((entry) => entry.id === id);
      case "cron.run":
        return { ok: true, enqueued: true, runId: "run-1" };
      case "skills.files.get":
        if (path?.includes("slow")) {
          return forever();
        }
        if (path?.includes("missing")) {
          throw new Error("missing");
        }
        return {
          path,
          name: "release-notes",
          content: path?.includes("long") ? SKILL + "Line of text\n".repeat(600) : SKILL,
        };
      case "templates.catalog.search":
        return query?.includes("slow") ? forever() : { entries: templates };
      default:
        return forever();
    }
  },
});

type ReviewCase = {
  label: string;
  scopes?: string[];
  jobs?: typeof paused;
  fails?: boolean;
  restore?: "succeeds" | "fails" | "waits";
};
const REVIEWS: ReviewCase[] = [
  { label: "Paused automations", jobs: paused },
  { label: "One, and it can come back", jobs: paused.slice(0, 1) },
  { label: "None of them can be turned on here", jobs: paused.slice(2, 3) },
  { label: "Could not be checked", jobs: paused.slice(0, 2), scopes: ["operator.write"] },
  { label: "Loading failed", fails: true },
  { label: "Restoring", jobs: paused.slice(0, 2), restore: "waits" },
  { label: "Restored, but one was skipped", jobs: paused.slice(0, 3), restore: "succeeds" },
  { label: "Restoring failed", jobs: paused.slice(0, 2), restore: "fails" },
];

const BUILD: ControlUiBuildInfo = {
  version: "2026.12.4",
  commit: "e8cbc62f0123456789abcdef0123456789abcdef",
  commitAt: "2026-12-20T12:00:00.000Z",
  builtAt: "2026-12-20T12:30:00.000Z",
  branch: "feat/größe",
  dirty: true,
  release: false,
  buildId: "gallery",
};

@Component({
  selector: "gallery-cards",
  imports: [
    AutomationCard,
    AutomationCardClock,
    AutomationCardCopy,
    AutomationRowMenu,
    BuildLabel,
    CapacityMeter,
    CatalogPageSentinel,
    CronJobsPagination,
    DialogHost,
    GalleryState,
    IconButton,
    IconDirective,
    Menu,
    MenuTrigger,
    ModalDialog,
    NgComponentOutlet,
    PluginArtwork,
    PluginSvgIcon,
    SkillFileHovercard,
    TemplateArtwork,
    TemplateReference,
    TemplateReferenceDialog,
    ToastHost,
    WorkerCapacity,
    WorkspaceIcon,
  ],
  providers: [{ provide: APPLICATION_CONTEXT, useValue: app.context }],
  template: `
    <gallery-state label="Categories of the plugin registry and of the templates">
      <div class="icons">
        @for (icon of categories; track $index) {
          <svg [appIcon]="icon"></svg>
        }
      </div>
    </gallery-state>

    <gallery-state label="Capacity">
      <div class="row">
        @for (meter of meters; track $index) {
          <app-capacity-meter [tone]="meter.tone" [value]="meter.value" [label]="meter.label" />
        }
      </div>
      <div class="wide">
        <app-capacity-meter tone="accent" label="Memory" [value]="{ percent: 62 }" />
      </div>
      <div class="row">
        @for (capacity of capacities(); track $index) {
          <span class="device" [attr.title]="capacity?.title">
            @if (capacity) {
              <app-worker-capacity [capacity]="capacity" />
              @if (capacity.slots) {
                {{ capacity.label }}
              }
            } @else {
              Says nothing
            }
          </span>
        }
      </div>
    </gallery-state>

    <gallery-state label="Automation cards">
      <div class="columns">
        <app-automation-card label="Automations">
          @for (job of jobs; track job.id) {
            <div class="automation">
              <app-automation-card-clock tile />
              <div appAutomationCardCopy [heading]="job.name" detail="Every day at 9:00"></div>
            </div>
          }
        </app-automation-card>
        <app-automation-card>
          <div class="automation">
            <app-automation-card-clock />
            <a
              appAutomationCardCopy
              truncate
              href="#automation"
              detail="Every day at 9:00 in the time zone of the person who made it"
              [heading]="jobs[1]!.name"
            ></a>
          </div>
        </app-automation-card>
      </div>
    </gallery-state>

    <gallery-state label="Row menu">
      <ul class="list">
        @for (job of jobs; track job.id) {
          <li (contextmenu)="openMenu($event, job.id)">
            <span>{{ job.name }}</span>
            <button
              appIconButton
              aria-haspopup="menu"
              [attr.aria-expanded]="menuPoint()?.id === job.id"
              [attr.data-more]="job.id"
              [label]="'More for ' + job.name"
              [icon]="icons.more"
              [size]="28"
              (click)="openMenu($event, job.id)"
            ></button>
          </li>
        }
      </ul>
      <app-automation-row-menu
        [(point)]="menuPoint"
        [job]="menuJob()"
        [currentJob]="findJob"
        [unread]="menuPoint()?.id === 'backup'"
        (navigate)="log.set('Navigate to ' + $event)"
        (removed)="log.set('Removed ' + $event)"
      />
      <output>{{ log() }}</output>
    </gallery-state>

    <gallery-state label="More automations">
      <div class="stack">
        <app-cron-jobs-pagination
          [hasMore]="shown() < 45"
          [shown]="shown()"
          [total]="45"
          [loadingMore]="loadingMore()"
          (loadMore)="loadMore()"
        />
        <app-cron-jobs-pagination hasMore loadingMore [shown]="20" [total]="45" />
        <app-cron-jobs-pagination [hasMore]="true" loading [shown]="20" [total]="45" />
        <app-cron-jobs-pagination [hasMore]="false" [shown]="3" [total]="2" />
      </div>
    </gallery-state>

    <gallery-state label="The next page comes before the end is reached">
      <div class="content pages" tabindex="0" role="group" aria-label="Pages">
        @for (page of pages(); track page) {
          <p>Page {{ page }}</p>
        }
        <app-catalog-page-sentinel [page]="pages().length" (loadMore)="nextPage()" />
      </div>
    </gallery-state>

    <gallery-state label="Plugin artwork: there, loading, none; the mask: there, broken, none">
      <div class="icons large">
        @for (id of ["drop", "slow", "missing"]; track id) {
          <span class="box">
            <app-plugin-artwork [pluginId]="id"
              ><svg [appIcon]="icons.plug"></svg
            ></app-plugin-artwork>
          </span>
        }
        <app-plugin-svg-icon icon="plug" [iconSvg]="drop" [size]="24" />
        <app-plugin-svg-icon icon="plug" iconSvg="data:image/svg+xml,broken" [size]="24" />
        <app-plugin-svg-icon icon="star" filled [size]="24" />
        <app-plugin-svg-icon icon="star" />
      </div>
    </gallery-state>

    <gallery-state label="Template artwork">
      <div class="icons large">
        <span class="box"><app-template-artwork packageName="@ada/drop" [source]="drop" /></span>
        @for (name of ["@ada/a", "@ada/b", "@ada/c"]; track name) {
          <span class="box"><app-template-artwork [packageName]="name" /></span>
        }
      </div>
    </gallery-state>

    <gallery-state label="Workspace icon: there, loading, none, with its own fallback">
      <div class="icons large">
        @for (name of ["drop", "slow", "missing"]; track name) {
          <span class="box"><openclaw-workspace-icon [source]="workspace(name)" /></span>
        }
        <span class="box">
          <openclaw-workspace-icon [source]="null">
            <svg [appIcon]="icons.box"></svg>
          </openclaw-workspace-icon>
        </span>
      </div>
    </gallery-state>

    <gallery-state label="Build label">
      <div class="stack">
        <div class="footer">
          Settings
          <app-build-label
            data-build="development"
            variant="settings"
            gatewayVersion="2026.12.3"
            [build]="build"
            (navigate)="log.set('About')"
          />
        </div>
        <div class="footer">
          Settings
          <app-build-label variant="settings" [build]="release" />
        </div>
        <div>
          <button type="button" class="plain" [appMenuTrigger]="identity">Identity menu</button>
          <app-menu #identity label="Identity" [items]="identityItems(about)" />
          <ng-template #about>
            <app-build-label
              class="menu-build"
              variant="identity"
              gatewayVersion="2026.12.3"
              [build]="build"
            />
          </ng-template>
        </div>
      </div>
    </gallery-state>

    <gallery-state label="Skill files in a conversation">
      <div
        class="links"
        [appSkillFileHovercard]="{ client, agentId: 'main', sessionKey: 'main' }"
        (skillFileOpened)="openSkill($event)"
      >
        @for (link of skills; track link.path) {
          <a href="#" [attr.data-file-path]="link.path" data-file-line="8">{{ link.label }}</a>
        }
      </div>
    </gallery-state>

    <gallery-state label="Links to templates in a conversation">
      <div class="links">
        @for (name of templateLinks; track name) {
          <a
            #link
            href="#"
            [attr.data-template-package]="name"
            (pointerenter)="refer($event, link)"
            (focusin)="refer($event, link)"
            (click)="refer($event, link)"
            >{{ name }}</a
          >
        }
      </div>
      <app-template-reference
        sessionKey="main"
        [intent]="reference()"
        (dismissed)="reference.set(null)"
      >
        <ng-template appTemplateReferenceDialog let-name let-closed="closed">
          <openclaw-modal-dialog [label]="name" (modalCancel)="closed()">
            <div class="dialog">
              <h2>{{ name }}</h2>
              <button type="button" class="plain" (click)="closed()">Close</button>
            </div>
          </openclaw-modal-dialog>
        </ng-template>
      </app-template-reference>
    </gallery-state>

    @for (review of reviews; track review.label) {
      <gallery-state [label]="'After an ID reset: ' + review.label">
        <ng-container
          [ngComponentOutlet]="resetReview"
          [ngComponentOutletEnvironmentInjector]="review.injector"
        />
      </gallery-state>
    }
    <openclaw-dialog-host />
    <openclaw-toast-host />
  `,
  styles: `
    .row,
    .icons,
    .links {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4);
      align-items: center;
    }

    .icons > svg {
      width: 18px;
      height: 18px;
    }

    .large {
      color: var(--accent);
    }

    .box {
      display: inline-grid;
      place-items: center;
      width: 40px;
      height: 40px;
      padding: 6px;
      border: 1px solid var(--border);
      border-radius: 8px;

      > app-plugin-artwork > svg {
        width: 20px;
        height: 20px;
      }
    }

    .wide {
      --capacity-meter-width: 100%;
      --capacity-meter-height: 4px;

      width: min(100%, 260px);
      margin-block: var(--space-3);
    }

    .device {
      display: inline-flex;
      gap: 8px;
      align-items: center;
      font-size: var(--control-ui-text-sm);
    }

    .columns {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
      gap: var(--space-4);
      align-items: start;
    }

    .automation {
      display: grid;
      grid-template-columns: 30px minmax(0, 1fr);
      align-items: center;
    }

    .automation > a {
      text-decoration: none;
    }

    .list {
      max-width: 420px;
      margin: 0;
      padding: 0;
      list-style: none;

      > li {
        display: flex;
        gap: 8px;
        align-items: center;
        justify-content: space-between;
      }
    }

    .stack {
      display: grid;
      gap: var(--space-3);
      max-width: 520px;
    }

    .pages {
      height: 120px;
      max-width: 520px;
      overflow: auto;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      padding-inline: var(--space-3);
    }

    .footer {
      display: flex;
      gap: 12px;
      align-items: center;
      width: min(100%, 320px);
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
    }

    .menu-build {
      max-width: 220px;
      padding: 6px 8px;
    }

    .plain {
      min-height: 32px;
      padding: 0 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--text);
      font: inherit;
    }

    .dialog {
      padding: var(--space-6);
      background: var(--popover);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class CardsSection {
  protected readonly icons = {
    more: iconData.moreHorizontal,
    plug: iconData.plug,
    box: iconData.box,
  };
  protected readonly categories = [
    ...templateCategories.map(([slug]) => templateCategoryIcon(slug)!),
    ...[
      "database",
      "code-xml",
      "files",
      "calendar-days",
      "wallet-cards",
      "megaphone",
      "chart-no-axes-combined",
      "workflow",
      "book-open",
      "package",
      "unknown",
    ].map(registryCategoryIcon),
  ];

  protected readonly meters: {
    tone: CapacityMeterTone;
    value: CapacityMeterValue;
    label: string;
  }[] = [
    { tone: "ok", value: { percent: 35 }, label: "35 %" },
    { tone: "warn", value: { percent: 85 }, label: "85 %" },
    { tone: "danger", value: { percent: 130 }, label: "Over the limit" },
    { tone: "stale", value: { percent: 50 }, label: "Old value" },
    { tone: "accent", value: { total: 4, used: 1 }, label: "1 of 4" },
    { tone: "warn", value: { total: 12, used: 12 }, label: "12 of 12" },
    { tone: "accent", value: { total: 40, used: 13 }, label: "13 of 40" },
    { tone: "stale", value: { total: 6, used: null }, label: "Unknown" },
  ];
  protected readonly capacities = signal([
    workerCapacity({ workerSlots: { available: 3, total: 4 }, unavailable: false }),
    workerCapacity({ workerSlots: { available: 0, total: 4 }, unavailable: false }),
    workerCapacity({ workerSlots: { available: 2, total: 4 }, unavailable: true }),
    workerCapacity({ capabilities: ["codex.exec-server"], unavailable: false }),
    workerCapacity({ unavailable: false }),
  ]);

  protected readonly jobs = jobs;
  protected readonly log = signal("");
  protected readonly menuPoint = signal<AutomationMenuPoint | null>(null);
  protected readonly menuJob = () => this.findJob(this.menuPoint()?.id ?? "");
  protected readonly findJob = (id: string) =>
    jobs.find((entry) => entry.id === id) as CronCompactJob | undefined;

  protected readonly shown = signal(20);
  protected readonly loadingMore = signal(false);
  protected readonly pages = signal([1, 2]);

  protected readonly drop = DROP_URL;
  protected readonly build = BUILD;
  protected readonly release = { ...BUILD, release: true, commit: null, builtAt: null };

  protected readonly client = app.context.gateway.snapshot.client;
  protected readonly skills = [
    { label: "release-notes", path: "/skills/release-notes/SKILL.md" },
    {
      label: "long file, long path",
      path: "/Users/ada/projects/analytical-engine/.agents/skills/a-very-long-name/long/SKILL.md",
    },
    { label: "loading", path: "/skills/slow/SKILL.md" },
    { label: "not available", path: "/skills/missing/SKILL.md" },
    { label: "another file", path: "/skills/README.md" },
  ];
  protected readonly templateLinks = [
    ...templates.map((entry) => entry.packageName),
    "@ada/gone",
    "@ada/slow",
  ];
  protected readonly reference = signal<TemplateReferenceIntent | null>(null);

  protected readonly resetReview = AutomationResetReviewPanel;
  protected readonly reviews: { label: string; injector: EnvironmentInjector }[];

  constructor() {
    const parent = inject(EnvironmentInjector);
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(servePictures());
    this.reviews = REVIEWS.map((review) => {
      let jobs = review.jobs ?? [];
      const { gateway } = createCardsContext({
        scopes: review.scopes,
        request: (method) => {
          if (method === "cron.listSuspended" && !review.fails) {
            return { jobs };
          }
          if (method === "cron.reauthorize" && review.restore !== "fails") {
            if (review.restore === "waits") {
              return forever();
            }
            jobs = jobs.slice(2);
            return {
              restored: [{ id: "one", enabled: true }],
              skipped: [{ id: "two", reason: "changed" }],
            };
          }
          throw new Error("Not now");
        },
      });
      if (review.restore) {
        // As soon as the panel has loaded the list.
        const recovery = automationRecovery(gateway);
        const stop = recovery.subscribe(() => {
          if (recovery.state.jobs.length > 0 && !recovery.state.busy) {
            queueMicrotask(stop);
            void recovery.restore(async () => true);
          }
        });
        destroyRef.onDestroy(stop);
      }
      const injector = createEnvironmentInjector(
        [GatewayService, { provide: APPLICATION_GATEWAY, useValue: gateway }],
        parent,
      );
      destroyRef.onDestroy(() => injector.destroy());
      return { label: review.label, injector };
    });
  }

  protected openMenu(event: MouseEvent, id: string): void {
    event.preventDefault();
    const anchor = document.querySelector<HTMLElement>(`[data-more="${id}"]`)!;
    const { left, bottom } = anchor.getBoundingClientRect();
    const byMouse = event.type === "contextmenu";
    this.menuPoint.set({
      id,
      anchor,
      x: byMouse ? event.clientX : left,
      y: byMouse ? event.clientY : bottom,
    });
  }

  protected async loadMore(): Promise<void> {
    this.loadingMore.set(true);
    await pause(1_000);
    this.shown.set(45);
    this.loadingMore.set(false);
  }

  protected nextPage(): void {
    this.pages.update((pages) => (pages.length < 20 ? [...pages, pages.length + 1] : pages));
  }

  protected workspace(name: string) {
    return { routeUrl: `/workspace-icon/${name}`, authTokens: [], authReady: true };
  }

  protected identityItems(
    content: Extract<MenuEntry, { kind: "content" }>["content"],
  ): MenuEntry[] {
    return [
      { id: "settings", label: "Settings" },
      { kind: "separator", id: "line" },
      { kind: "content", id: "about", content },
    ];
  }

  protected openSkill({ file, line }: SkillFileOpening): void {
    this.log.set(`Open ${file.path} at line ${line}`);
  }

  protected refer(event: Event, anchor: HTMLAnchorElement): void {
    event.preventDefault();
    const { client } = this;
    if (client) {
      this.reference.set({ anchor, client, sessionKey: "main", type: event.type });
    }
  }
}
