import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  type TemplateRef,
  viewChild,
} from "@angular/core";
import { IconDirective } from "../../app/shared/carbon/icon.directive";
import { ModalDialog } from "../../app/shared/dialogs/modal-dialog";
import { Hovercard } from "../../app/shared/floating/hovercard.directive";
import {
  Menu,
  MenuBody,
  type MenuEntry,
  type MenuItem,
  type MenuItemContext,
  type MenuSelectEvent,
} from "../../app/shared/floating/menu";
import { MenuHeading } from "../../app/shared/floating/menu-heading";
import { MenuRow } from "../../app/shared/floating/menu-row.directive";
import { ContextMenu, MenuTrigger } from "../../app/shared/floating/menu-trigger.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../../app/shared/floating/popover";
import { TitleTooltips } from "../../app/shared/floating/title-tooltips";
import { TooltipProvider } from "../../app/shared/floating/tooltip-provider";
import { Tooltip } from "../../app/shared/floating/tooltip.directive";
import { HeaderSearch } from "../../app/shared/ui/header-search";
import { IconButton } from "../../app/shared/ui/icon-button";
import { iconFor } from "../../app/shared/ui/icons";
import { SwitchIndicator } from "../../app/shared/ui/switch-indicator";
import { GalleryState } from "../gallery-state";

const MODELS = ["Opus", "Sonnet", "Haiku", "GPT", "Gemini", "Llama", "Mistral", "Qwen"];

@Component({
  selector: "gallery-floating",
  imports: [
    ContextMenu,
    GalleryState,
    HeaderSearch,
    Hovercard,
    IconButton,
    IconDirective,
    Menu,
    MenuBody,
    MenuHeading,
    MenuRow,
    MenuTrigger,
    ModalDialog,
    Popover,
    PopoverBody,
    PopoverTrigger,
    SwitchIndicator,
    Tooltip,
    TooltipProvider,
  ],
  templateUrl: "./floating.html",
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4);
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

    .area {
      display: grid;
      place-items: center;
      min-height: 120px;
      border: 1px dashed var(--border);
      border-radius: var(--radius-sm);
      color: var(--muted);
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .empty {
      padding: 4px 8px;
      color: var(--muted);
    }

    .stepper {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .stepper > input {
      width: 48px;
    }

    .card {
      display: grid;
      gap: 6px;
      width: 240px;
    }

    .truncated {
      display: block;
      width: 120px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    p {
      margin: 0;
    }

    output {
      display: block;
      min-height: 20px;
      color: var(--muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class FloatingSection {
  protected readonly more = iconFor("moreHorizontal");
  protected readonly search = iconFor("search");
  protected readonly last = signal("Nothing chosen yet");
  protected readonly query = signal("");
  protected readonly wrap = signal(true);
  protected readonly dialog = signal(false);
  protected readonly numbers = signal(false);
  private readonly indicator = viewChild<TemplateRef<MenuItemContext>>("indicator");
  protected readonly density = signal("comfortable");
  protected readonly size = signal(13);
  protected readonly failed = signal(true);
  protected readonly loads = signal(0);
  protected readonly open = signal(false);
  protected readonly target = signal("the area");

  protected readonly actions: readonly MenuEntry[] = [
    { id: "rename", label: "Rename", icon: iconFor("edit"), shortcut: "r" },
    {
      id: "archive",
      label: "Archive",
      icon: iconFor("archive"),
      shortcut: "a",
      shortcutAlias: { modifiers: ["mod", "shift"], key: "a" },
    },
    { id: "copy", label: "Copy link", icon: iconFor("copy"), details: "3 min" },
    { id: "pin", label: "Pin", icon: iconFor("pin"), disabled: true },
    {
      id: "share",
      label: "Share",
      icon: iconFor("globe"),
      disabled: true,
      focusableWhenDisabled: true,
      title: "Only the owner can share this session",
    },
    { kind: "separator", id: "line" },
    { id: "delete", label: "Delete", icon: iconFor("trash"), variant: "danger", shortcut: "d" },
  ];

  protected readonly view = computed((): readonly MenuEntry[] => [
    { kind: "heading", id: "text", label: "Text", trailing: `${this.size()} px` },
    {
      id: "wrap",
      label: "Wrap long lines",
      type: "checkbox",
      checked: this.wrap(),
      closeOnSelect: false,
      onSelect: () => this.wrap.update((on) => !on),
    },
    {
      id: "numbers",
      label: "Line numbers",
      type: "checkbox",
      class: "oc-menu-item--switch",
      checked: this.numbers(),
      details: this.indicator(),
      closeOnSelect: false,
      onSelect: () => this.numbers.update((on) => !on),
    },
    { kind: "separator", id: "line" },
    { kind: "heading", id: "density", label: "Density" },
    {
      kind: "group",
      id: "densities",
      label: "Density",
      items: ["compact", "comfortable", "spacious"].map((id) => ({
        id,
        label: id[0]!.toUpperCase() + id.slice(1),
        type: "radio" as const,
        checked: this.density() === id,
        closeOnSelect: false,
        onSelect: () => this.density.set(id),
      })),
    },
  ]);

  protected readonly nested: readonly MenuEntry[] = [
    { id: "open", label: "Open", icon: iconFor("folder") },
    {
      id: "move",
      label: "Move to",
      icon: iconFor("folder"),
      children: () => [
        { id: "inbox", label: "Inbox" },
        { id: "later", label: "Later" },
        {
          id: "projects",
          label: "Projects",
          children: [
            { id: "alpha", label: "Alpha" },
            { id: "beta", label: "Beta", checked: true, type: "radio" },
          ],
        },
      ],
    },
    {
      id: "colour",
      label: "Colour",
      shortcut: "c",
      children: [
        { id: "red", label: "Red" },
        { id: "blue", label: "Blue" },
      ],
    },
    { id: "blocked", label: "Permissions", disabled: true, children: [{ id: "x", label: "X" }] },
    { id: "close", label: "Close" },
  ];

  protected readonly links: readonly MenuEntry[] = [
    { id: "settings", label: "Settings", href: "#settings", icon: iconFor("settings") },
    {
      id: "docs",
      label: "Documentation",
      href: "https://example.com/",
      target: "_blank",
      rel: "noreferrer",
      icon: iconFor("externalLink"),
    },
    { id: "off", label: "Not available here", href: "#off", disabled: true },
  ];

  protected readonly models = computed((): readonly MenuEntry[] => {
    const query = this.query().toLowerCase();
    const found = MODELS.filter((name) => name.toLowerCase().includes(query));
    return found.map((name): MenuItem => ({ id: name, label: name, type: "radio" }));
  });
  protected readonly long: readonly MenuEntry[] = Array.from({ length: 40 }, (_, index) => ({
    id: String(index),
    label: `Session ${index + 1} with a name that is much longer than the menu is wide`,
  }));

  constructor() {
    inject(TitleTooltips).start();
  }

  protected choose(event: MenuSelectEvent): void {
    this.last.set(`Chosen: ${event.detail.id}`);
  }

  protected readonly navigate = ({ href }: { href: string }) => this.last.set(`Go to ${href}`);

  protected step(by: number): void {
    this.size.update((size) => size + by);
  }
}
