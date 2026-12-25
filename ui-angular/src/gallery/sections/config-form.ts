import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  ElementRef,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
} from "@angular/core";
import type { ConfigUiHints } from "@ui/api/types.ts";
import { analyzeConfigSchema } from "@ui/components/config-form.analyze.ts";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import { configFieldId, type JsonSchema } from "@ui/components/config-form.shared.ts";
import { copyWithPathPatch, REDACTED_SENTINEL } from "@ui/lib/config-form-utils.ts";
import type { ConfigSecretFields } from "@ui/lib/config/config-secret-fields.ts";
import type { StoredSecretSource } from "@ui/lib/config/stored-secret-source.ts";
import {
  ConfigForm,
  ConfigFormActions,
  ConfigFormPrelude,
} from "../../app/shared/config-form/config-form";
import { ConfigNode } from "../../app/shared/config-form/config-node";
import type { ConfigFormData } from "../../app/shared/config-form/config-section";
import { ConfigTierGroups } from "../../app/shared/config-form/config-tier-groups";
import { SettingsGroup } from "../../app/shared/settings-kit/settings-section";
import { SettingsRow } from "../../app/shared/settings-kit/settings-row";
import { SettingsValue } from "../../app/shared/settings-kit/settings-status";
import { Button } from "../../app/shared/ui/button";
import { GalleryState } from "../gallery-state";

type Config = Record<string, unknown>;
type Properties = Record<string, JsonSchema>;

const LONG_HELP =
  "How messages wait while a run is active. Use steer to put them into the active run, or collect to send them together when it ends.";

const object = (properties: Properties, more: Partial<JsonSchema> = {}): JsonSchema => ({
  type: "object",
  properties,
  ...more,
});

const text = (title: string, more: Partial<JsonSchema> = {}): JsonSchema => ({
  type: "string",
  title,
  ...more,
});

