import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from "@angular/core";
import type { SessionDiffFile, SessionsDiffResult } from "@openclaw/gateway-protocol";
import {
  type SessionDiscussionLoader,
  SessionDiscussionPanel,
  SessionDiffPanel,
  type SessionDiffProps,
  SessionDiffSyncMobile,
} from "../../app/chat/side-panel/diff";
import { GalleryState } from "../gallery-state";

const LONG_NAME =
  "quarterly-review-of-regional-calibration-and-extended-verification-final-draft.md";
const BRANCH =
  "feature/field-survey/regional-calibration/verify-observation-receipts-before-autumn-deployment";

const CODE_PATCH = `--- a/src/app/readings.ts
+++ b/src/app/readings.ts
@@ -14,12 +14,13 @@ export class Readings {
   private readonly client = inject(Client);
 
   async load(station: string): Promise<Reading[]> {
-    const rows = await this.client.get(\`/stations/\${station}\`);
-    return rows.map((row) => parse(row));
+    const rows = await this.client.get(\`/stations/\${encodeURIComponent(station)}/readings\`);
+    // A station can answer with rows that are not finished yet.
+    return rows.filter((row) => row.done).map((row) => parse(row));
   }
 
   clear() {
-    this.rows.set([]);
+    this.rows.set(null);
   }
 }
 
@@ -60,3 +61,5 @@ function parse(row: Row): Reading {
   const value = Number(row.value);
   return { value, unit: row.unit };
 }
+
+export const EMPTY: readonly Reading[] = Object.freeze([]);`;

// Whole functions, so that the code can be folded.
const PICKER_PATCH = `--- /dev/null
+++ b/src/app/station-picker.ts
@@ -0,0 +1,11 @@
+export type Station = { id: string; name: string };
+
+export function pick(stations: Station[], id: string): Station | undefined {
+  return stations.find((station) => station.id === id);
+}
+
+export function names(stations: Station[]): string[] {
+  return stations
+    .map((station) => station.name)
+    .sort((a, b) => a.localeCompare(b));
+}`;

const TEXT_PATCH = `--- a/docs/${LONG_NAME}
+++ b/docs/${LONG_NAME}
@@ -1,3 +1,3 @@
 # Calibration
-The stations are checked once a year.
+The stations are checked twice a year, in spring and in autumn, and after each repair that touches a sensor or its cable.
 Each check has a receipt.`;

const file = (path: string, extra: Partial<SessionDiffFile> = {}): SessionDiffFile => ({
  path,
  status: "modified",
  additions: 0,
  deletions: 0,
  ...extra,
});

const FILES: SessionDiffFile[] = [
  file("src/app/readings.ts", { additions: 6, deletions: 3, patch: CODE_PATCH }),
  file(`docs/${LONG_NAME}`, { additions: 1, deletions: 1, patch: TEXT_PATCH }),
  file("src/app/station-picker.ts", {
    status: "added",
    untracked: true,
    additions: 11,
    patch: PICKER_PATCH,
  }),
  file("src/app/generated/stations.json", {
    additions: 104_233,
    deletions: 98_120,
    truncated: true,
  }),
  file("assets/map.png", { binary: true }),
  file("src/app/legacy.ts", {
    status: "deleted",
    deletions: 1,
    patch: "--- a/src/app/legacy.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-export {};",
  }),
  file("src/app/units.ts", { status: "renamed", oldPath: "src/app/unit.ts" }),
];

const LONG_LINES = `--- a/src/register.ts
+++ b/src/register.ts
@@ -1,3 +1,4 @@
 // ${"unchanged context ".repeat(12)}
-const usage = "before ${"--option value ".repeat(12)}OLD-END";
+const usage = "before ${"--option value ".repeat(12)}NEW-END";
+const added = true;
 // The end`;
const UNBROKEN_NAME =
  "coastal-observation-register.compatibilityverificationforportablemonitoringstationsacrossallregionaldeployments";
