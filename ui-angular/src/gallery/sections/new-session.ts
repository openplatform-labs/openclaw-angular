import { ChangeDetectionStrategy, Component, computed, signal } from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { buildLocalUserMessage } from "@ui/pages/chat/user-message-content.ts";
import { NewSessionAttachmentDraft } from "@ui/pages/new-session/attachment-draft.ts";
import type { NewSessionComposerOptions } from "@ui/pages/new-session/composer-options.ts";
import { createNewSessionComposerTextarea } from "@ui/pages/new-session/composer-textarea.ts";
import type { NewSessionVisibility } from "@ui/pages/new-session/create-params.ts";
import type { DraftCloudProfile } from "@ui/pages/new-session/discovery.ts";
import { NewSessionModelControl } from "@ui/pages/new-session/model-control.ts";
import { APPLICATION_GATEWAY, GatewayService } from "../../app/core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { NewSessionComposerView } from "../../app/pages/new-session/composer/view";
import {
  CatalogBar,
  CloudProfileMenuItems,
  type CloudProfileMenuItemsOptions,
  ConnectMachineDialog,
  type ConnectMachineDialogOptions,
  PickerSkeleton,
  RequiredSessionPlacement,
  SessionMenuItem,
  type SessionMenuItemData,
} from "../../app/pages/new-session/pickers";
import { DraftError } from "../../app/pages/new-session/view/draft-error";
import { NewSessionSubmission } from "../../app/pages/new-session/view/draft-submission";
import { NewSessionIncognitoNotice } from "../../app/pages/new-session/view/incognito-notice";
import { NewSessionVisibilityToggles } from "../../app/pages/new-session/view/visibility-toggles";
import type { VisibilityControl } from "../../app/pages/new-session/submission/visibility-control";
import { createCardsContext } from "../../app/shared/cards/testing/cards-context";
import { Button } from "../../app/shared/ui/button";
import { iconFor } from "../../app/shared/ui/icons";
import { GalleryState } from "../gallery-state";

registerEnglishCatalog(registerNewSessionSetupEnglish);

const nothing = () => undefined;
const forever = () => new Promise<never>(nothing);
const app = createCardsContext({ request: forever });

const PROFILE: DraftCloudProfile = {
  id: "aws",
  providerId: "crabbox",
  trust: "disposable",
  operatingSystems: [
    { id: "linux", label: "Linux", default: true },
    { id: "macos", label: "macOS" },
  ],
  machines: [
    { id: "standard", label: "Standard", cpu: 8, memoryGb: 32, default: true },
    { id: "large", label: "Large", cpu: 32, memoryGb: 128 },
  ],
};

const ROW = { compact: true, checked: false, onSelect: nothing } as const;
const DEVICE_ROWS: readonly SessionMenuItemData[] = [
  {
    ...ROW,
    value: "local",
    label: "Studio",
    icon: iconFor("home"),
    checked: true,
    summary: "Runs on the computer of the Gateway.",
  },
  {
    ...ROW,
    value: "device:runner",
    label: "Build runner",
    icon: iconFor("monitor"),
    capacityLabel: "1 of 2 session slots in use",
    platform: "Linux",
  },
  {
    ...ROW,
    value: "device:full",
    label: "A device whose name is much longer than the list is wide, so it is cut",
    icon: iconFor("monitor"),
    disabled: true,
    title: "All session slots are in use.",
  },
  {
    ...ROW,
    value: "device:old",
    label: "Older laptop",
    icon: iconFor("monitor"),
    disabled: true,
    title: "Update OpenClaw on this device.",
    remediation: "update-device",
    onUpdate: () => Promise.reject(new Error("The device did not answer.")),
  },
];

const COMPOSERS: readonly { label: string; options: Partial<NewSessionComposerOptions> }[] = [
  { label: "Composer: empty", options: { canSubmit: false } },
  {
    label: "Composer: ready to start",
    options: { message: "Compare the last two releases.\nKeep it short." },
  },
  {
    label: "Composer: blocked, the button says why",
    options: {
      message: "Write a haiku",
      canSubmit: false,
      submitDisabledReason: "This action requires operator.write access.",
    },
  },
  { label: "Composer: starting", options: { message: "Write a haiku", submitting: true } },
  {
    label: "Composer: a program in a terminal",
    options: { message: "Fix the tests", nativeTerminal: true },
  },
  {
    label: "Composer: the microphone failed",
    options: { canSubmit: false, dictationError: "The microphone is used by another program." },
  },
];

