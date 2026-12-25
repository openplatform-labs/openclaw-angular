import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { ModalDialog } from "../../app/shared/dialogs/modal-dialog";
import { BrowserSignIn } from "../../app/shared/step-dialog/browser-sign-in";
import { StepControls, type WizardStep } from "../../app/shared/step-dialog/step-controls";
import { WizardDialog, type WizardViewProps } from "../../app/shared/step-dialog/wizard-dialog";
import { GalleryState } from "../gallery-state";

const LINK = "https://sign-in.example/authorize?request=synthetic";
const step = (type: WizardStep["type"], change: Partial<WizardStep> = {}): WizardStep => ({
  id: `${type}-${Object.keys(change).join("-")}`,
  type,
  ...change,
});
const options = (count: number, hints: boolean) =>
  ["Personal account", "Team account", "API key", "Local model", "Something else"]
    .slice(0, count)
    .map((label, index) => ({
      value: `option-${index}`,
      label,
      ...(hints && { hint: `What it means to choose "${label}"` }),
    }));

const TEXT = step("text", { message: "Which address does your server have?" });
const SECRET = step("text", {
  message: "Paste the access token of the bot",
  placeholder: "Token",
  sensitive: true,
});
const NOTE = step("note", {
  title: "Before you start",
  message: "You need an account with the provider.\n\nThe sign-in opens in your browser.",
});
const LINK_STEP = step("note", { externalUrl: LINK, message: "Sign in with your account." });
const CODE_STEP = step("progress", {
  executor: "gateway",
  externalUrl: LINK,
  deviceCode: { code: "WDJB-MJHT", expiresInMinutes: 15 },
});
const WAITING = step("progress", { executor: "gateway", externalUrl: LINK });
const PASTE = step("text", { externalUrl: LINK, message: "Paste the address" });

type State = WizardViewProps["state"];
const idle: State = { phase: "idle" };
const at = (
  current: WizardStep,
  change: Partial<Extract<State, { phase: "step" }>> = {},
): State => ({
  phase: "step",
  authChoice: "example",
  validationError: null,
  step: current,
  busy: false,
  authLabel: "Example Lab",
  authBrandId: "anthropic",
  ...change,
});

const DIALOGS: Record<string, { state: State; view?: Partial<WizardViewProps>; tab?: boolean }> = {
  starting: { state: { phase: "starting", authChoice: "example" } },
  "starting-tab": { state: { phase: "starting", authChoice: "example" }, tab: true },
  text: { state: at(TEXT) },
  "text-busy": { state: at(TEXT, { busy: true }) },
  "text-error": {
    state: at(TEXT, { validationError: "Enter an address that starts with https://" }),
  },
  secret: { state: at(SECRET) },
  "secret-busy": { state: at(SECRET, { busy: true }) },
  "secret-error": { state: at(SECRET, { validationError: "The provider refused this token." }) },
  two: { state: at(step("select", { message: "Who signs in?", options: options(2, false) })) },
  picker: { state: at(step("select", { message: "Which account?", options: options(5, true) })) },
  several: {
    state: at(step("multiselect", { message: "What may it do?", options: options(3, true) })),
  },
  confirm: { state: at(step("confirm", { message: "Use this account for all agents?" })) },
  note: { state: at(NOTE) },
  "note-busy": { state: at(NOTE, { busy: true }) },
  progress: {
    state: at(step("progress", { executor: "gateway", message: "Checking the connection…" })),
  },
  link: { state: at(LINK_STEP) },
  waiting: { state: at(WAITING) },
  refused: {
    state: at({ ...WAITING, reason: "consent_denied", progressMessage: "Access was not allowed." }),
  },
  code: { state: at(CODE_STEP) },
  expiring: {
    state: at({ ...CODE_STEP, deviceCode: { code: "WDJB-MJHT", expiresInMinutes: 3 } }),
  },
  paste: { state: at(PASTE, { externalAuthInput: true }) },
  "paste-error": {
    state: at(PASTE, {
      externalAuthInput: true,
      validationError: "That is the sign-in page. Finish signing in there first.",
    }),
  },
  "cancel-failed": {
    state: at(NOTE),
    view: { cancellationNotice: "Couldn’t confirm cancellation. Try again. Request timed out." },
  },
  cancelled: { state: { phase: "cancelled", message: "Sign-in canceled" } },
  failed: {
    state: {
      phase: "error",
      message: "The provider rejected this sign-in.",
      reason: "grant_rejected",
    },
  },
  limited: {
    state: {
      phase: "error",
      message: "The provider is limiting sign-in requests.",
      reason: "rate_limited",
    },
  },
  done: { state: { phase: "done" } },
  "done-action": {
    state: { phase: "done" },
    view: {
      doneMessage: "Example Lab connected",
      doneDescription: "Its models are ready to use.",
      doneAction: { label: "Start a chat", onClick: () => {} },
    },
  },
  "done-busy": {
    state: { phase: "done" },
    view: { doneAction: { label: "Start a chat", disabled: true, onClick: () => {} } },
  },
};

