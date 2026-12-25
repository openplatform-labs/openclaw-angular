import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import add from "@carbon/icons/es/add/16.js";
import edit from "@carbon/icons/es/edit/16.js";
import pin from "@carbon/icons/es/pin/16.js";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { CdsButton } from "../../app/shared/carbon/elements/button";
import { IconDirective } from "../../app/shared/carbon/icon.directive";
import { Button } from "../../app/shared/ui/button";
import { ChannelAvatar } from "../../app/shared/ui/channel-avatar";
import { ChannelIcon } from "../../app/shared/ui/channel-icon";
import { Checkbox } from "../../app/shared/ui/checkbox";
import { CopyButton } from "../../app/shared/ui/copy-button";
import { ElapsedTime } from "../../app/shared/ui/elapsed-time";
import { configErrorText, ErrorDetails } from "../../app/shared/ui/error-details";
import {
  HeaderSearch,
  HeaderSearchField,
  HeaderSearchToggle,
} from "../../app/shared/ui/header-search";
import { IconButton } from "../../app/shared/ui/icon-button";
import { brandIcon, iconFor, keyboardIcon, MaskIcon } from "../../app/shared/ui/icons";
import { InlineAlert } from "../../app/shared/ui/inline-alert";
import { Kbd, ShortcutHint, ShortcutKeys, ShortcutText } from "../../app/shared/ui/kbd";
import {
  AgentStartupState,
  LazyElementStateView,
  LazyViewError,
} from "../../app/shared/ui/lazy-view-error";
import { ConnectingSplash, LoadingSkeleton, LoadingState } from "../../app/shared/ui/loading-state";
import { MiddleTruncated, splitEnd, splitTail } from "../../app/shared/ui/middle-truncated";
import { RadioGroup, type RadioOption } from "../../app/shared/ui/radio-group";
import { RadioMark } from "../../app/shared/ui/radio-mark";
import { RefreshButton } from "../../app/shared/ui/refresh-button";
import { RelativeTime } from "../../app/shared/ui/relative-time";
import { ScrollStateDirective, TextOverflowDirective } from "../../app/shared/ui/scroll-state";
import { SearchField } from "../../app/shared/ui/search-field";
import { SensitiveInput } from "../../app/shared/ui/sensitive-input";
import { Sparkline, type SparklineSample } from "../../app/shared/ui/sparkline";
import { Spinner } from "../../app/shared/ui/spinner";
import { Switch } from "../../app/shared/ui/switch";
import { SwitchIndicator } from "../../app/shared/ui/switch-indicator";
import { TabPanel, Tabs } from "../../app/shared/ui/tabs";
import { GalleryState } from "../gallery-state";

const NOW = Date.now();