function composer(options: Partial<NewSessionComposerOptions>) {
  const state = signal<NewSessionComposerOptions>({
    agentId: "main",
    canSubmit: true,
    context: undefined,
    draftOwnerKey: "draft:gallery",
    isCatalogTarget: true,
    message: "",
    requiresModifier: false,
    submitting: false,
    onSubmit: nothing,
    onBackgroundSubmit: nothing,
    ...options,
    attachmentDraft: new NewSessionAttachmentDraft(nothing, nothing),
    modelControl: new NewSessionModelControl(nothing),
    onChange: () => state.update((current) => ({ ...current })),
    onInput: (message) => state.update((current) => ({ ...current, message })),
  });
  return { options: state.asReadonly(), textarea: createNewSessionComposerTextarea() };
}

function visibility(initial: NewSessionVisibility, disabled = false): VisibilityControl {
  const current = signal(initial);
  const toggle = (mode: "draft" | "incognito") => {
    const label = t(mode === "draft" ? "newSession.draft" : "sessionsView.incognitoLabel");
    const description = t(
      mode === "draft" ? "newSession.draftDescription" : "sessionsView.incognitoDescriptionTooltip",
    );
    return {
      mode,
      active: current() === mode,
      disabled,
      label,
      description,
      ariaLabel: mode === "draft" ? `${label}: ${description}` : label,
      toggle: () => current.update((shown) => (shown === mode ? "normal" : mode)),
    };
  };
  return {
    visibility: current.asReadonly(),
    toggles: computed(() => [toggle("draft"), toggle("incognito")]),
    noteOpen: signal(false),
    setNoteOpen: nothing,
  };
}

