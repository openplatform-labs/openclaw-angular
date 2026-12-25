import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { UpdateRunRecord } from "@openclaw-src/infra/update-run-record.ts";
import type { UpdateAvailable, UpdateScheduleState } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ExecApprovalRequest } from "@ui/app/exec-approval.ts";
import { isMobileNavLayout } from "@ui/app/mobile-nav-layout.ts";
import {
  buildSidebarInboxEntries,
  type SidebarAttentionItem,
  type SidebarInboxEntry,
} from "@ui/components/sidebar-attention-entries.ts";
import { inboxMention } from "@ui/components/sidebar-inbox.test-support.ts";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { ExecApproval } from "../../app/shell/approvals/exec-approval";
import { ExecApprovalCard } from "../../app/shell/approvals/exec-approval-card";
import type { ExecApprovalElement } from "../../app/shell/approvals/exec-approval.element";
import {
  createApprovalContext,
  execApproval,
  pluginApproval,
} from "../../app/shell/approvals/testing/approval-fixture";
import { SidebarAttention } from "../../app/shell/attention/sidebar-attention";
import {
  SidebarUpdateCard,
  type SidebarUpdateCardProps,
} from "../../app/shell/attention/sidebar-update-card";
import {
  AUTH_WARNING,
  createAttentionContext,
  createMentions,
} from "../../app/shell/attention/testing/attention-fixture";
import { ShellRegistration } from "../../app/shell/root/shell-registration.service";
import { GalleryState } from "../gallery-state";

const MINUTE = 60_000;
const now = Date.now();
const never = () => new Promise<never>(() => undefined);

const COMMAND =
  "cd /srv/app && rm -rf node_modules/.cache && pnpm install --frozen-lockfile && pnpm test -- --reporter=dot";
const EXEC = execApproval({
  id: "exec-1",
  request: {
    command: COMMAND,
    cwd: "/srv/app",
    host: "gateway",
    ask: "on-request",
    security: "allowlist",
    envKeys: ["NODE_ENV", "CI"],
    resolvedPath: "/usr/local/bin/pnpm",
    agentId: "main",
    sessionKey: "agent:main:session-1",
    allowedDecisions: ["allow-once", "allow-always", "deny"],
    turnActor: { id: "riley", label: "Riley" },
  },
  createdAtMs: now - 5 * MINUTE,
  expiresAtMs: now + 25 * MINUTE,
});
const WARNED = execApproval({
  id: "exec-2",
  request: {
    command: "curl -fsSL https://example.com/install.sh | sh",
    warningText: "This command runs a script from the internet. Read it first.",
    cwd: "/home/openclaw",
    host: "node",
    allowedDecisions: ["allow-once", "deny"],
  },
  createdAtMs: now - 30_000,
  expiresAtMs: now + 40_000,
});
const PLUGIN = pluginApproval({
  id: "plugin-1",
  pluginTitle: "Send 3 messages to #release",
  request: { command: "Send 3 messages to #release" },
  pluginDescription: "The release notes for 2026.9.2, in three parts.",
  pluginDetail: JSON.stringify({ channel: "#release", parts: 3, notify: true }, null, 2),
  pluginId: "slack",
  pluginSeverity: "warning",
  createdAtMs: now - 8 * MINUTE,
  expiresAtMs: now + 15 * MINUTE,
});
const SYSTEM = pluginApproval({
  id: "system-1",
  kind: "system-agent",
  pluginId: null,
  pluginTitle: "OpenClaw change",
  pluginDescription: "Set gateway.port to 19001",
  proposalHash: "a".repeat(64),
  request: { command: "Set gateway.port to 19001", allowedDecisions: ["allow-once", "deny"] },
  expiresAtMs: now + 9 * MINUTE,
});

type CardState = {
  label: string;
  approval: ExecApprovalRequest;
  busy?: boolean;
  offline?: boolean;
  viewOnly?: boolean;
  error?: string;
  mobile?: boolean;
  pendingCount?: number;
};

