import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Injector,
  type Type,
} from "@angular/core";
import type {
  ApprovalGetResult,
  ApprovalPresentation,
  PendingApprovalSnapshot,
  TerminalApprovalSnapshot,
} from "@openclaw/gateway-protocol";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { APPLICATION_GATEWAY } from "../../app/core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { ApprovalPageContent } from "../../app/pages/approval";
import { QuestionPageContent } from "../../app/pages/question";
import { GalleryState } from "../gallery-state";
import {
  type Answers,
  createGalleryApplication,
  type GalleryApplication,
  never,
  NOW,
} from "./custodian-question-fixtures";

const ID = "request";
const HASH = "a".repeat(64);
const REVIEW = ["operator.approvals", "operator.questions"];

const exec: ApprovalPresentation = {
  kind: "exec",
  commandText:
    "pnpm install --frozen-lockfile && pnpm test -- --reporter=dot && node scripts/a-script-with-a-name-that-is-longer-than-the-row.mjs --write",
  commandPreview: "Install and test the packages",
  host: "gateway",
  nodeId: "node-mac",
  agentId: "main",
  allowedDecisions: ["allow-once", "allow-always", "deny"],
};
const plugin: ApprovalPresentation = {
  kind: "plugin",
  title: "Send the release notes",
  description: "The agent wants to send a message to #releases.",
  detail: '{\n  "channel": "#releases",\n  "text": "The release is out."\n}',
  severity: "warning",
  pluginId: "example",
  toolName: "send_message",
  agentId: "main",
  allowedDecisions: ["allow-once", "deny"],
};
const system: ApprovalPresentation = {
  kind: "system-agent",
  title: "Change the configuration",
  description: "Set the prefix of the answers to “[assistant]”.",
  proposalHash: HASH,
  allowedDecisions: ["allow-once", "deny"],
};

const base = (presentation: ApprovalPresentation) => ({
  id: ID,
  urlPath: `/approve/${ID}`,
  createdAtMs: NOW - 60_000,
  expiresAtMs: NOW + 25 * 60_000,
  presentation,
});
const pending = (
  presentation: ApprovalPresentation,
  more: Partial<ApprovalGetResult> = {},
): Answers => ({
  "approval.get": (): ApprovalGetResult => {
    const approval: PendingApprovalSnapshot = { ...base(presentation), status: "pending" };
    return { approval, ...more };
  },
  "approval.resolve": never,
});
const ended = (outcome: "allowed" | "denied" | "expired" | "cancelled"): Answers => ({
  "approval.get": (): ApprovalGetResult => {
    const record = { ...base(exec), resolvedAtMs: NOW - 5_000 };
    const approvals: Record<typeof outcome, TerminalApprovalSnapshot> = {
      allowed: { ...record, status: "allowed", decision: "allow-always", reason: "user" },
      denied: { ...record, status: "denied", decision: "deny", reason: "user" },
      expired: { ...record, status: "expired", reason: "timeout" },
      cancelled: { ...record, status: "cancelled", reason: "run-aborted" },
    };
    return { approval: approvals[outcome] };
  },
});
const refuse = (code: string) => (): never => {
  throw new GatewayRequestError({ code, message: "gallery", details: { reason: code } });
};

type State = {
  label: string;
  component: Type<unknown>;
  answers: Answers;
  scopes?: string[];
  /** After the first answer. */
  then?: (application: GalleryApplication) => void;
};
const approval = (label: string, answers: Answers, more: Partial<State> = {}): State => ({
  label: `Approval: ${label}`,
  component: ApprovalPageContent,
  answers,
  ...more,
});