const LONG_FILES: SessionDiffFile[] = [
  file(`src/${UNBROKEN_NAME}`, {
    status: "renamed",
    oldPath: "archive/previous-observation-register.csv",
    additions: 2,
    deletions: 1,
    patch: LONG_LINES,
  }),
  file("src/chat.ts", { additions: 1, deletions: 1 }),
  file("src/map.png", { status: "added", binary: true }),
];

const diff = (extra: Partial<SessionsDiffResult> = {}): SessionsDiffResult => ({
  sessionKey: "agent:main:gallery",
  branch: BRANCH,
  baseRef: "main",
  root: "/work/field-survey",
  files: FILES,
  additions: 104_242,
  deletions: 98_125,
  commits: [
    { sha: "4f1c2aa", subject: "Read only finished rows" },
    { sha: "91be770", subject: `Write ${LONG_NAME}` },
  ],
  mergeBase: { sha: "0d3e5b1", subject: "Release 4.2" },
  ...extra,
});

const never = <T>() => new Promise<T>(() => {});
type Loader = NonNullable<SessionDiffProps["loader"]>;
const loaders = {
  changes: async () => diff(),
  few: async () => diff({ files: FILES.slice(0, 2), additions: 7, deletions: 4 }),
  long: async () => diff({ files: LONG_FILES, additions: 3, deletions: 2 }),
  loading: () => never<SessionsDiffResult>(),
  failed: async () => {
    throw new Error("The gateway could not run git in the workspace of this session.");
  },
  empty: async () => diff({ files: [], additions: 0, deletions: 0 }),
  truncated: async () => diff({ files: FILES.slice(3, 5), truncated: true }),
  "not-git": async () => diff({ files: [], commits: [], unavailableReason: "not_git" }),
  stopped: async () =>
    diff({ files: [file("src/app/readings.ts")], unavailableReason: "workspace_stopped" }),
} satisfies Record<string, Loader>;
type Scenario = keyof typeof loaders;

const FILE_TEXT = Array.from({ length: 90 }, (_, index) => `// Line ${index + 1} of the file`);

