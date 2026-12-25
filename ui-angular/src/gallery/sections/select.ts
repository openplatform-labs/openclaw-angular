import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { ChannelPicker, type ChannelPickerOption } from "../../app/shared/select/channel-picker";
import { EmojiPicker } from "../../app/shared/select/emoji-picker";
import { EmojiSearchPanel } from "../../app/shared/select/emoji-search-panel";
import { MultiSelect } from "../../app/shared/select/multi-select";
import { PhoneSheet, PhoneSheetTrigger } from "../../app/shared/select/phone-sheet";
import {
  PickerGroupLeading,
  PickerHeader,
  PickerLeading,
  type PickerOption,
  PickerRow,
  PickerTrigger,
  SelectPicker,
} from "../../app/shared/select/select-picker";
import { SessionIconPicker } from "../../app/shared/select/session-icon-picker";
import { GalleryState } from "../gallery-state";

type Model = PickerOption & { readonly maker?: string };

const MODELS: Model[] = [
  { value: "", label: "Use the default" },
  { value: "opus", label: "Claude Opus", maker: "Anthropic", badgeText: "New" },
  { value: "sonnet", label: "Claude Sonnet", maker: "Anthropic", description: "Fast and capable" },
  { value: "haiku", label: "Claude Haiku", maker: "Anthropic" },
  { value: "gpt", label: "GPT", maker: "OpenAI" },
  {
    value: "gpt-pro",
    label: "GPT Pro",
    maker: "OpenAI",
    disabled: true,
    disabledReason: "Needs an API key with access to this model.",
  },
  { value: "gemini", label: "Gemini", maker: "Google", description: "Reads long documents" },
  { value: "flash", label: "Gemini Flash", maker: "Google", disabled: true },
  { value: "llama", label: "Llama", maker: "Meta" },
  { value: "mistral", label: "Mistral Large", maker: "Mistral" },
];

@Component({
  selector: "gallery-select",
  imports: [
    ChannelPicker,
    EmojiPicker,
    EmojiSearchPanel,
    GalleryState,
    MultiSelect,
    PhoneSheet,
    PhoneSheetTrigger,
    PickerGroupLeading,
    PickerHeader,
    PickerLeading,
    PickerRow,
    PickerTrigger,
    SelectPicker,
    SessionIconPicker,
  ],
  templateUrl: "./select.html",
  styles: `
    .fields,
    .wide-fields,
    .panels {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(240px, 100%), 1fr));
      gap: var(--space-4);
      align-items: start;
    }

    .wide-fields {
      grid-template-columns: minmax(0, 480px);
    }

    .panels {
      grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 340px));
      margin-block-start: var(--space-4);
    }

    small {
      color: var(--muted);
    }

    #model-error {
      color: var(--danger);
    }

    .mark {
      display: grid;
      place-items: center;
      width: 20px;
      height: 20px;
      border-radius: var(--radius-sm);
      background: var(--cds-tag-background-blue);
      color: var(--cds-tag-color-blue);
      font-size: 11px;
    }

    .small,
    .chip-mark {
      width: 16px;
      height: 16px;
    }

    .row {
      display: flex;
      gap: var(--space-4);
      align-items: center;
    }

    .grow {
      flex: 1;
    }

    .agent {
      display: inline-flex;
      gap: 8px;
      align-items: center;
      padding: 6px 10px;
      border-radius: var(--radius-full);
      background: var(--bg-elevated);
    }

    .agent.open {
      background: var(--surface-selected);
    }

    .heading {
      margin: 0;
      padding: 4px 8px;
      color: var(--muted);
      font-size: 11px;
      font-weight: 600;
    }

    .panel {
      padding: 4px 8px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
    }

    .phone {
      position: relative;
      width: min(360px, 100%);
      height: 260px;
      padding: 24px 8px 8px;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--popover);
    }

    .button {
      min-height: 32px;
      padding: 0 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--text);
      font: inherit;
    }

    .page {
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SelectSection {
  protected readonly model = signal<string | null>("sonnet");
  protected readonly other = signal<string | null>(null);
  protected readonly fallback = signal<string | null>("haiku");
  protected readonly oneOfMany = signal<string | null>("model-750");
  protected readonly sort = signal<string | null>("updated");
  protected readonly agent = signal<string | null>("main");
  protected readonly font = signal<string | null>("mono");
  protected readonly channel = signal<string | null>("telegram");
  protected readonly fallbacks = signal<readonly string[]>(["haiku", "gemini", "local/llama-4"]);
  protected readonly none = signal<readonly string[]>([]);
  protected readonly emoji = signal("🚀");
  protected readonly icon = signal<string | null>("🦞");
  protected readonly color = signal<string | null>(null);
  protected readonly failed = signal(true);
  protected readonly retrying = signal(false);

  protected readonly models = MODELS;
  protected readonly named = MODELS.slice(1);
  protected readonly few: PickerOption[] = MODELS.slice(1, 5).map(({ value, label }) => ({
    value,
    label,
  }));
  protected readonly thousand: PickerOption[] = Array.from({ length: 1000 }, (_, index) => ({
    value: `model-${index}`,
    label: `Model ${String(index).padStart(4, "0")}`,
    description: index % 7 === 0 ? "With a description" : undefined,
    disabled: index === 751,
  }));
  protected readonly sessions: PickerOption[] = [
    {
      value: "desk",
      label: "agent:main:desk-review-2026",
      labelSuffix: "2026",
      badgeText: "Shared",
      description: "Opened from the desktop app",
    },
    { value: "phone", label: "agent:main:phone", badgeText: "Private" },
  ];
  protected readonly sorts: PickerOption[] = [
    { value: "updated", label: "Last updated" },
    { value: "created", label: "Created" },
    { value: "agent", label: "Agent" },
  ];
  protected readonly agents: PickerOption[] = [
    { value: "main", label: "Molty", description: "default" },
    { value: "research", label: "Research", description: "3 sessions" },
  ];
  protected readonly fonts: PickerOption[] = [
    { value: "sans", label: "Sans", labelStyle: "font-family: var(--font-body)" },
    { value: "mono", label: "Mono", labelStyle: "font-family: var(--mono)" },
    { value: "serif", label: "Serif", labelStyle: "font-family: serif" },
  ];
  protected readonly channels: ChannelPickerOption[] = [
    { value: "last", label: "Last used", kind: "neutral" },
    { value: "telegram", label: "Telegram" },
    { value: "slack", label: "Slack" },
    { value: "discord", label: "Discord", disabled: true, disabledReason: "Not connected" },
  ];
  protected readonly favorites = [..."🦞🚀✨🐬🦊🤖🌻🧠🎨📚🌍🔥🌈🦉🐙🌙🎯💡🧪🎵💜🌟🐱🦋"];

  protected readonly byMaker = ({ maker }: Model) =>
    maker ? { id: maker, label: maker } : undefined;

  protected retry(): void {
    this.failed.set(false);
    this.retrying.set(true);
    setTimeout(() => this.retrying.set(false), 1500);
  }
}