/** Opens what a person would open, and types what they would type, after the first render. */
@Directive({ selector: "[galleryAct]" })
class GalleryAct {
  /** `click:<selector>` or `<selector>=<text>`, one after the other. */
  readonly galleryAct = input.required<readonly string[]>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(async () => {
      for (const step of this.galleryAct()) {
        await new Promise((resolve) => setTimeout(resolve, 30));
        if (step.startsWith("click:")) {
          host.querySelector<HTMLElement>(step.slice(6))?.click();
          continue;
        }
        const separator = step.lastIndexOf("=>");
        const field = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(
          step.slice(0, separator),
        );
        if (!field) continue;
        field.value = step.slice(separator + 2);
        field.dispatchEvent(new Event("input", { bubbles: true }));
        field.dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
  }
}

/** A form whose owner keeps what it accepts. */
@Component({
  selector: "gallery-form",
  imports: [ConfigForm],
  template: `
    <app-config-form
      [form]="data()"
      [onPatch]="patch"
      [onRemove]="remove"
      [onOpenRaw]="raw() ? open : undefined"
      (showAdvancedChange)="advanced.set($event)"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryForm {
  readonly schema = input.required<Properties>();
  readonly value = input<Config>({});
  readonly hints = input<ConfigUiHints>({});
  readonly extra = input<Partial<ConfigFormData>>({});
  readonly refuses = input(false, { transform: booleanAttribute });
  readonly raw = input(true);
  readonly advanced = model(true);
  readonly opened = output();

  private readonly analysis = computed(() => analyzeConfigSchema(object(this.schema())));
  private readonly current = linkedSignal(() => this.value());
  protected readonly data = computed((): ConfigFormData => ({
    schema: this.analysis().schema,
    unsupportedPaths: this.analysis().unsupportedPaths,
    uiHints: this.hints(),
    value: this.current(),
    showAdvanced: this.advanced(),
    ...this.extra(),
  }));

  protected readonly patch = (path: Array<string | number>, value: unknown): boolean => {
    if (this.refuses()) return false;
    const next = copyWithPathPatch(this.current(), path, value);
    if (next.ok) this.current.set(next.value as Config);
    return next.ok;
  };
  protected readonly remove = (path: Array<string | number>) => this.patch(path, undefined);
  protected readonly open = () => this.opened.emit();
}

/** Stands in for the gateway: it knows where secrets come from and saves one after a moment. */
function secretFields(
  sources: Record<string, StoredSecretSource>,
  held: Record<string, string> = {},
): ConfigSecretFields {
  const texts = new Map(Object.entries(held));
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  const key = (path: Array<string | number>) => path.join(".");
  return {
    source: (path) => sources[key(path)] ?? { kind: "literal" },
    read: (path) => texts.get(key(path)),
    hold: (path, value) => {
      texts.set(key(path), value);
      notify();
    },
    release: (path) => {
      texts.delete(key(path));
      notify();
    },
    save: async () => ({ ok: true }),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const addButton = (field: string, draft: string) =>
  `click:[aria-controls="${configFieldId(["drafts", field], draft)}"]`;

const token = (title: string) => text(title, { description: "Signs in to the service." });

@Component({
  selector: "gallery-config-form",
  imports: [
    Button,
    ConfigForm,
    ConfigFormActions,
    ConfigFormPrelude,
    ConfigNode,
    ConfigTierGroups,
    GalleryAct,
    GalleryForm,
    GalleryState,
    SettingsGroup,
    SettingsRow,
    SettingsValue,
  ],
  templateUrl: "./config-form.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ConfigFormSection {
  protected readonly advanced = signal(false);
  protected readonly keep = (): boolean => true;
  protected readonly refuse = (): boolean => false;

  protected readonly scalars: Properties = {
    messages: object(
      {
        name: text("Name", { description: "Shown in the header of every message." }),
        owner: text("Owner", { minLength: 1 }),
        greeting: text("Greeting", { default: "Hello" }),
        prompt: text("Instructions", {
          description: "Added to the start of every run.",
          default: "Be brief.",
        }),
        phone: text("Phone number", { description: "The number that sends." }),
        retries: {
          type: "integer",
          title: "Retries",
          minimum: 0,
          maximum: 9,
          default: 3,
          description: "How often a failed message is sent again.",
        },
        media: { type: "integer", title: "Media limit", exclusiveMinimum: 0, default: 50 },
        volume: { type: "number", title: "Volume", multipleOf: 0.5 },
        level: { title: "Level", enum: ["low", "medium", "high"], default: "medium" },
        queue: {
          title: "Queue",
          description: LONG_HELP,
          enum: ["steer", "followup", "collect", "interrupt", "drop"],
          default: "steer",
        },
        color: { title: "Color", enum: ["blue", "red", "green", "gray"] },
        enabled: { type: "boolean", title: "Send receipts", description: LONG_HELP },
        preview: { type: "boolean", title: "Link previews", default: true },
        inherited: { type: "boolean", title: "Typing indicator" },
        limit: { anyOf: [{ type: "string" }, { type: "number" }], title: "Size limit" },
        extra: { title: "Extra values", description: "Any JSON value." },
      },
      { required: ["owner", "color"], description: "How messages are sent and shown." },
    ),
  };
  protected readonly scalarHints: ConfigUiHints = {
    "messages.prompt": { multiline: true },
    "messages.phone": { presentation: "phone-number" },
    "messages.inherited": { placeholder: "Default: on" },
  };
  protected readonly scalarValue: Config = {
    messages: {
      name: "Kitchen",
      phone: "+4930123456",
      volume: 1.5,
      enabled: true,
      extra: { tags: ["a", "b"] },
    },
  };

  protected readonly errors: Properties = {
    limits: object(
      {
        owner: text("Owner", { minLength: 3 }),
        contact: text("Contact", {
          pattern: "^[a-z]+$",
          description: "Who gets the reports.",
        }),
        port: { type: "integer", title: "Port", minimum: 1, maximum: 65535 },
        rate: { type: "integer", title: "Rate", minimum: 1, description: "Messages per minute." },
        shape: { title: "Shape", anyOf: [{ type: "object" }, { type: "array" }] },
        names: { type: "array", title: "Names", items: { type: "string", minLength: 2 } },
        labels: { type: "object", title: "Labels", additionalProperties: { type: "string" } },
      },
      { required: ["owner"] },
    ),
  };
  protected readonly errorValue: Config = {
    limits: { owner: "Ada", names: ["alpha", "beta"], labels: { red: "stop", green: "go" } },
  };
  protected readonly errorSteps = [
    '[aria-label="Owner"]=>A',
    '[aria-label="Contact"]=>A.B',
    '[aria-label="Port"]=>0',
    '[aria-label="Rate"]=>0',
    '[aria-label="Shape"]=>{"open":',
    '[aria-label="Names"]=>x',
    '[aria-label="Key: red"]=>green',
  ];

  protected readonly secrets: Properties = {
    channels: object({
      stored: token("Stored token"),
      environment: token("Token from the environment"),
      reference: {
        title: "Token by reference",
        anyOf: [{ type: "string" }, { type: "object" }],
      },
      empty: token("Empty token"),
      placeholder: token("Token with a placeholder"),
    }),
    drafts: object({
      typed: token("Typed token"),
      saving: token("Saving token"),
      failed: token("Refused token"),
      saved: token("Saved token"),
    }),
  };
  protected readonly secretHints = Object.fromEntries(
    Object.entries(this.secrets).flatMap(([section, { properties }]) =>
      Object.keys(properties ?? {}).map((key) => [`${section}.${key}`, { sensitive: true }]),
    ),
  );
  protected readonly secretValue: Config = {
    channels: {
      stored: REDACTED_SENTINEL,
      environment: REDACTED_SENTINEL,
      reference: { source: "env", provider: "default", id: "TOKEN" },
      placeholder: "${SERVICE_TOKEN}",
    },
    drafts: {
      typed: REDACTED_SENTINEL,
      saving: REDACTED_SENTINEL,
      failed: REDACTED_SENTINEL,
      saved: REDACTED_SENTINEL,
    },
  };
  protected readonly secretExtra: Partial<ConfigFormData> = {
    secretFields: {
      ...secretFields(
        { "channels.environment": { kind: "environment", name: "SERVICE_TOKEN" } },
        {
          "drafts.typed": "example",
          "drafts.saving": "example",
          "drafts.failed": "example",
          "drafts.saved": "example",
        },
      ),
      save: async ([, field]) =>
        field === "failed"
          ? { ok: false, error: "The gateway is not connected." }
          : field === "saved"
            ? { ok: true }
            : new Promise<never>(() => undefined),
    },
  };
  protected readonly secretSteps = [
    'click:[aria-label="Save: Saving token"]',
    'click:[aria-label="Save: Refused token"]',
    'click:[aria-label="Save: Saved token"]',
  ];

  protected readonly hiddenSecret: ConfigNodeRenderParams = {
    schema: token("Hidden token"),
    value: "example",
    path: ["draft", "hidden"],
    hints: { "draft.hidden": { sensitive: true } },
    unsupported: new Set(),
    disabled: false,
    onToggleSensitivePath: () => undefined,
    onPatch: () => true,
  };
  protected readonly shownSecret: ConfigNodeRenderParams = {
    ...this.hiddenSecret,
    schema: token("Shown token"),
    path: ["draft", "shown"],
    hints: { "draft.shown": { sensitive: true } },
    isSensitivePathRevealed: () => true,
  };
  protected readonly multilineSecret: ConfigNodeRenderParams = {
    ...this.hiddenSecret,
    schema: { title: "Key file", anyOf: [{ type: "object" }, { type: "array" }] },
    value: REDACTED_SENTINEL,
    path: ["draft", "keyFile"],
    hints: { "draft.keyFile": { sensitive: true } },
    secretFields: secretFields({}, { "draft.keyFile": '{ "key": "example" }' }),
  };

  protected readonly collections: Properties = {
    routes: object({
      names: {
        type: "array",
        title: "Names",
        description: "Who may write.",
        items: { type: "string" },
      },
      numbers: {
        type: "array",
        title: "Ports",
        items: { type: "integer", minimum: 1 },
        maxItems: 2,
      },
      servers: {
        type: "array",
        title: "Servers",
        items: object({ host: text("Host"), port: { type: "integer", title: "Port" } }),
      },
      empty: { type: "array", title: "Nothing yet", items: { type: "string" } },
      labels: {
        type: "object",
        title: "Labels",
        description: "Names for colors.",
        additionalProperties: { type: "string" },
      },
      data: { type: "object", title: "Free values", additionalProperties: true },
    }),
    bindings: {
      type: "array",
      items: object({
        type: { type: "string", enum: ["route", "acp"] },
        match: object({ channel: text("Channel") }),
      }),
    },
  };
  protected readonly collectionValue: Config = {
    routes: {
      names: ["ada", "grace"],
      numbers: [80, 443],
      servers: [{ host: "one.example", port: 80 }],
      labels: { red: "stop", green: "go" },
      data: { first: { a: 1 } },
    },
    bindings: [
      { type: "route", match: { channel: "telegram" } },
      { type: "acp", match: { channel: "slack" } },
    ],
  };

  protected readonly drafts: Properties = {
    drafts: object({
      names: { type: "array", title: "Names", items: { type: "string", pattern: "^[a-z]{3}$" } },
      labels: {
        type: "object",
        title: "Codes",
        additionalProperties: { type: "string", pattern: "^[0-9]{3}$" },
      },
      groups: {
        type: "array",
        title: "Groups",
        items: object({ name: text("Name", { pattern: "^[a-z]{3}$" }) }, { required: ["name"] }),
      },
      connection: object(
        { host: text("Host", { minLength: 1 }), port: { type: "integer", title: "Port" } },
        { title: "Connection", required: ["host", "port"] },
      ),
    }),
  };
  protected readonly draftSteps = [
    addButton("names", "array-draft"),
    "[data-collection-draft-value]=>x",
    "click:.cfg-collection-draft__actions button",
    addButton("labels", "map-draft"),
    addButton("groups", "array-draft"),
  ];

  protected readonly objects: Properties = {
    agents: object({
      model: {
        title: "Model",
        anyOf: [
          { type: "string" },
          object({
            primary: text("Primary model"),
            fallbacks: { type: "array", title: "Fallback models", items: { type: "string" } },
          }),
        ],
      },
      sandbox: object(
        {
          mode: text("Mode"),
          network: object(
            { host: text("Host"), proxy: text("Proxy") },
            { title: "Network", description: "How the sandbox reaches other computers." },
          ),
        },
        { title: "Sandbox", description: LONG_HELP },
      ),
      heartbeat: object({ every: text("Every"), prompt: text("Prompt") }, { title: "Heartbeat" }),
    }),
  };
  protected readonly objectValue: Config = {
    agents: { model: "example/model", sandbox: { mode: "all" } },
  };

  protected readonly unsupported: Properties = {
    lab: object({
      policy: { title: "Policy", anyOf: [{ type: "string" }, { const: { enabled: true } }] },
      name: text("Name"),
    }),
  };

  protected readonly tiers: Properties = {
    gateway: object({
      port: { type: "integer", title: "Port" },
      bind: text("Bind address"),
      trace: { type: "boolean", title: "Trace requests" },
    }),
  };
  protected readonly tierHints: ConfigUiHints = {
    gateway: { docsUrl: "https://docs.openclaw.ai/gateway" },
    "gateway.port": { advanced: false },
    "gateway.bind": { advanced: true },
    "gateway.trace": { advanced: true },
  };
  protected readonly tierParams = computed((): ConfigNodeRenderParams => ({
    schema: this.tiers["gateway"]!,
    value: { port: 18789 },
    path: ["gateway"],
    hints: this.tierHints,
    unsupported: new Set(),
    disabled: false,
    showLabel: false,
    onPatch: () => true,
  }));
  protected readonly curated: Partial<ConfigFormData> = {
    curatedSections: {
      agents: {
        label: "Agent defaults",
        summarizeObject: (_path, value) => (value === undefined ? "Default" : "Changed"),
      },
    },
  };

  protected readonly compact: ConfigNodeRenderParams = {
    schema: object({
      host: text("Host"),
      port: { type: "integer", title: "Port", default: 80 },
      secure: { type: "boolean", title: "Secure" },
      tags: { type: "array", title: "Tags", items: { type: "string" } },
    }),
    value: { host: "one.example", secure: true, tags: ["a"] },
    path: ["plugin"],
    hints: {},
    unsupported: new Set(),
    disabled: false,
    compact: true,
    onPatch: () => true,
  };

  protected readonly saved = signal<Config>({ retries: 3 });
  /** An owner that saves each value takes it only when the field is left. */
  protected readonly savedOnLeave = computed((): ConfigNodeRenderParams => ({
    schema: object({ retries: { type: "integer", title: "Saved retries", minimum: 1 } }),
    value: this.saved(),
    path: ["saved"],
    hints: {},
    unsupported: new Set(),
    disabled: false,
    showLabel: false,
    commitOnBlur: true,
    onPatch: ([, field], value) => {
      this.saved.update((saved) => ({ ...saved, [String(field)]: value }));
    },
  }));

  protected readonly noHeading: Partial<ConfigFormData> = {
    activeSection: "relay",
    repeatedHeadings: ["Relay"],
  };
  protected readonly relay: Properties = { relay: object({ port: text("Port") }) };
  protected readonly relayHints: ConfigUiHints = {
    relay: { docsUrl: "https://docs.openclaw.ai/gateway" },
    "relay.port": { advanced: false },
  };
  protected readonly noSchema: ConfigFormData = { schema: null, uiHints: {}, value: null };
  protected readonly wrongSchema: ConfigFormData = {
    schema: { type: "string" },
    uiHints: {},
    value: null,
  };
  protected readonly emptySection: ConfigFormData = {
    schema: object(this.tiers),
    uiHints: {},
    value: {},
    activeSection: "missing",
  };
}
