import { NgComponentOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Injector,
  type Type,
} from "@angular/core";
import type { GatewayEventFrame } from "@ui/api/gateway.ts";
import { custodianAlertStore } from "@ui/pages/custodian/custodian-alert-store.ts";
import type { SetupAutoResult } from "@ui/pages/custodian/custodian-auto-setup.ts";
import { CustodianSessionStore } from "@ui/pages/custodian/custodian-session-store.ts";
import { publishPluginHelpContext } from "@ui/pages/custodian/plugin-help.ts";
import { APPLICATION_GATEWAY, GatewayService } from "../../app/core/gateway/gateway.service";
import {
  APPLICATION_CONTEXT,
  APPLICATION_CONTEXT_OWNER,
} from "../../app/core/runtime/application-context.token";
import { CustodianAlertCard, CustodianSurface } from "../../app/pages/custodian";
import { CustodianPageContent } from "../../app/pages/custodian/page/custodian-page-content";
import { ShellRegistration } from "../../app/shell/root/shell-registration.service";
import { GalleryState } from "../gallery-state";
import {
  type Answers,
  CHANGES,
  createGalleryApplication,
  fail,
  type GalleryApplication,
  GREETING,
  never,
  NO_CHANNELS,
  noop,
  NOW,
  reply,
  setupResult,
} from "./custodian-question-fixtures";

const HISTORY = "openclaw.changes.list";
const CHAT = { "openclaw.chat": () => reply(GREETING) } satisfies Answers;

type Prepared = { application: GalleryApplication; store: CustodianSessionStore };
type State = {
  label: string;
  component?: Type<unknown>;
  height?: number;
  onboarding?: boolean;
  answers: Answers;
  options?: Parameters<typeof createGalleryApplication>[1];
  /** Once the state is on screen and has its greeting. */
  then?: (prepared: Prepared) => void;
  prepare?: (application: GalleryApplication) => void;
  /** Pressed once the state is on screen. */
  press?: string;
};

const wizard = (message: string, step: Parameters<typeof reply>[1]) => () =>
  reply(message, { wizardInputPending: true, ...step });
const setup = (result: Partial<SetupAutoResult> = {}, more: Answers = {}): Answers => ({
  ...CHAT,
  "openclaw.setup.auto": () => setupResult(result),
  "openclaw.setup.activate": never,
  "openclaw.setup.auth.start": never,
  ...more,
});

