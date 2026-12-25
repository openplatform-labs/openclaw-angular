import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { formatApprovalDisplayPath } from "@openclaw-src/infra/approval-display-paths.ts";
import { normalizeCommandSpans } from "@openclaw-src/shared/exec-approval-command-spans.ts";
import { approvalHostLabel, summarizeApprovalScopeLabel } from "@ui/app/approval-presentation.ts";
import type {
  ApprovalTurnActor,
  ExecApprovalRequest,
  ExecApprovalRequestPayload,
} from "@ui/app/exec-approval.ts";
import { registerApprovalsEnglish } from "@ui/i18n/locales/en-approvals.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { shortenOpaqueIdRuns } from "@ui/lib/session-display.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../../shared/floating/popover";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import { ScrollStateDirective } from "../../shared/ui/scroll-state";
import { PluginApprovalArguments } from "./plugin-approval-arguments";

registerEnglishCatalog(registerApprovalsEnglish);

type MetaRow = { readonly label: string; readonly value: string; readonly title?: string };

/** Where the command runs, by a name that a person knows. */
function hostName(request: ExecApprovalRequestPayload, nodeDisplayName?: string) {
  if (request.host !== "node") {
    return approvalHostLabel(request.host);
  }
  return (
    nodeDisplayName ||
    (request.nodeId ? shortenOpaqueIdRuns(request.nodeId) : approvalHostLabel(request.host))
  );
}

const hostTitle = (request: ExecApprovalRequestPayload) =>
  (request.host === "node" && request.nodeId) || undefined;

/** Everything that decides how the command runs, besides the command itself. */
function requestRows(options: {
  request: ExecApprovalRequestPayload;
  nodeDisplayName?: string;
  lastError?: string;
  directory?: boolean;
  session?: boolean;
}): MetaRow[] {
  const { request, nodeDisplayName, lastError } = options;
  const { host, nodeId, cwd, resolvedPath, envKeys, security, ask, scope, sessionKey } = request;
  const rows: [string, string | null | undefined, string?][] = [
    ["host", host && hostName(request, nodeDisplayName), hostTitle(request)],
    ["node", host === "node" ? nodeId : null],
    ["directory", options.directory && cwd ? formatApprovalDisplayPath(cwd) : null],
    ["resolved", resolvedPath && formatApprovalDisplayPath(resolvedPath)],
    ["envOverrides", envKeys?.join(", ")],
    ["security", security],
    ["ask", ask],
    ["scope", scope?.kind === "standing-grant" ? summarizeApprovalScopeLabel(scope) : null],
    ["lastError", lastError],
    ["session", options.session ? sessionKey : null],
  ];
  return rows.flatMap(([label, value, title]) =>
    value ? [{ label: t(`execApproval.labels.${label}`), value, title }] : [],
  );
}