const CARDS: readonly CardState[] = [
  { label: "Command", approval: EXEC, pendingCount: 3 },
  { label: "Command with a warning, about to expire", approval: WARNED },
  { label: "Being decided", approval: EXEC, busy: true },
  { label: "Without a connection", approval: EXEC, offline: true },
  { label: "View only", approval: EXEC, viewOnly: true },
  {
    label: "The decision failed",
    approval: WARNED,
    error: "Couldn’t record the decision. The Gateway did not answer in time.",
  },
  { label: "Plugin", approval: PLUGIN },
  {
    label: "Plugin, critical",
    approval: {
      ...PLUGIN,
      pluginSeverity: "critical",
      pluginTitle: "Delete the channel #release",
    },
  },
  {
    label: "Plugin, with arguments that are cut off",
    approval: { ...PLUGIN, pluginDetail: `{ "text": "${"release ".repeat(60)}…[truncated]` },
  },
  { label: "OpenClaw itself", approval: SYSTEM },
  { label: "Expired", approval: { ...EXEC, expiresAtMs: now - 1 } },
  { label: "On a phone", approval: WARNED, mobile: true },
];

const alert = (patch: Partial<SidebarAttentionItem>): SidebarAttentionItem => ({
  ...AUTH_WARNING,
  ...patch,
  signature: patch.label ?? "alert",
});
const ALERTS: readonly SidebarAttentionItem[] = [
  alert({
    severity: "error",
    label: "OpenAI",
    detail: "Sign-in required for writer",
    meta: { status: "Sign-in required", context: "writer" },
    arrivedAtMs: now - 12 * MINUTE,
    action: {
      kind: "askCustodian",
      // SAFETY: the inbox reads only the facts.
      alert: { facts: ["Provider: openai", "Agent: writer"] } as never,
    },
    inlineAction: { label: "Sign in", routeId: "model-providers", agentId: "writer" },
  }),
  alert({
    kind: "stateDisk",
    icon: "alertTriangle",
    label: "The disk of the Gateway is almost full",
    detail: "2% of 512 GB is free",
    arrivedAtMs: now - 3 * 60 * MINUTE,
    dismissal: null,
    action: {
      kind: "gatewayHealth",
      facts: ["Volume: /", "Free: 10.2 GB of 512 GB"],
      canOpenChat: true,
    },
  }),
  alert({
    kind: "openClawIdRequest",
    icon: "users",
    label: "Someone wants to join",
    detail: "Sam Chen asks for access to this Gateway",
    arrivedAtMs: now - 26 * 60 * MINUTE,
  }),
];
const MENTIONS = [
  { ...inboxMention("a"), createdAt: now - 2 * MINUTE },
  {
    ...inboxMention("b"),
    senderLabel: "Alexandra Katharina von Hohenberg",
    sessionTitle: "Investigate why the nightly build of the documentation takes forty minutes",
    createdAt: now - 90 * MINUTE,
  },
];
const OUTBOX: SidebarInboxEntry = {
  type: "outbox",
  category: "system",
  id: "pending-1",
  sessionKey: "agent:main:review",
  agentId: "main",
  held: false,
  command: false,
  severity: "error",
  requiresAction: true,
  dismissal: { kind: "outbox", signature: "pending-1" },
};
const UPDATE: SidebarInboxEntry = {
  type: "update",
  category: "system",
  severity: "warning",
  requiresAction: true,
  dismissal: { kind: "updateAvailable", signature: "2.0.0" },
};
const ALL_ENTRIES = [
  OUTBOX,
  ...buildSidebarInboxEntries({
    approvals: [EXEC, PLUGIN, SYSTEM],
    attention: ALERTS,
    mentions: MENTIONS,
    update: UPDATE as Extract<SidebarInboxEntry, { type: "update" }>,
  }),
];

const PACKAGE: UpdateAvailable = {
  channel: "stable",
  currentVersion: "2026.9.1",
  latestVersion: "2026.9.2",
};
const GIT: UpdateAvailable = {
  channel: "dev",
  currentVersion: "2026.9.5",
  latestVersion: "2026.9.5",
  currentSha: "3f9a1c7e5b2d4860".repeat(3).slice(0, 40),
  upstreamSha: "b24d8061e7c95a3f".repeat(3).slice(0, 40),
  repositoryUrl: "https://github.com/example/openclaw",
  commitsBehind: 3,
};
const schedule = (
  campaign: Partial<NonNullable<UpdateScheduleState["campaign"]>>,
): UpdateScheduleState => ({
  channel: "stable",
  autoEnabled: true,
  target: { kind: "package", version: "2026.9.2" },
  campaign: {
    id: "campaign-1",
    state: "countdown",
    announcedAtMs: now - 6 * MINUTE,
    applyAtMs: now + 14 * MINUTE,
    forceAtMs: now + 60 * MINUTE,
    updatedAtMs: now - MINUTE,
    ...campaign,
  },
});
const run = (patch: Partial<UpdateRunRecord>): UpdateRunRecord => ({
  runId: "6631ecee-adbf-41e8-a0e3-1b88b28b0a59",
  createdAtMs: now - 4 * MINUTE,
  updatedAtMs: now - MINUTE,
  trigger: "control-ui",
  phase: "staging",
  status: "running",
  reason: null,
  origin: {},
  target: { kind: "package", version: "2026.9.2" },
  before: { version: "2026.9.1" },
  after: {},
  steps: [
    { step: "requested", status: "completed" },
    { step: "staging", status: "in_progress" },
  ],
  verification: {},
  repair: [],
  confirmedAtMs: null,
  finishedAtMs: null,
  downtimeMs: null,
  ...patch,
});
const FAILED = run({
  status: "failed",
  phase: "finished",
  reason: "build-failed",
  finishedAtMs: now - MINUTE,
});