/** The parts of the New Session page in each state. The page itself: mock/screens.mjs. */
@Component({
  imports: [
    Button,
    CatalogBar,
    CloudProfileMenuItems,
    ConnectMachineDialog,
    DraftError,
    GalleryState,
    NewSessionComposerView,
    NewSessionIncognitoNotice,
    NewSessionSubmission,
    NewSessionVisibilityToggles,
    PickerSkeleton,
    RequiredSessionPlacement,
    SessionMenuItem,
  ],
  template: `
    @for (state of composers; track state.label) {
      <gallery-state [label]="state.label">
        <app-new-session-composer [options]="state.options()" [textarea]="state.textarea" />
      </gallery-state>
    }
    @if (message; as message) {
      <gallery-state label="The message while its session starts">
        <app-new-session-submission [message]="message" [openImage]="openImage" />
      </gallery-state>
      <gallery-state label="A step of the start, without a picture beside the message">
        <app-new-session-submission
          avatarPlacement="footer"
          statusLabel="Preparing the cloud device"
          [message]="message"
          [openImage]="openImage"
        />
      </gallery-state>
      <gallery-state label="The session is there">
        <app-new-session-submission
          [message]="message"
          [openImage]="openImage"
          [completion]="{ label: 'Session ready', disabled: false, open: openSession }"
        />
      </gallery-state>
    }
    <gallery-state label="The session was not created">
      <app-draft-error message="Failed to create the session: the model provider did not answer." />
    </gallery-state>
    <gallery-state label="A problem that can be undone">
      <app-draft-error
        message="The Gateway changed while the session was created. Check the list of sessions first."
        [reset]="openSession"
      />
    </gallery-state>
    @for (bar of bars; track bar.label) {
      <gallery-state [label]="bar.label"><app-catalog-bar [params]="bar.params" /></gallery-state>
    }
    @for (placement of placements; track placement.label) {
      <gallery-state [label]="placement.title">
        <div class="new-session-page__triggers">
          <app-required-session-placement [placement]="placement" />
        </div>
      </gallery-state>
    }
    <gallery-state label="Pickers on their way"><app-picker-skeleton tray /></gallery-state>
    @for (control of controls; track control.label) {
      <gallery-state [label]="control.label">
        <div class="new-session-page__incognito-rail new-session-gallery__rail">
          <app-new-session-visibility-toggles [control]="control.control" />
        </div>
      </gallery-state>
    }
    <gallery-state label="What incognito means">
      <app-new-session-incognito-notice [active]="true" />
    </gallery-state>
    <gallery-state label="Rows of the environment picker, with a card for each">
      <div
        class="new-session-page__picker-popover new-session-page__picker-panel new-session-gallery__list"
      >
        @for (row of rows; track row.value) {
          <app-session-menu-item [item]="row" />
        }
        <app-cloud-profile-menu-items [params]="cloud()" />
      </div>
    </gallery-state>
    @for (dialog of dialogs; track dialog.id) {
      <gallery-state label="Connect a device: {{ dialog.id }}">
        <button
          appButton
          type="button"
          kind="secondary"
          [id]="'connect-' + dialog.id"
          (click)="opened.set(dialog.id)"
        >
          Open
        </button>
        <app-connect-machine-dialog
          [params]="opened() === dialog.id ? dialog.open : dialog.closed"
        />
      </gallery-state>
    }
  `,
  styles: `
    .new-session-gallery__rail {
      position: static;
      display: flex;
      gap: 4px;
    }

    .new-session-gallery__list {
      --picker-row-inset: 8px;
      --picker-row-height: 30px;

      display: grid;
      max-width: 300px;
      padding: 4px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
    }
  `,
  providers: [
    { provide: APPLICATION_CONTEXT, useValue: app.context },
    { provide: APPLICATION_GATEWAY, useValue: app.gateway },
    GatewayService,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class NewSessionSection {
  protected readonly composers = COMPOSERS.map(({ label, options }) => ({
    label,
    ...composer(options),
  }));
  protected readonly message = buildLocalUserMessage({
    createdAt: Date.now(),
    text: "Compare the release notes of the last two versions.\n\n- What changed for people who run their own gateway?\n- Keep it **short**.",
    sender: { identity: { type: "profile", id: "profile-ada" }, name: "Ada" },
  });
  protected readonly openImage = nothing;
  protected readonly openSession = nothing;
  protected readonly rows = DEVICE_ROWS;
  protected readonly bars = [
    {
      label: "The address names a program",
      params: {
        runtime: { label: "Claude Code", title: "Runs in a terminal" },
        unavailable: false,
        retrying: false,
        retry: nothing,
      },
    },
    {
      label: "The Gateway does not know the program",
      params: { runtime: null, unavailable: true, retrying: false, retry: nothing },
    },
    {
      label: "Asking the Gateway again",
      params: { runtime: null, unavailable: true, retrying: true, retry: nothing },
    },
  ];
  protected readonly placements = [
    {
      title: "The Gateway decides where sessions run",
      label: "Cloud device",
      failed: false,
      loading: false,
      retry: nothing,
    },
    {
      title: "Its choice cannot be read",
      label: "The required environment is not available.",
      failed: true,
      loading: false,
      retry: nothing,
    },
  ];
  protected readonly controls = [
    { label: "Draft and incognito: off", control: visibility("normal") },
    { label: "Draft and incognito: incognito on", control: visibility("incognito") },
    { label: "Draft and incognito: starts as a draft", control: visibility("draft") },
    { label: "Draft and incognito: not allowed", control: visibility("normal", true) },
  ];

  private readonly machine = signal("standard");
  private readonly system = signal("linux");
  protected readonly cloud = computed((): CloudProfileMenuItemsOptions => ({
    profiles: [PROFILE, { id: "persistent", providerId: "example" }],
    selectedId: "aws",
    selectedOs: this.system(),
    selectedMachine: this.machine(),
    onSelectOs: (id) => this.system.set(id),
    onSelectMachine: (id) => this.machine.set(id),
    submitting: false,
    onSelect: nothing,
  }));

  protected readonly opened = signal("");
  protected readonly dialogs = [
    this.dialog("loading", { loading: true }),
    this.dialog("ready", { setup: SETUP }),
    this.dialog("refreshing", { setup: SETUP, loading: true }),
    this.dialog("failed", { error: { kind: "request", message: "Connection unavailable" } }),
    this.dialog("offline", {
      gatewayConnected: false,
      error: {
        kind: "unavailable",
        message: "The Gateway is disconnected. Open Connect a device again once it reconnects.",
      },
    }),
  ];

  private dialog(id: string, state: Partial<ConnectMachineDialogOptions>) {
    const closed: ConnectMachineDialogOptions = {
      open: false,
      loading: false,
      setup: null,
      error: null,
      gatewayConnected: true,
      subscribeRequests: () => nothing,
      onRefresh: nothing,
      onManageDevices: nothing,
      onClose: () => this.opened.set(""),
    };
    return { id, closed, open: { ...closed, ...state, open: true } };
  }
}

const SETUP: NonNullable<ConnectMachineDialogOptions["setup"]> = {
  setupId: "gallery",
  setupCode: "SYNTHETIC",
  joinUrl: "https://gateway.example.test/j/abcdef0123456789",
  command:
    "npx openclaw@latest connect https://gateway.example.test/j/abcdef0123456789 --session-host",
  serviceCommand: "npx openclaw@latest connect https://gateway.example.test/j/abcdef0123456789",
  installedCommand: "openclaw connect https://gateway.example.test/j/abcdef0123456789 --installed",
  gatewayUrl: "wss://gateway.example.test",
  auth: "token",
  urlSource: "gallery",
  access: "node",
  expiresAtMs: Date.now() + 600_000,
};