const STATES: State[] = [
  {
    label: "A question, with the recent changes to open",
    answers: {
      "openclaw.chat": () =>
        reply(GREETING, {
          question: {
            id: "next",
            header: "Quick actions",
            question: "What would you like me to do?",
            options: [
              { label: "Talk to my agent", reply: "talk", recommended: true },
              { label: "Show recent changes", reply: "audit", description: "Of the last week" },
            ],
          },
        }),
      [HISTORY]: () => ({ entries: CHANGES, nextCursor: "more" }),
    },
  },
  {
    label: "Earlier messages, and an answer on its way",
    answers: {
      "openclaw.chat": ({ message }) => (message ? never() : reply("Where were we?")),
      "openclaw.chat.history": () => ({
        turns: [
          { role: "user", text: "Which version is this?", at: NOW - 3_600_000 },
          { role: "assistant", text: "Version **2026.12.1**.", at: NOW - 3_590_000 },
        ],
      }),
    },
    then: ({ store }) => void store.send("Install the update tonight, please."),
  },
  {
    label: "Recent changes",
    height: 720,
    answers: { ...CHAT, [HISTORY]: () => ({ entries: CHANGES, nextCursor: "more" }) },
    press: ".custodian__history-toggle",
  },
  {
    label: "Recent changes that could not be loaded",
    answers: { ...CHAT, [HISTORY]: fail("offline") },
    press: ".custodian__history-toggle",
  },
  {
    label: "Recent changes, loading",
    answers: { ...CHAT, [HISTORY]: never },
    press: ".custodian__history-toggle",
  },
  {
    label: "A step with two choices",
    answers: {
      "openclaw.chat": wizard("Let us connect a messaging app.", {
        step: {
          id: "channel",
          type: "select",
          title: "Messaging app",
          message: "Which app do you want to connect?",
          options: [
            { label: "Slack", value: "slack" },
            { label: "Telegram", value: "telegram" },
          ],
        },
      }),
    },
  },
  {
    label: "A step with a secret",
    answers: {
      "openclaw.chat": wizard("Almost there.", {
        sensitive: true,
        step: { id: "secret", type: "text", message: "Client secret", sensitive: true },
      }),
    },
  },
  {
    label: "A masked answer",
    answers: { "openclaw.chat": () => reply("Paste the token.", { sensitive: true }) },
    then: ({ store }) => store.setInput("gallery"),
  },
  {
    label: "The conversation could not start",
    answers: {
      "openclaw.chat": fail("The Gateway did not answer in time."),
      [HISTORY]: () => ({ entries: [] }),
    },
    press: ".custodian__history-toggle",
  },
  {
    label: "An answer failed",
    answers: {
      "openclaw.chat": ({ message }) =>
        message ? fail("The model is overloaded. Try again in a minute.")() : reply(GREETING),
    },
    then: ({ store }) => void store.send("Check the backup."),
  },
  {
    label: "Reconnecting, with an answer that may be lost",
    answers: { "openclaw.chat": ({ message }) => (message ? never() : reply(GREETING)) },
    then: ({ application, store }) => {
      void store.send("Check the backup.");
      application.update({ phase: "reconnecting" });
    },
  },
  {
    label: "A messaging app disconnected",
    answers: CHAT,
    then: ({ application }) =>
      application.publishEvent({
        event: "health",
        payload: {
          channelLabels: { telegram: "Telegram" },
          channels: {
            telegram: {
              accounts: {
                work: { configured: true, enabled: true, running: true, connected: false },
              },
            },
          },
        },
      } as GatewayEventFrame),
  },
  {
    label: "Help with a plugin",
    answers: {
      "openclaw.chat": () => reply(GREETING, { optionalWelcome: true }),
    },
    prepare: ({ context }) =>
      void publishPluginHelpContext(
        context,
        {},
        { id: "example", name: "Example Plugin", declared: { tools: ["search"] } },
        { installed: true },
      ),
  },
  {
    label: "No model is connected, with the recent changes",
    height: 720,
    options: { model: false },
    answers: { ...CHAT, [HISTORY]: () => ({ entries: CHANGES.slice(0, 1) }) },
    press: ".custodian__history-toggle",
  },
  {
    label: "The first visit: a model is being connected",
    onboarding: true,
    answers: { ...setup(), "openclaw.setup.auto": never },
  },
  {
    label: "The first visit: a model is connected, a messaging app is not",
    onboarding: true,
    height: 720,
    answers: { ...setup(), "channels.status": () => NO_CHANNELS },
  },
  {
    label: "The first visit: the messaging apps could not be loaded",
    onboarding: true,
    answers: { ...CHAT, "channels.status": fail("offline") },
  },
  {
    label: "The first visit: a sign-in is needed",
    onboarding: true,
    answers: setup({
      status: "needs-sign-in",
      selected: undefined,
      alternatives: [],
      signIn: { authOptionId: "codex", label: "ChatGPT" },
    }),
  },
  {
    label: "The first visit: a step of the sign-in",
    onboarding: true,
    answers: setup(
      {
        status: "needs-sign-in",
        selected: undefined,
        alternatives: [],
        signIn: { authOptionId: "codex", label: "ChatGPT" },
      },
      {
        "openclaw.setup.auth.start": () => ({ sessionId: "sign-in", done: false }),
        "wizard.next": () => ({
          done: false,
          step: { id: "confirm", type: "confirm", message: "Finish signing in?" },
        }),
      },
    ),
    press: ".custodian-setup cds-button",
  },
  {
    label: "The first visit: nothing could be connected",
    onboarding: true,
    answers: setup({
      status: "unavailable",
      selected: undefined,
      alternatives: [],
      attempts: [
        { kind: "codex", label: "ChatGPT", error: "The sign-in on this computer has expired." },
        { kind: "ollama", label: "Local model", error: "Nothing listens on port 11434." },
      ],
    }),
  },
  {
    label: "The first visit: the setup failed",
    onboarding: true,
    answers: { ...setup(), "openclaw.setup.auto": fail("The Gateway lost its connection.") },
  },
  {
    label: "In the panel",
    component: CustodianSurface,
    answers: { "openclaw.chat": () => reply(GREETING) },
  },
  {
    label: "In the panel, without a model",
    component: CustodianSurface,
    options: { model: false },
    answers: CHAT,
  },
];