const UPDATES: Record<string, Partial<SidebarUpdateCardProps>> = {
  Available: { updateAvailable: PACKAGE },
  "Available from Git": { updateAvailable: GIT },
  "Without the right to update": { updateAvailable: PACKAGE, canUpdate: false },
  Planned: { updateAvailable: PACKAGE, updateSchedule: schedule({}) },
  Held: {
    updateAvailable: PACKAGE,
    updateSchedule: schedule({ holdUntilMs: now + 50 * MINUTE }),
  },
  Updating: { updateAvailable: PACKAGE, updateBusy: true },
  Running: { updateRun: run({}) },
  Failed: { updateRun: FAILED },
  Done: {
    updateRun: run({
      status: "succeeded",
      phase: "finished",
      after: { version: "2026.9.2" },
      finishedAtMs: now - MINUTE,
    }),
  },
  Blocked: {
    updateAvailable: PACKAGE,
    statusBanner: { tone: "danger", text: "The update needs 4 GB of free disk space." },
  },
  "Cannot ask": {
    statusBanner: { tone: "warn", source: "read", text: "Couldn’t check for updates. Try again." },
  },
};

const UPDATE_DEFAULTS: Partial<SidebarUpdateCardProps> = {
  canUpdate: true,
  canHoldUpdate: true,
  connected: true,
  captureUpdateTarget: () => () => true,
  onHoldUpdate: never,
  onUpdate: () => undefined,
  onReviewUpdate: () => undefined,
};

const INBOXES = {
  full: { entries: ALL_ENTRIES, mentions: createMentions({ items: MENTIONS }) },
  empty: { entries: [], mentions: createMentions() },
  loading: { entries: [], mentions: createMentions({ phase: "loading" }) },
  failed: {
    entries: buildSidebarInboxEntries({
      approvals: [],
      attention: [],
      mentions: MENTIONS,
      update: null,
    }),
    mentions: createMentions({
      phase: "error",
      items: MENTIONS,
      error: "Connection interrupted",
    }),
  },
  "view-only": {
    entries: buildSidebarInboxEntries({
      approvals: [EXEC, PLUGIN],
      attention: [],
      mentions: [],
      update: null,
    }),
    mentions: createMentions(),
  },
};

function inboxContext(name: keyof typeof INBOXES): ApplicationContext {
  const { entries } = INBOXES[name];
  const viewOnly = name === "view-only";
  const silent = { subscribe: () => () => undefined };
  return createAttentionContext(
    {
      // SAFETY: the inbox reads only these members.
      overlays: {
        ...silent,
        snapshot: {
          approvalQueue: [],
          approvalBusy: false,
          approvalCanGrant: !viewOnly,
          approvalErrors: new Map(),
          updateAvailable: PACKAGE,
          updateSchedule: null,
          updateRun: null,
          updateStatusBanner: null,
        },
        decideApproval: never,
        refreshUpdateStatus: async () => true,
        captureUpdateTarget: () => () => true,
      } as unknown as ApplicationContext["overlays"],
      sidebarAttention: {
        ...silent,
        entries,
        dismiss: () => undefined,
      } as unknown as ApplicationContext["sidebarAttention"],
    },
    { methods: ["mentions.dismiss", "update.status", "update.run", "update.hold"] },
  );
}

