import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import {
  DecisionModelPicker,
  type DecisionModelEntry,
} from "../../app/shared/model/decision-model-picker";
import { ModelPicker, type ModelPickerOption } from "../../app/shared/model/model-picker";
import {
  FallbackChainEditor,
  ModelSettingsRows,
  type ModelSettingsInput,
} from "../../app/shared/model/model-settings-rows";
import { ProviderIcon } from "../../app/shared/model/provider-icon";
import {
  type ProviderUsageDetails,
  ProviderUsagePanel,
} from "../../app/shared/model/provider-usage-panel";
import { SettingsSection } from "../../app/shared/settings-kit/settings-section";
import { InlineAlert } from "../../app/shared/ui/inline-alert";
import { GalleryState } from "../gallery-state";

const PROVIDERS = [
  ["anthropic", "Anthropic"],
  ["openai", "OpenAI"],
  ["google", "Google"],
  ["mistral", "Mistral"],
  ["ollama", "Ollama"],
  ["example-lab", "Example Lab"],
] as const;
const MODELS: ModelPickerOption[] = PROVIDERS.flatMap(([provider, name]) =>
  ["Large", "Small"].map((size) => ({
    value: `${provider}/${size.toLowerCase()}`,
    label: `${name} ${size}`,
    provider,
    description: size === "Large" ? "200k context" : undefined,
  })),
);
const MANY: ModelPickerOption[] = Array.from({ length: 1200 }, (_, index) => {
  const [provider, name] = PROVIDERS[index % PROVIDERS.length]!;
  return { value: `${provider}/m${index}`, label: `${name} model ${index + 1}`, provider };
});
const DECISIONS = [
  { provider: "anthropic", id: "small", name: "Anthropic Small" },
  { provider: "openai", id: "small", name: "OpenAI Small" },
] as DecisionModelEntry[];

const HOUR = 3_600_000;
const inFuture = (hours: number) => Date.now() + hours * HOUR;
const day = (back: number) => new Date(Date.now() - back * 24 * HOUR).toISOString().slice(0, 10);

const LIMITS: ProviderUsageDetails = {
  windows: [
    { label: "Week", usedPercent: 78, resetAt: inFuture(80) },
    { label: "5h", usedPercent: 32, resetAt: inFuture(3) },
    { label: "Week", groupLabel: "Large models only", usedPercent: 96, resetAt: inFuture(80) },
  ],
};
const COSTS: ProviderUsageDetails = {
  windows: [],
  billing: [
    { type: "balance", amount: 48.2, unit: "USD" },
    { type: "budget", used: 61.75, limit: 100, unit: "USD" },
  ],
  costHistory: {
    unit: "USD",
    periodDays: 30,
    daily: Array.from({ length: 30 }, (_, index) => ({
      date: day(29 - index),
      amount: 1 + ((index * 7) % 11) * 0.6,
      requests: 40 + index,
      inputTokens: 120_000,
      cacheReadTokens: 80_000,
      cacheWriteTokens: 6_000,
      outputTokens: 14_000,
      totalTokens: 220_000,
    })),
    models: [
      { name: "large", totalTokens: 4_300_000 },
      { name: "small", totalTokens: 1_900_000 },
    ],
    categories: [
      { name: "Input", amount: 60 },
      { name: "Output", amount: 41.5 },
    ],
  } as ProviderUsageDetails["costHistory"],
  summary: "Prices are those of the provider’s list.",
};

@Component({
  selector: "gallery-model",
  imports: [
    DecisionModelPicker,
    FallbackChainEditor,
    GalleryState,
    InlineAlert,
    ModelPicker,
    ModelSettingsRows,
    ProviderIcon,
    ProviderUsagePanel,
    SettingsSection,
  ],
  templateUrl: "./model.html",
  styles: `
    .icons {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
      align-items: center;

      > span {
        display: inline-flex;
        gap: var(--space-2);
        align-items: center;
      }
    }

    .fields {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
      gap: var(--space-4);
      align-items: start;
    }

    .usage {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr));
      gap: var(--space-4);
      align-items: start;

      > app-provider-usage {
        padding: var(--space-4);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
      }
    }
  `,
  providers: [{ provide: APPLICATION_CONTEXT, useValue: null }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ModelSection {
  protected readonly icons = [
    "anthropic",
    "openai",
    "codex",
    "google",
    "gemini",
    "mistral",
    "ollama",
    "openrouter",
    "llmman",
    "example-lab",
  ];
  protected readonly sizes = [16, 20, 28, 40];
  protected readonly configured = {
    displayName: "House model",
    providerIcon: { source: "builtin", name: "sparkles" },
  } as const;
  protected readonly models = MODELS;
  protected readonly many = MANY;
  protected readonly decisions = DECISIONS;
  protected readonly model = signal("anthropic/large");
  protected readonly other = signal("anthropic/large");
  protected readonly big = signal("openai/m601");
  protected readonly custom = signal("example/own-model");
  protected readonly decision = signal<string | null>(null);

  protected readonly limits = LIMITS;
  protected readonly costs = COSTS;
  protected readonly both = { ...COSTS, windows: LIMITS.windows, summary: undefined };
  protected readonly failed = {
    windows: [],
    error: "The provider refused the usage request (HTTP 403).",
  };

  protected readonly rows = this.settings(false);
  protected readonly open = this.settings(true);

  private settings(hasAdvanced: boolean): ModelSettingsInput {
    const picker = (value: string) => ({ value, options: MODELS, onChange: () => {} });
    const fallback = (fallbacks: string[]) => ({
      fallbacks,
      options: MODELS,
      isExcluded: () => false,
      disabled: false,
      onChange: () => {},
    });
    const behavior = { onChange: () => {}, onReset: () => {}, disabled: false };
    return {
      primary: picker("anthropic/large"),
      thinking: { ...behavior, value: hasAdvanced ? "high" : undefined, overridden: hasAdvanced },
      thinkingLevels: [
        { id: "off", label: "Off" },
        { id: "low", label: "Low" },
        { id: "high", label: "High" },
      ],
      speed: { ...behavior, overridden: false, saving: hasAdvanced },
      model: {
        id: "large",
        name: "Anthropic Large",
        provider: "anthropic",
        available: true,
        supportsFastMode: true,
      },
      hasAdvanced,
      fallback: fallback(["openai/large", "google/large", "mistral/large"]),
      subagent: picker("anthropic/small"),
      utility: picker("openai/small"),
      utilityFallback: fallback([]),
      decision: {
        id: hasAdvanced ? "decision-open" : "decision",
        models: DECISIONS,
        value: undefined,
        inherit: { model: "openai/small" },
        disabled: false,
        onChange: () => {},
      },
    };
  }
}