const ALERTS = [
  { label: "Update", action: { label: "Update", target: { kind: "update" as const } } },
  {
    label: "Page",
    action: {
      label: "Open updates",
      target: { kind: "navigate" as const, routeId: "updates" as const },
    },
  },
].map(({ label, action }) => ({
  label,
  alert: {
    id: label,
    title: "The last update did not finish",
    facts: [
      "Version 2026.12.2 could not be installed.",
      "The Gateway runs version 2026.12.1 as before.",
    ],
    question: "What happened?",
    action,
  },
}));

/** The conversation with the custodian, as a page and in the panel. */
@Component({
  imports: [CustodianAlertCard, GalleryState, NgComponentOutlet],
  template: `
    @for (state of states; track state.label) {
      <gallery-state [label]="state.label">
        <div
          class="screen"
          [class.panel]="state.compact"
          [style.height.px]="state.height"
          [attr.data-state]="state.label"
        >
          <ng-container
            [ngComponentOutlet]="state.component"
            [ngComponentOutletInputs]="state.inputs"
            [ngComponentOutletInjector]="state.injector"
          />
        </div>
      </gallery-state>
    }
    <gallery-state label="Alerts, the first without the permission to update">
      @for (item of alerts; track item.label) {
        <app-custodian-alert-card [alert]="item.alert" />
      }
    </gallery-state>
  `,
  styles: `
    .screen {
      display: flex;
      flex-direction: column;
      border: 1px solid var(--border);
      background: var(--bg);
      overflow: hidden;
    }

    .panel {
      max-width: 380px;
    }
  `,
  providers: [
    {
      provide: APPLICATION_CONTEXT,
      useValue: createGalleryApplication({}, { scopes: ["operator.read"] }).context,
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class CustodianQuestionSection {
  private readonly parent = inject(Injector);
  protected readonly alerts = ALERTS;
  protected readonly states = STATES.map((state) => {
    const { label, component = CustodianPageContent, height = 560, answers, options } = state;
    const application = createGalleryApplication(answers, options);
    const { context } = application;
    state.prepare?.(application);
    const store = new CustodianSessionStore();
    const compact = component === CustodianSurface;
    return {
      label,
      component,
      height,
      compact,
      prepared: { application, store },
      inputs: {
        store,
        onboarding: state.onboarding ?? false,
        ...(compact ? { compact } : {}),
      },
      injector: Injector.create({
        parent: this.parent,
        providers: [
          { provide: APPLICATION_CONTEXT, useValue: context },
          { provide: APPLICATION_CONTEXT_OWNER, useValue: { context, setShell: noop } },
          { provide: APPLICATION_GATEWAY, useValue: context.gateway },
          { provide: GatewayService, useClass: GatewayService, deps: [] },
          { provide: ShellRegistration, useClass: ShellRegistration, deps: [] },
        ],
      }),
    };
  });

  constructor() {
    custodianAlertStore.dismiss();
    const timers: ReturnType<typeof setTimeout>[] = [];
    inject(DestroyRef).onDestroy(() => timers.forEach(clearTimeout));
    afterNextRender(() => {
      timers.push(
        setTimeout(() => {
          for (const [index, { press, then }] of STATES.entries()) {
            const shown = this.states[index];
            if (then && shown) {
              then(shown.prepared);
            }
            if (press && shown) {
              document
                .querySelector<HTMLElement>(`[data-state="${CSS.escape(shown.label)}"] ${press}`)
                ?.click();
            }
          }
        }, 60),
      );
    });
  }
}