/** Says for whose turn the agent asks. */
@Component({
  selector: "app-approval-turn-label",
  template: `
    @if (actor(); as actor) {
      <div [class]="sidebar() ? 'sidebar-approval-row__message' : 'exec-approval-sub'" role="note">
        {{ "execApproval.requestedDuringTurn" | t: { name: actor.label } }}
      </div>
    }
  `,
  imports: [TranslatePipe],
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApprovalTurnLabel {
  readonly actor = input<ApprovalTurnActor>();
  readonly sidebar = input(false, { transform: booleanAttribute });
}

/** The exact command, with the programs that it starts marked. */
@Component({
  selector: "div[appExecApprovalCommand]",
  template: `
    @for (part of parts(); track $index) {
      @if (part.marked) {
        <mark class="exec-approval-command-span" [textContent]="part.text"></mark>
      } @else {
        <span [textContent]="part.text"></span>
      }
    }
  `,
  host: { class: "exec-approval-command mono", dir: "ltr" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExecApprovalCommand {
  readonly request = input.required<ExecApprovalRequestPayload>({
    alias: "appExecApprovalCommand",
  });

  protected readonly parts = computed(() => {
    const { command, commandSpans } = this.request();
    const parts: { text: string; marked: boolean }[] = [];
    const add = (start: number, end: number, marked: boolean) => {
      if (end > start) {
        parts.push({ text: command.slice(start, end), marked });
      }
    };
    let cursor = 0;
    for (const span of normalizeCommandSpans([...(commandSpans ?? [])], command.length) ?? []) {
      add(cursor, span.startIndex, false);
      add(span.startIndex, span.endIndex, true);
      cursor = span.endIndex;
    }
    add(cursor, command.length, false);
    return parts;
  });
}

@Component({
  selector: "app-approval-meta",
  template: `
    @for (row of rows(); track row.label) {
      <div class="exec-approval-meta-row">
        <span>{{ row.label }}</span>
        <span [attr.title]="row.title">{{ row.value }}</span>
      </div>
    }
  `,
  host: { class: "exec-approval-meta" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApprovalMeta {
  readonly rows = input.required<readonly MetaRow[]>();
}

/** The command as in a terminal. The rest of the request is behind the button beside it. */
@Component({
  selector: "app-exec-approval-body",
  imports: [
    ApprovalMeta,
    ExecApprovalCommand,
    IconButton,
    Popover,
    PopoverBody,
    PopoverTrigger,
    TranslatePipe,
  ],
  template: `
    <div class="exec-approval-shell mono">
      @if (destination() || request().cwd) {
        <div class="exec-approval-prompt">
          @if (destination(); as destination) {
            <span>
              <span class="sr-only">{{ "execApproval.labels.host" | t }}: </span>
              <span class="exec-approval-host" [attr.title]="destination.title">{{
                destination.name
              }}</span>
            </span>
          }
          @if (directory(); as directory) {
            <span class="exec-approval-cwd">
              <span class="sr-only">{{ "execApproval.labels.directory" | t }}: </span>
              {{ directory }}
            </span>
          }
        </div>
      }
      <div class="exec-approval-command-line">
        <span class="exec-approval-sigil" aria-hidden="true">$</span>
        <div [appExecApprovalCommand]="request()"></div>
      </div>
    </div>
    @if (rows().length > 0) {
      <button
        appIconButton
        class="exec-approval-info"
        [class.exec-approval-info--error]="lastError()"
        [label]="'execApproval.requestDetails' | t"
        [icon]="infoIcon"
        [size]="28"
        [appPopoverTrigger]="details"
        [appPopoverTriggerAnchor]="positionAnchor()"
      ></button>
      <app-popover
        #details
        panelClass="exec-approval-details"
        placement="top-end"
        [label]="'execApproval.requestDetails' | t"
      >
        <ng-template appPopoverBody>
          <app-approval-meta [rows]="rows()" />
        </ng-template>
      </app-popover>
    }
  `,
  host: { class: "exec-approval-terminal" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExecApprovalBody {
  readonly request = input.required<ExecApprovalRequestPayload>();
  readonly variant = input.required<"inline" | "modal">();
  readonly positionAnchor = input<HTMLElement>();
  readonly nodeDisplayName = input<string>();
  readonly lastError = input<string>();

  protected readonly infoIcon = iconFor("info");
  /** The gateway's own computer goes without saying. */
  protected readonly destination = computed(() => {
    const request = this.request();
    const name = hostName(request, this.nodeDisplayName());
    return request.host === "node" && name && (this.nodeDisplayName() || request.nodeId)
      ? { name, title: hostTitle(request) }
      : null;
  });
  protected readonly directory = computed(() => {
    const { cwd } = this.request();
    return cwd ? formatApprovalDisplayPath(cwd) : null;
  });
  protected readonly rows = computed(() =>
    requestRows({
      request: this.request(),
      nodeDisplayName: this.nodeDisplayName(),
      lastError: this.lastError(),
      session: this.variant() === "modal",
    }),
  );
}

/** One line of the command, which opens to the whole command and the rest of the request. */
@Component({
  selector: "app-mobile-exec-approval-body",
  imports: [ApprovalMeta, ExecApprovalCommand, IconDirective, ScrollStateDirective],
  template: `
    <details #disclosure class="exec-approval-mobile-disclosure">
      <summary
        class="exec-approval-mobile-summary"
        [class.exec-approval-mobile-summary--error]="lastError()"
        (click)="toggle($event)"
      >
        <svg class="exec-approval-mobile-terminal" [appIcon]="terminalIcon"></svg>
        <div [appExecApprovalCommand]="request()" appScrollState="horizontal"></div>
        <svg class="exec-approval-mobile-chevron" [appIcon]="chevronIcon"></svg>
      </summary>
      <div class="exec-approval-mobile-metadata" [attr.inert]="closing() ? '' : null">
        @if (rows().length > 0) {
          <app-approval-meta [rows]="rows()" />
        }
      </div>
    </details>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileExecApprovalBody {
  readonly request = input.required<ExecApprovalRequestPayload>();
  readonly nodeDisplayName = input<string>();
  readonly lastError = input<string>();

  private readonly window = inject(DOCUMENT).defaultView;
  private readonly disclosure = viewChild.required<ElementRef<HTMLDetailsElement>>("disclosure");
  private animation: Animation | undefined;
  /** The state that the running animation ends in. */
  private target: boolean | undefined;
  protected readonly closing = signal(false);
  protected readonly terminalIcon = iconFor("terminal");
  protected readonly chevronIcon = iconFor("chevronDown");
  protected readonly rows = computed(() =>
    requestRows({
      request: this.request(),
      nodeDisplayName: this.nodeDisplayName(),
      lastError: this.lastError(),
      directory: true,
    }),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.animation?.cancel());
  }

  protected toggle(event: MouseEvent): void {
    event.preventDefault();
    const disclosure = this.disclosure().nativeElement;
    const open = !(this.target ?? disclosure.open);
    const height = () => `${disclosure.getBoundingClientRect().height}px`;
    const start = height();
    this.animation?.cancel();
    this.animation = undefined;
    this.target = undefined;
    disclosure.open = open;
    this.closing.set(!open);
    // `detail` is 0 for the keyboard, which waits for no animation.
    const reduced = this.window?.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (event.detail === 0 || reduced) {
      return;
    }
    const end = height();
    // A closing one shows its content until the animation has ended.
    disclosure.open = true;
    this.target = open;
    this.animation = disclosure.animate([{ height: start }, { height: end }], {
      duration: 300,
      easing: "cubic-bezier(0.4, 0, 0.2, 1)",
    });
    this.animation.onfinish = () => {
      disclosure.open = open;
      this.target = undefined;
      this.animation = undefined;
    };
  }
}

/** What a plugin, or the system agent, wants to do. */
@Component({
  selector: "app-plugin-approval-body",
  imports: [ApprovalMeta, PluginApprovalArguments, TranslatePipe],
  template: `
    @if (approval().pluginDescription; as description) {
      <pre class="exec-approval-command mono" [textContent]="description"></pre>
    }
    <app-plugin-approval-arguments [approval]="approval()" />
    @if (session(); as rows) {
      <details class="exec-approval-details">
        <summary>{{ "execApproval.details" | t }}</summary>
        <app-approval-meta [rows]="rows" />
      </details>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginApprovalBody {
  readonly approval = input.required<ExecApprovalRequest>();
  readonly variant = input.required<"inline" | "modal">();

  protected readonly session = computed(() => {
    const { sessionKey } = this.approval().request;
    return this.variant() === "modal" && sessionKey
      ? [{ label: t("execApproval.labels.session"), value: sessionKey }]
      : null;
  });
}