const record = (status: string, more: Record<string, unknown> = {}) => ({
  question: {
    id: ID,
    status,
    createdAtMs: NOW - 60_000,
    expiresAtMs: NOW + 10 * 60_000,
    sessionKey: "agent:main:main",
    questions: [
      {
        questionId: "format",
        header: "Format",
        question: "Which format should the release notes have?",
        isOther: true,
        options: [
          { label: "Compact", description: "One line for each change, grouped by package" },
          { label: "Detailed", description: "With the reason for each change" },
        ],
      },
    ],
    ...more,
  },
});
const question = (label: string, answer: () => unknown, more: Partial<State> = {}): State => ({
  label: `Question: ${label}`,
  component: QuestionPageContent,
  answers: { "question.get": answer, "question.resolve": never },
  ...more,
});
const lose = ({ update }: GalleryApplication) => update({ phase: "reconnecting" });

const STATES: State[] = [
  approval("a command", pending(exec)),
  approval(
    "a command with a warning, lost connection",
    pending({
      ...exec,
      commandText: "rm -rf build",
      commandPreview: null,
      warningText: "This deletes files that the agent has not created.",
    }),
    { then: lose },
  ),
  approval("a tool of a plugin", pending(plugin)),
  approval("a change to the system", {
    ...pending(system),
    "openclaw.approval.list": () => [
      {
        id: ID,
        approvalKind: "system-agent",
        createdAtMs: NOW - 60_000,
        expiresAtMs: NOW + 25 * 60_000,
        request: {
          title: "Change the configuration",
          description: 'set config messages.responsePrefix to "[assistant]"',
          command: "config set",
          proposalHash: HASH,
          allowedDecisions: ["allow-once", "deny"],
        },
      },
    ],
  }),
  approval("a change to the system that cannot be shown in full", {
    ...pending(system),
    "openclaw.approval.list": () => [],
  }),
  approval("may be read but not decided", pending(exec, { canDecide: false })),
  approval("allowed", ended("allowed")),
  approval("denied", ended("denied")),
  approval("expired", ended("expired")),
  approval("cancelled", ended("cancelled")),
  approval("loading", { "approval.get": never }),
  approval("no permission", { "approval.get": refuse("FORBIDDEN") }),
  approval("no connection", { "approval.get": refuse("UNAVAILABLE") }),
  approval("unavailable", { "approval.get": refuse("APPROVAL_NOT_FOUND") }),
  question("waiting for the answer", () => record("pending")),
  question("answered", () =>
    record("answered", { answers: { answers: { format: ["Detailed"] } } }),
  ),
  question("skipped", () => record("cancelled")),
  question("expired", () => record("expired")),
  question("loading", never),
  question("not loaded", refuse("UNAVAILABLE")),
  question("no connection", never, { then: lose }),
  question("unavailable", refuse("QUESTION_NOT_FOUND")),
];

/** The documents that a link to one approval or one question opens. */
@Component({
  imports: [GalleryState, NgComponentOutlet],
  template: `
    @for (state of states; track state.label) {
      <gallery-state [label]="state.label">
        <div class="screen">
          <ng-container
            [ngComponentOutlet]="state.component"
            [ngComponentOutletInputs]="state.inputs"
            [ngComponentOutletInjector]="state.injector"
          />
        </div>
      </gallery-state>
    }
  `,
  styles: `
    /* Stands for the window: the backdrop of the document is fixed. */
    .screen {
      contain: layout paint;
      border: 1px solid var(--border);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class CustodianQuestionDocumentsSection {
  private readonly parent = inject(Injector);
  private readonly applications = STATES.map(({ answers, scopes = REVIEW }) =>
    createGalleryApplication(answers, { scopes }),
  );
  protected readonly states = STATES.map(({ label, component }, index) => {
    const context = this.applications[index]?.context;
    return {
      label,
      component,
      inputs: component === QuestionPageContent ? { questionId: ID } : { approvalId: ID },
      injector: Injector.create({
        parent: this.parent,
        providers: [
          { provide: APPLICATION_CONTEXT, useValue: context },
          { provide: APPLICATION_GATEWAY, useValue: context?.gateway },
        ],
      }),
    };
  });

  constructor() {
    const timer = setTimeout(() => {
      STATES.forEach(({ then }, index) => {
        const application = this.applications[index];
        if (then && application) {
          then(application);
        }
      });
    }, 60);
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }
}