@Component({
  selector: "gallery-review",
  imports: [SessionDiffPanel],
  template: `
    <openclaw-session-diff
      [mobile]="mobile()"
      [active]="true"
      [owner]="owner"
      [execNode]="null"
      [loader]="loader()"
      [loadFileText]="loadFileText"
      [openFile]="nothing"
      [revealFile]="nothing"
      [openFileView]="nothing"
      [canEditFile]="canEdit"
      [onOpenMobilePage]="nothing"
    />
  `,
  host: {
    "[attr.data-scenario]": "scenario()",
    "[attr.data-look]": "look()",
    "[class.sidebar-region--mobile-host]": "look() === 'mobile'",
    "[style.height.px]": "height()",
  },
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      width: 100%;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--panel);
    }

    :host([data-look="mobile"]) {
      width: 366px;
      max-width: 100%;
    }

    openclaw-session-diff {
      display: block;
      flex: 1;
      min-height: 0;
      overflow: auto;
    }

    /* As in the side panel, which scrolls and has a space around its content. */
    :host([data-look="plain"]) {
      display: block;
      padding: 16px;
      overflow: auto;
    }

    :host([data-look="plain"]) openclaw-session-diff {
      min-height: 100%;
      overflow: visible;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryReview {
  readonly scenario = input.required<Scenario>();
  readonly look = input<"desktop" | "mobile" | "plain">("desktop");
  readonly height = input(360);

  protected readonly owner = { agentId: "main", sessionKey: "agent:main:gallery" };
  protected readonly mobile = computed(() =>
    this.look() === "plain" ? undefined : this.look() === "mobile",
  );
  protected readonly loader = linkedSignal((): Loader => loaders[this.scenario()]);
  protected readonly nothing = () => {};
  protected readonly canEdit = async () => true;
  protected readonly loadFileText = async () => {
    // The lines of the patch that are not changed must be the same in the file.
    const lines = [...FILE_TEXT];
    const patch = CODE_PATCH.split("\n").filter((line) => /^[ +](?!\+\+ )/u.test(line));
    lines.splice(13, 13, ...patch.slice(0, 13).map((line) => line.slice(1)));
    lines.splice(60, 5, ...patch.slice(13, 18).map((line) => line.slice(1)));
    return lines.slice(0, 65).join("\n");
  };
}

@Component({
  selector: "gallery-discussion",
  imports: [SessionDiscussionPanel],
  template: `
    <openclaw-session-discussion
      sessionKey="agent:main:gallery"
      [presentation]="look()"
      [canOpen]="canOpen()"
      [loadInfo]="loadInfo()"
      [openDiscussion]="wait"
    />
  `,
  styles: `
    :host {
      display: flex;
      width: 366px;
      max-width: 100%;
      height: 340px;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--panel);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryDiscussion {
  readonly look = input<"desktop" | "mobile">("desktop");
  readonly canOpen = input(true);
  readonly loadInfo = input.required<SessionDiscussionLoader>();
  protected readonly wait: SessionDiscussionLoader = () => never();
}

@Component({
  imports: [GalleryDiscussion, GalleryReview, GalleryState, SessionDiffSyncMobile],
  template: `
    <gallery-state label="Desktop: changes">
      <gallery-review class="main" scenario="changes" [height]="620" />
    </gallery-state>
    <gallery-state label="Desktop: loading, failed, none, incomplete, no repository, stopped">
      <div class="stack">
        @for (scenario of scenarios; track scenario) {
          <gallery-review [scenario]="scenario" />
        }
      </div>
    </gallery-state>
    <gallery-state label="Long names and lines, 480 px wide and on a phone">
      <div class="row">
        <div class="narrow"><gallery-review scenario="long" /></div>
        <gallery-review look="mobile" scenario="long" />
      </div>
    </gallery-state>
    <gallery-state label="Phone: changes">
      <div class="row">
        <gallery-review look="mobile" scenario="changes" [height]="700" />
        <gallery-review look="mobile" scenario="few" [height]="700" />
      </div>
    </gallery-state>
    <gallery-state label="Phone: loading, failed, none, incomplete, no repository, stopped">
      <div class="row">
        @for (scenario of scenarios; track scenario) {
          <gallery-review look="mobile" [scenario]="scenario" [height]="320" />
        }
      </div>
    </gallery-state>
    <gallery-state label="Plain">
      <gallery-review look="plain" scenario="changes" [height]="620" />
    </gallery-state>
    <gallery-state label="Phone: the page that gets the changes on another computer">
      <div class="phone"><app-session-diff-sync-mobile [data]="sync" /></div>
    </gallery-state>
    <gallery-state label="Discussion: loading, opening, failed, no right to write, other address">
      <div class="row">
        <gallery-discussion [loadInfo]="discussions.loading" />
        <gallery-discussion [loadInfo]="discussions.available" />
        <gallery-discussion [loadInfo]="discussions.failed" />
        <gallery-discussion [loadInfo]="discussions.available" [canOpen]="false" />
        <gallery-discussion [loadInfo]="discussions.elsewhere" />
        <gallery-discussion look="mobile" [loadInfo]="discussions.elsewhere" />
      </div>
    </gallery-state>
  `,
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4);
      align-items: start;
    }

    .stack {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
    }

    .narrow {
      width: 480px;
      max-width: 100%;
    }

    .phone {
      width: 366px;
      max-width: 100%;
      background: var(--panel);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SideDiffSection {
  protected readonly scenarios = [
    "loading",
    "failed",
    "empty",
    "truncated",
    "not-git",
    "stopped",
  ] as const;
  protected readonly sync = {
    root: "/work/field-survey",
    branch: BRANCH,
    command: `git fetch -- '/work/field-survey' 'refs/heads/${BRANCH}' && git checkout FETCH_HEAD`,
  };
  protected readonly discussions = {
    loading: () => never(),
    available: async () => ({ state: "available" }),
    failed: async () => {
      throw new Error("The discussion app did not answer.");
    },
    elsewhere: async () => ({
      state: "open",
      embedUrl: location.origin,
      openUrl: "https://discussion.example/thread",
    }),
  } satisfies Record<string, SessionDiscussionLoader>;
}