const EMBEDDED: [string, WizardStep, { value?: unknown; busy?: boolean; error?: string }?][] = [
  ["Text", TEXT, { value: "https://server.example" }],
  ["Text, refused", { ...TEXT, id: "refused" }, { error: "This address does not answer." }],
  ["Secret", SECRET, { value: "synthetic" }],
  ["Secret, busy", { ...SECRET, id: "busy" }, { busy: true }],
  ["Two options", step("select", { message: "Who signs in?", options: options(2, true) })],
  ["More options", step("select", { message: "Which account?", options: options(5, true) })],
  [
    "Several options",
    step("multiselect", { message: "What may it do?", options: options(3, true) }),
    { value: ["option-1"] },
  ],
  ["Yes or no", step("confirm", { message: "Use this account for all agents?" })],
  ["Note", NOTE],
  ["Link", LINK_STEP],
  ["Code", CODE_STEP],
  ["Progress", step("progress", { executor: "gateway", message: "Checking the connection…" })],
];
const CHANNELS: [string, WizardStep, { value?: unknown; busy?: boolean; channels?: boolean }][] = [
  ["Secret", SECRET, {}],
  ["Cards", step("select", { message: "How do you connect?", options: options(3, true) }), {}],
  [
    "Several, busy",
    step("multiselect", { message: "What may it do?", options: options(3, true) }),
    { value: ["option-0", "option-2"], busy: true },
  ],
  [
    "Channel",
    step("select", {
      message: "Which channel?",
      options: [
        { value: "telegram", label: "Telegram" },
        { value: "discord", label: "Discord" },
      ],
    }),
    { value: "telegram", channels: true },
  ],
];

/** One after another, to see that the focus follows and nothing but the content changes. */
const WALK: State[] = [
  at(NOTE),
  at(TEXT),
  at(SECRET),
  at(step("select", { message: "Who signs in?", options: options(2, false) })),
  at(step("select", { message: "Which account?", options: options(5, true) })),
  at(step("confirm", { message: "Use this account for all agents?" })),
  at(CODE_STEP, { busy: true }),
  { phase: "done" },
];