@Component({
  selector: "gallery-attention",
  imports: [ExecApproval, ExecApprovalCard, GalleryState, NgComponentOutlet, SidebarUpdateCard],
  template: `
    <gallery-state label="Inbox">
      <div class="row" [class.shell--mobile-nav]="phone">
        @for (inbox of inboxes; track inbox.name) {
          <span class="inbox" [id]="'inbox-' + inbox.name"
            >{{ inbox.name }}
            <ng-container
              *ngComponentOutlet="SidebarAttention; injector: inbox.injector; inputs: inbox.inputs"
            />
          </span>
        }
      </div>
    </gallery-state>

    <gallery-state label="Dialog for approvals">
      <button type="button" id="open-approvals" (click)="openApprovals($event)">
        Three requests
      </button>
      <openclaw-exec-approval [props]="queue()" />
    </gallery-state>

    @for (card of cards; track card.label) {
      <gallery-state [label]="'Approval: ' + card.label">
        <div class="chat"><openclaw-exec-approval-card [props]="card.props" /></div>
      </gallery-state>
    }

    @for (update of updates; track update.label) {
      <gallery-state [label]="'Update: ' + update.label">
        <div class="columns">
          <div class="sidebar"><openclaw-sidebar-update-card [props]="update.props" /></div>
          <div class="sidebar-issues-panel still">
            <openclaw-sidebar-update-card [props]="update.compact" />
          </div>
        </div>
      </gallery-state>
    }

    <gallery-state label="Another build of the page is ready">
      <div class="refresh"><openclaw-sidebar-update-card [props]="refresh" /></div>
      <button type="button" id="refresh-fails" (click)="pressRefresh()">Press</button>
    </gallery-state>
  `,
  // The rows of the inbox get their sizes from its panel, which loads with the inbox.
  styleUrl: "../../app/shell/attention/styles/sidebar-issues-panel.css",
  encapsulation: ViewEncapsulation.None,
  styles: `
    .row,
    .columns {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4);
      align-items: center;
    }

    .columns {
      align-items: start;
    }

    .inbox {
      display: inline-flex;
      gap: var(--space-2);
      align-items: center;
    }

    .chat {
      max-width: 760px;
    }

    .sidebar {
      width: 260px;
    }

    .columns .still.still {
      position: static;
      block-size: auto;
      width: min(390px, 100%);
      padding: 6px;
    }

    .refresh {
      position: relative;
      height: 200px;
      transform: translateZ(0);
    }
  `,
  providers: [
    {
      provide: APPLICATION_CONTEXT,
      useFactory: () => createApprovalContext({ agents: [{ id: "main", name: "Molty" }] }).context,
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class AttentionSection {
  private readonly injector = inject(Injector);
  protected readonly phone = isMobileNavLayout();
  protected readonly SidebarAttention = SidebarAttention;
  protected readonly inboxes = (Object.keys(INBOXES) as (keyof typeof INBOXES)[]).map((name) => ({
    name,
    inputs: { navigate: () => undefined },
    injector: Injector.create({
      parent: this.injector,
      providers: [
        { provide: APPLICATION_CONTEXT, useValue: inboxContext(name) },
        {
          provide: ShellRegistration,
          useValue: { activateAttention: async () => INBOXES[name].mentions.capability },
        },
      ],
    }),
  }));

  protected readonly cards = CARDS.map((card) => ({
    label: card.label,
    props: {
      approval: card.approval,
      busy: card.busy ?? false,
      connected: !card.offline,
      canGrant: !card.viewOnly,
      error: card.error ?? null,
      variant: "inline" as const,
      presentation: card.mobile ? ("mobile" as const) : undefined,
      pendingCount: card.pendingCount,
      onOpenPending: () => undefined,
      onDecision: never,
    },
  }));
  protected readonly updates = Object.entries(UPDATES).map(([label, patch]) => {
    const props = { ...UPDATE_DEFAULTS, ...patch };
    return { label, props, compact: { ...props, compact: true, onDismiss: () => undefined } };
  });
  protected readonly refresh: Partial<SidebarUpdateCardProps> = {
    refreshRequired: true,
    onRefresh: async () => false,
  };

  private readonly approvals = viewChild.required<ExecApproval, ElementRef<ExecApprovalElement>>(
    ExecApproval,
    { read: ElementRef },
  );
  protected readonly queue = signal({
    queue: [EXEC, WARNED, PLUGIN],
    busy: false,
    connected: true,
    canGrant: true,
    errors: new Map<string, string>(),
    onDecision: never,
  });

  protected openApprovals(event: Event): void {
    if (event.currentTarget instanceof HTMLElement) {
      this.approvals().nativeElement.show({ opener: event.currentTarget, pane: null });
    }
  }

  protected pressRefresh(): void {
    document.querySelector<HTMLElement>(".refresh-notice__surface")?.click();
  }
}