@Component({
  selector: "gallery-ui",
  imports: [
    AgentStartupState,
    Button,
    CdsButton,
    ChannelAvatar,
    ChannelIcon,
    Checkbox,
    ConnectingSplash,
    CopyButton,
    ElapsedTime,
    ErrorDetails,
    GalleryState,
    HeaderSearch,
    HeaderSearchField,
    HeaderSearchToggle,
    IconButton,
    IconDirective,
    InlineAlert,
    Kbd,
    LazyElementStateView,
    LazyViewError,
    LoadingSkeleton,
    LoadingState,
    MaskIcon,
    MiddleTruncated,
    RadioGroup,
    RadioMark,
    RefreshButton,
    RelativeTime,
    ScrollStateDirective,
    SearchField,
    SensitiveInput,
    ShortcutHint,
    ShortcutKeys,
    ShortcutText,
    Sparkline,
    Spinner,
    Switch,
    SwitchIndicator,
    TabPanel,
    Tabs,
    TextOverflowDirective,
  ],
  template: `
    <gallery-state label="Icons: by name, brand, keyboard, mask, spinner">
      <div class="row icons">
        <svg [appIcon]="iconFor('folder')"></svg>
        <svg [appIcon]="iconFor('pin', { filled: true })"></svg>
        <svg [appIcon]="brandIcon('github')"></svg>
        <svg [appIcon]="keyboardIcon('⌘')"></svg>
        <i [appMaskIcon]="'folder'" [size]="20"></i>
        <app-spinner />
        <app-spinner [size]="16" />
      </div>
    </gallery-state>

    <gallery-state label="Icon buttons: 28, 32, 36, pressed, busy, disabled, open menu, own icon">
      <div class="row">
        <button appIconButton label="Add 28" [icon]="add" [size]="28"></button>
        <button appIconButton label="Add 32" [icon]="add"></button>
        <button appIconButton label="Add 36" [icon]="add" [size]="36"></button>
        <button
          appIconButton
          data-pressed
          label="Pin"
          [icon]="pin"
          [pressed]="pinned()"
          (click)="pinned.set(!pinned())"
        ></button>
        <button appIconButton label="Saving" [icon]="edit" busy disabled></button>
        <button appIconButton label="Disabled" [icon]="edit" disabled></button>
        <button
          appIconButton
          label="Menu"
          [icon]="iconFor('moreHorizontal')"
          aria-haspopup="menu"
          aria-expanded="true"
        ></button>
        <button
          appIconButton
          label="Row icon"
          glyph="row"
          [icon]="iconFor('folder')"
          [tooltip]="false"
        ></button>
        <button appIconButton label="Own content"><app-spinner [size]="16" /></button>
        <app-refresh-button
          data-refresh
          label="Refresh"
          [busy]="busy()"
          (refresh)="busy.set(true)"
        />
        <app-refresh-button label="Refresh, busy" busy />
        <app-refresh-button label="Refresh, disabled" disabled />
      </div>
    </gallery-state>

    <gallery-state label="Copy buttons: framed, bare, disabled">
      <div class="row">
        <app-copy-button data-copy text="Copied text" />
        <app-copy-button text="Copied text" label="Copy the path" bare />
        <app-copy-button text="" label="Nothing to copy" disabled />
      </div>
    </gallery-state>

    <gallery-state label="Buttons without Carbon">
      <div class="row">
        <button appButton type="button">Primary</button>
        <button appButton type="button" kind="secondary">Secondary</button>
        <button appButton type="button" kind="tertiary">Tertiary</button>
        <button appButton type="button" kind="ghost" [icon]="add">With icon</button>
        <button appButton type="button" kind="danger">Danger</button>
        <button appButton type="button" busy>Primary</button>
        <button appButton type="button" kind="tertiary" busy>Tertiary</button>
        <button appButton type="button" disabled>Disabled</button>
        <button appButton type="button" kind="tertiary" disabled>Disabled</button>
        <button appButton type="button" size="md">Medium</button>
      </div>
      <p>The same with Carbon, to compare:</p>
      <div class="row">
        <cds-button size="sm">Primary</cds-button>
        <cds-button size="sm" kind="secondary">Secondary</cds-button>
        <cds-button size="sm" kind="tertiary">Tertiary</cds-button>
        <cds-button size="sm" kind="ghost">Ghost</cds-button>
        <cds-button size="sm" kind="danger">Danger</cds-button>
        <cds-button size="sm" disabled>Disabled</cds-button>
        <cds-button size="md">Medium</cds-button>
      </div>
    </gallery-state>

    <gallery-state
      label="Switches: small, medium, off, disabled, read-only, saving, pending, picture"
    >
      <div class="row">
        <app-switch data-switch label="Small" [(checked)]="on" />
        <app-switch label="Medium" size="md" [(checked)]="on" />
        <app-switch label="Off" [checked]="false" />
        <app-switch label="Refuses" description="Goes back" [checked]="false" [accept]="refuse" />
        <app-switch label="Disabled on" [checked]="true" disabled />
        <app-switch label="Disabled off" [checked]="false" disabled />
        <app-switch label="Read-only" [checked]="true" readOnly />
        <app-switch label="Saving" [checked]="true" saving />
        <app-switch label="Pending" [checked]="true" pending />
        <app-switch label="Pending, medium" size="md" [checked]="true" pending />
        <app-switch-indicator [checked]="true" />
        <app-switch-indicator [checked]="false" />
        <output data-switch-value>{{ on() ? "on" : "off" }}</output>
      </div>
    </gallery-state>

    <gallery-state label="Checkboxes">
      <div class="columns">
        <app-checkbox data-checkbox label="Accept" [(checked)]="accepted" />
        <app-checkbox label="With help" helperText="It can be changed later" [checked]="true" />
        <app-checkbox label="Some of them" indeterminate />
        <app-checkbox label="Disabled" disabled [checked]="true" />
        <app-checkbox label="Read only" readonly [checked]="true" />
        <app-checkbox label="Invalid" invalid invalidText="Accept this to go on" />
        <app-checkbox><strong>Own</strong> label</app-checkbox>
        <app-checkbox label="Only a name" hideLabel />
      </div>
    </gallery-state>

    <gallery-state label="Radio buttons">
      <div class="columns">
        <app-radio-group data-radio legend="Access" [options]="options" [(value)]="access" />
        <app-radio-group
          legend="Side by side"
          orientation="horizontal"
          helperText="The arrow keys select"
          [options]="shortOptions"
          [(value)]="access"
        />
        <app-radio-group legend="Disabled" [options]="shortOptions" value="ask" disabled />
        <app-radio-group
          legend="Invalid"
          [options]="shortOptions"
          value="ask"
          invalid
          invalidText="Choose another one"
        />
        <div class="row">
          <app-radio-mark [checked]="true" />
          <app-radio-mark />
          <app-radio-mark [checked]="true" disabled />
          <output data-radio-value>{{ access() }}</output>
        </div>
      </div>
    </gallery-state>

    <gallery-state label="Keyboard hints">
      <div class="row">
        <kbd [appKbd]="'Esc'" always></kbd>
        <kbd [appKbd]="['⌘', 'K']" always></kbd>
        <kbd [appKbd]="combo" always [applePlatform]="true"></kbd>
        <kbd [appKbd]="combo" always [applePlatform]="false"></kbd>
        <app-shortcut-keys [combo]="combo" always [applePlatform]="true" />
        <span class="surface"><app-shortcut-hint label="Search" [combo]="combo" /></span>
        <app-shortcut-text text="Press {shortcut} to search" [shortcut]="combo" />
      </div>
    </gallery-state>

    <gallery-state label="Inline alerts">
      <div class="stack">
        <app-inline-alert tone="danger" heading="The gateway did not answer">
          The connection was closed after 30 seconds.
          <cds-button data-alert-action size="sm" kind="tertiary">Retry the connection</cds-button>
        </app-inline-alert>
        <app-inline-alert
          tone="warning"
          heading="Two channels need attention"
          dismissible
          (dismiss)="dismissed.set(true)"
        >
          {{ longText }}
          <cds-button data-alert-action size="sm" kind="ghost">Later</cds-button>
          <cds-button data-alert-action size="sm" kind="tertiary">Open channels</cds-button>
        </app-inline-alert>
        <app-inline-alert tone="info">Only a text, without a heading or a button.</app-inline-alert>
        <app-inline-alert tone="success" heading="Saved" dismissible />
        <div class="narrow">
          <app-inline-alert tone="danger" heading="In a narrow panel" dismissible>
            {{ longText }}
            <cds-button data-alert-action size="sm" kind="tertiary">Retry</cds-button>
          </app-inline-alert>
        </div>
        <div class="narrow surface">
          <app-inline-alert compact tone="danger">The list could not be loaded.</app-inline-alert>
          <app-inline-alert compact tone="warning" heading="Offline" dismissible>
            The list can be out of date.
          </app-inline-alert>
          <app-inline-alert compact tone="info">
            Loaded from the cache.
            <button data-alert-action appButton type="button" kind="ghost">Reload</button>
          </app-inline-alert>
          <app-inline-alert compact tone="success">Everything is up to date.</app-inline-alert>
        </div>
      </div>
    </gallery-state>

    <gallery-state label="Truncated in the middle, fading, scroll state">
      <div class="stack narrow">
        <app-middle-truncated [head]="path.head" [tail]="path.tail" />
        <app-middle-truncated [head]="model.head" [tail]="model.tail" />
        <app-middle-truncated head="short/" tail="file.ts" />
        <app-middle-truncated [head]="arabic.head" [tail]="arabic.tail" />
        <span appTextOverflow data-fade>{{ longText }}</span>
        <span appTextOverflow>Fits</span>
        <div class="scroller" appScrollState tabindex="0" role="region" aria-label="Scrolls">
          {{ longText }} {{ longText }}
        </div>
      </div>
    </gallery-state>

    <gallery-state label="Times">
      <div class="row">
        <app-relative-time [timestampMs]="past" />
        <app-relative-time [timestampMs]="null" />
        <span><app-elapsed-time [startMs]="start" /></span>
        <span><app-elapsed-time [startMs]="start" [endMs]="start + 7_500_000" /></span>
        <span><app-elapsed-time [startMs]="start" singleUnit /></span>
        <span><app-elapsed-time [startMs]="start" minimumUnit="minute" /></span>
      </div>
    </gallery-state>

    <gallery-state label="Secret input: hidden, revealed, empty, invalid, disabled">
      <div class="stack fields">
        <app-sensitive-input inputId="secret-a" label="Hidden" [(value)]="secret" />
        <app-sensitive-input
          inputId="secret-b"
          label="Revealed"
          [(value)]="secret"
          [revealed]="true"
        />
        <app-sensitive-input
          inputId="secret-c"
          label="Empty"
          placeholder="Paste a secret"
          value=""
        />
        <app-sensitive-input inputId="secret-d" label="Invalid" [value]="secret()" invalid />
        <app-sensitive-input inputId="secret-e" label="Disabled" [value]="secret()" disabled />
      </div>
    </gallery-state>

    <gallery-state label="Search: field, menu heading, with text, own input, toggled">
      <div class="stack fields">
        <app-search-field label="Filter sessions" [(query)]="query" />
        <app-search-field label="Small" size="sm" [(query)]="query" />
        <app-search-field label="Disabled" disabled />
        <div class="surface">
          <app-header-search data-header-search label="Search models" [(query)]="query" />
          <app-header-search label="Search" query="With text" />
          <app-header-search label="Search" disabled />
          <app-header-search label="Own input" [(query)]="query">
            <i searchLeading [appMaskIcon]="'folder'" [size]="16"></i>
            <input appHeaderSearchField role="combobox" aria-expanded="false" />
          </app-header-search>
          <div class="heading">
            @if (searching()) {
              <input
                appHeaderSearchField
                label="Search in the menu"
                autoFocus
                [(query)]="query"
                (closed)="searching.set(false)"
              />
            } @else {
              <strong>Heading</strong>
            }
            <app-header-search-toggle
              data-toggle-search
              label="Search"
              [open]="searching()"
              (toggled)="searching.set(!searching())"
            />
          </div>
        </div>
      </div>
    </gallery-state>

    <gallery-state label="Tabs">
      <app-tabs label="Views" [tabs]="tabs" [(active)]="tab" data-tabs />
      <div appTabPanel label="Log" class="panel" [active]="tab() === 'log'">The log.</div>
      <div appTabPanel label="Files" class="panel" [active]="tab() === 'files'">The files.</div>
      <div appTabPanel label="Settings" class="panel" [active]="tab() === 'settings'">
        The settings.
      </div>
      <app-tabs label="Views" type="contained" size="sm" [tabs]="tabs" [(active)]="tab" />
    </gallery-state>

    <gallery-state label="Channel icons: tile, picker, broken picture, avatar with its fallback">
      <div class="row">
        <app-channel-icon channelId="telegram" label="Telegram" />
        <app-channel-icon channelId="google-chat" label="Google Chat" />
        <app-channel-icon channelId="slack" label="Slack" variant="picker" />
        <app-channel-icon channelId="signal" label="Signal" [pictureUrl]="picture" />
        <app-channel-icon
          channelId="signal"
          label="Signal"
          variant="picker"
          [pictureUrl]="picture"
        />
        <app-channel-icon channelId="broken" label="Broken" pictureUrl="data:image/png;base64,AA" />
        <app-channel-avatar [routeUrl]="picture" authReady><b>#</b></app-channel-avatar>
        <app-channel-avatar [routeUrl]="null"><b>#</b></app-channel-avatar>
      </div>
    </gallery-state>

    <gallery-state label="Numbers over time">
      <div class="tiles">
        <app-sparkline
          data-sparkline
          label="Ping"
          sub="to the gateway"
          [samples]="samples"
          [format]="ms"
          [floorMax]="20"
        />
        <app-sparkline
          label="Processor"
          [samples]="stacked"
          [format]="percent"
          [stackColors]="['var(--accent-2)', 'var(--info)']"
        />
        <app-sparkline label="Memory" [samples]="samples" [format]="ms" autorange degraded />
        <app-sparkline label="One sample" [samples]="[{ value: 4, at: 0 }]" />
        <app-sparkline label="None" [samples]="[]" />
        <app-sparkline layout="mini" label="Small" [samples]="samples" [format]="ms" />
      </div>
      <div class="surface">
        <app-sparkline
          layout="row"
          label="Latest answer"
          sub="The last minute"
          [samples]="stacked"
          [format]="ms"
        />
      </div>
    </gallery-state>

    <gallery-state label="Error details">
      <app-error-details data-details [error]="failure" />
      <p>{{ configError }}</p>
    </gallery-state>

    <gallery-state label="Lazy view error">
      <div class="pair">
        <app-lazy-view-error
          data-lazy-error
          subtitle="The terminal"
          [error]="failure"
          [busy]="retrying()"
          (retry)="retrying.set(true)"
        />
        <app-lazy-view-error stale closable [error]="failure" />
      </div>
    </gallery-state>

    <gallery-state label="Lazy element, compact, and the agent that starts">
      <div class="pair">
        <app-lazy-element-state
          [state]="{ status: 'loading', element: { label: 'Board' } }"
          compact
        />
        <app-agent-startup-state />
      </div>
    </gallery-state>

    <gallery-state label="Loading: a page">
      <app-loading-state />
    </gallery-state>
    <gallery-state label="Loading: only the messages">
      <app-loading-state messagesOnly />
    </gallery-state>
    <gallery-state label="Loading: with a message box that is ready">
      <app-loading-skeleton composer [header]="false" />
    </gallery-state>
    <gallery-state label="Connecting">
      <div class="window"><app-connecting-splash status="Connecting to the gateway" /></div>
    </gallery-state>
  `,
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
      align-items: center;
    }

    .icons svg {
      width: 20px;
      height: 20px;
    }

    .stack,
    .columns,
    .pair,
    .tiles {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
    }

    .columns {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
    }

    .pair {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
    }

    .tiles {
      grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
      margin-block-end: var(--space-3);
    }

    .narrow {
      max-width: 300px;
    }

    .fields {
      max-width: 420px;
    }

    .surface {
      padding: var(--space-2);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--popover);
    }

    .heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-inline-start: var(--space-2);
    }

    .panel {
      padding: var(--space-3);
    }

    .scroller {
      height: 48px;
      overflow: auto;

      &[data-scrollable]:not([data-at-end]) {
        mask-image: linear-gradient(black calc(100% - 16px), transparent);
      }
    }

    .window {
      height: 420px;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
    }

    p {
      margin-block: var(--space-3);
      color: var(--muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class UiSection {
  protected readonly add = add;
  protected readonly edit = edit;
  protected readonly pin = pin;
  protected readonly iconFor = iconFor;
  protected readonly brandIcon = brandIcon;
  protected readonly keyboardIcon = keyboardIcon;

  protected readonly pinned = signal(true);
  protected readonly busy = signal(false);
  protected readonly on = signal(true);
  protected readonly accepted = signal(false);
  protected readonly access = signal("ask");
  protected readonly dismissed = signal(false);
  protected readonly query = signal("");
  protected readonly searching = signal(false);
  protected readonly secret = signal("not-a-real-secret");
  protected readonly tab = signal("log");
  protected readonly retrying = signal(false);
  protected readonly refuse = () => false;

  protected readonly options: RadioOption[] = [
    { value: "ask", label: "Ask every time", description: "Before each command" },
    { value: "always", label: "Always allow", description: "Without a question" },
    { value: "never", label: "Never", disabled: true },
  ];
  protected readonly shortOptions: RadioOption[] = [
    { value: "ask", label: "Ask" },
    { value: "always", label: "Always" },
  ];
  protected readonly tabs = [
    { value: "log", label: "Log" },
    { value: "files", label: "Files", icon: iconFor("folder") },
    { value: "settings", label: "Settings" },
    { value: "gone", label: "Not available", disabled: true },
  ];

  protected readonly combo = KEYBOARD_SHORTCUT_COMBOS.keyboardShortcuts;
  protected readonly longText =
    "A longer text that needs more than one line on a small screen, so that the wrapping and the place of the buttons can be seen.";
  protected readonly path = splitTail("/home/user/projects/a-long-folder-name/src/app/main.ts");
  protected readonly model = splitEnd("provider/a-model-with-a-rather-long-name-2026-12-01");
  protected readonly arabic = splitTail("/مجلد طويل جدا للاختبار/مشروع/ملف.ts");

  protected readonly past = NOW - 5 * 60_000;
  protected readonly start = NOW - 95_000;

  protected readonly picture =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'%3E%3Cpath fill='teal' d='M0 0h8v8H0z'/%3E%3C/svg%3E";
  protected readonly ms = (value: number) => `${Math.round(value)} ms`;
  protected readonly percent = (value: number) => `${Math.round(value)} %`;
  protected readonly samples: SparklineSample[] = Array.from({ length: 24 }, (_, index) => ({
    value: 40 + 25 * Math.sin(index / 3) + (index % 5) * 3,
    at: index * 5_000,
  }));
  protected readonly stacked: SparklineSample[] = this.samples.map((sample) => ({
    ...sample,
    secondary: `of 100`,
    stack: [sample.value * 0.6, sample.value * 0.4],
  }));

  protected readonly failure = new Error(
    "Failed to fetch dynamically imported module: /assets/terminal-panel-4f2a.js",
  );
  protected readonly configError = configErrorText("The key gateway.port must be a number.");
}