@Component({
  selector: "gallery-step-dialog",
  imports: [BrowserSignIn, GalleryState, ModalDialog, StepControls, WizardDialog],
  template: `
    <gallery-state label="Wizard dialog">
      <div class="row">
        @for (name of dialogs; track name) {
          <button type="button" [id]="'open-' + name" (click)="show(name)">{{ name }}</button>
        }
        <button type="button" id="walk" (click)="walk(0)">All steps</button>
      </div>
      <app-wizard-dialog [wizard]="wizard()" [browserSignIn]="tab()" />
    </gallery-state>

    <gallery-state label="Channel dialog">
      <div class="row">
        @for (entry of channels; track $index) {
          <button type="button" [id]="'channel-' + $index" (click)="channel.set($index)">
            {{ entry[0] }}
          </button>
        }
      </div>
      @if (channels[channel()]; as entry) {
        <openclaw-modal-dialog label="Channel setup" (modalCancel)="channel.set(-1)">
          <div class="oc-dialog">
            <div class="oc-dialog__header"><h2 class="oc-dialog__title">Connect a channel</h2></div>
            <div class="oc-dialog__body">
              <app-step-controls
                presentation="channels"
                inputId="channel-answer"
                [step]="entry[1]"
                [value]="entry[2].value"
                [busy]="entry[2].busy ?? false"
                [channelSelect]="entry[2].channels ?? false"
              />
            </div>
          </div>
        </openclaw-modal-dialog>
      }
    </gallery-state>

    <gallery-state label="In a page or a chat">
      <div class="cards">
        @for (entry of embedded; track $index) {
          <section>
            <h3>{{ entry[0] }}</h3>
            <app-step-controls
              [inputId]="'embedded-' + $index"
              [step]="entry[1]"
              [value]="drafts()[$index]"
              [busy]="entry[2]?.busy ?? false"
              [validationError]="entry[2]?.error"
              (valueChange)="draft($index, $event)"
            />
          </section>
        }
      </div>
    </gallery-state>

    <gallery-state label="Sign-in in the browser, with a code, and with one that expired">
      <div class="cards">
        <section>
          <app-browser-sign-in [step]="waiting" [waiting]="true" providerLabel="Example Lab" />
        </section>
        <section><app-browser-sign-in [step]="code" [waiting]="true" brandId="openai" /></section>
        <section>
          <app-browser-sign-in [step]="expired" [waiting]="true" brandId="openai" />
        </section>
      </div>
    </gallery-state>
  `,
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }

    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr));
      gap: var(--space-4);
      align-items: start;
    }

    section {
      min-width: 0;
      padding: var(--space-4);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
    }

    h3 {
      margin: 0 0 var(--space-3);
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
      font-weight: 600;
    }
  `,
  providers: [{ provide: APPLICATION_CONTEXT, useValue: null }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class StepDialogSection {
  protected readonly dialogs = Object.keys(DIALOGS);
  protected readonly embedded = EMBEDDED;
  protected readonly channels = CHANNELS;
  protected readonly waiting = WAITING;
  protected readonly code = CODE_STEP;
  protected readonly expired = { ...CODE_STEP, deviceCode: { code: "", expiresInMinutes: 0 } };
  protected readonly channel = signal(-1);
  protected readonly drafts = signal(EMBEDDED.map(([, , state]) => state?.value));
  protected readonly tab = signal(false);
  protected readonly wizard = signal(this.view({ state: idle }));

  protected show(name: string): void {
    const { state, view, tab = false } = DIALOGS[name]!;
    this.tab.set(tab);
    this.wizard.set(this.view({ ...view, state }));
  }

  /** Each answer takes a moment. The code needs none, so the last step follows by itself. */
  protected walk(index: number): void {
    const state = WALK[index]!;
    const next = () => {
      this.wizard.update((view) => ({ ...view, busy: true }));
      setTimeout(() => this.walk(index + 1), 600);
    };
    this.wizard.set(this.view({ state, onAnswer: next }));
    if (state.phase === "step" && state.step === CODE_STEP) next();
  }

  protected draft(index: number, value: unknown): void {
    this.drafts.update((drafts) => drafts.with(index, value));
  }

  private view(change: Partial<WizardViewProps> & { state: State }): WizardViewProps {
    const close = () => this.wizard.set(this.view({ state: idle }));
    return {
      mode: "auth",
      refreshWarning: null,
      cancellationNotice: null,
      value: undefined,
      onValueChange: (value) => this.wizard.update((view) => ({ ...view, value })),
      onAnswer: () => {},
      onCancel: close,
      onClose: close,
      recovery: { onRetry: close, onOpenSettings: close },
      ...change,
    };
  }
}
