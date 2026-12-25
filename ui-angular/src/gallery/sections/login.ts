import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { ConnectErrorDetailCodes as Codes } from "@openclaw/gateway-protocol/connect-error-details";
import type { LoginConnection, LoginConnectionState } from "../../app/shell/root/login-connection";
import { BrowserPairCard } from "../../app/shell/login/browser-pair-card";
import { LoginGate } from "../../app/shell/login/login-gate";
import { RELOAD_WHEN_REACHABLE } from "../../app/shell/login/login-refresh";
import { fakeLoginConnection } from "../../app/shell/login/testing/fake-connection";
import { KeyboardShortcutsDialog } from "../../app/shell/shortcuts/keyboard-shortcuts-dialog";
import { GalleryState } from "../gallery-state";

/** Presses the buttons with these texts one after the other, as soon as each can be pressed. */
@Directive({ selector: "[press]" })
class Press {
  readonly press = input.required<readonly string[]>();

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let timer: ReturnType<typeof setInterval> | undefined;
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    afterNextRender(() => {
      const waiting = [...this.press()];
      timer = setInterval(() => {
        const button = [
          ...element.querySelectorAll<HTMLElement & { disabled: boolean }>("cds-button"),
        ].find((candidate) => candidate.textContent?.trim() === waiting[0] && !candidate.disabled);
        if (button) {
          waiting.shift();
          button.click();
        }
        if (waiting.length === 0) {
          clearInterval(timer);
        }
      }, 20);
    });
  }
}

const state = (label: string, change: Partial<LoginConnectionState>) => ({
  label,
  connection: fakeLoginConnection({ gatewayUrl: "wss://gateway.example", ...change }).connection,
});
const failure = (
  label: string,
  lastErrorCode: string | null,
  change: Partial<LoginConnectionState> = {},
) => state(label, { lastError: "unauthorized: synthetic failure", lastErrorCode, ...change });
const setupCode = btoa(
  JSON.stringify({ url: "wss://gateway.example", bootstrapToken: "synthetic" }),
).replace(/[=]+$/gu, "");
const pairing = (reason: string, requestedScopes: string[], change = {}) => ({
  lastError: `${reason} pending approval (requestId: req-123)`,
  lastErrorPairing: {
    code: Codes.PAIRING_REQUIRED,
    reason: "scope-upgrade" as const,
    requestedRole: "operator",
    requestedScopes,
    approvedRoles: ["operator"],
    approvedScopes: ["operator.read"],
  },
  ...change,
});

/** The gateway of the pairing states: the first part of the path says how it answers. */
const answers: Record<string, Partial<Record<"start" | "collect" | "cancel", [number, object]>>> = {
  "/waiting": {},
  "/reconnecting": { collect: [503, {}] },
  "/withdrawn": { cancel: [200, { status: "cancelled" }] },
  "/cancel-failed": { cancel: [503, {}] },
  "/approved": { cancel: [200, { status: "approved" }] },
  "/declined": { collect: [200, { status: "rejected" }] },
  "/starting": {},
};
const started = {
  requestId: "request-1",
  code: "ABCDEFGH",
  command: "openclaw pair ABCD-EFGH",
  expiresAtMs: Date.now() + 600_000,
};

async function answer(url: string, init?: RequestInit): Promise<Response> {
  const [, gateway, action] =
    /(\/[a-z-]+)\/__openclaw__\/browser-pair\/(start|collect|cancel)$/u.exec(url) ?? [];
  const known = gateway === undefined ? undefined : answers[gateway];
  if (!known) {
    return realFetch(url, init);
  }
  const reply = known[action as "start" | "collect" | "cancel"];
  if (reply) {
    return new Response(JSON.stringify(reply[1]), { status: reply[0] });
  }
  if (action === "start" && gateway !== "/starting") {
    return new Response(JSON.stringify(started));
  }
  return new Promise<Response>(() => undefined);
}
const realFetch = globalThis.fetch.bind(globalThis);

@Component({
  selector: "gallery-login",
  imports: [BrowserPairCard, GalleryState, KeyboardShortcutsDialog, LoginGate, Press],
  template: `
    <p class="open">
      <button id="page" (click)="page.set('page')">Whole page</button>
      <button id="long-page" (click)="page.set('long')">Long page</button>
      <button id="shortcuts" (click)="shortcuts.set(true)">Shortcuts</button>
    </p>
    @if (page(); as kind) {
      <div class="page">
        <openclaw-login-gate
          [connection]="kind === 'page' ? local : long"
          [offersSettings]="kind === 'long'"
        />
      </div>
    } @else {
      <div class="states">
        @for (state of states; track state.label) {
          <gallery-state [label]="state.label">
            <openclaw-login-gate
              [connection]="state.connection"
              [offersSettings]="state.label === 'Token mismatch'"
              [press]="state.press ?? []"
            />
          </gallery-state>
        }
        @for (pair of pairs; track pair.basePath) {
          <gallery-state [label]="'Pairing: ' + pair.basePath.slice(1)">
            <div class="card">
              <app-browser-pair-card
                [connection]="pair.connection"
                [basePath]="pair.basePath"
                [leave]="nothing"
                [press]="pair.press"
              />
            </div>
          </gallery-state>
        }
      </div>
    }
    <openclaw-keyboard-shortcuts-dialog [(isOpen)]="shortcuts" />
  `,
  styles: `
    gallery-login .states {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(460px, 100%), 1fr));
      gap: 0 24px;
    }

    gallery-login .states .login-gate {
      height: auto;
      padding-inline: 0;
    }

    gallery-login .card {
      width: min(560px, 100%);
      padding: 24px 32px 28px;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--card);
    }

    gallery-login .page {
      position: fixed;
      inset: 0;
      z-index: 1;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  providers: [
    {
      provide: RELOAD_WHEN_REACHABLE,
      // The first attempt of the page goes on for ever, and the others fail.
      useFactory: () => {
        let first = true;
        return () => {
          const pending = first;
          first = false;
          return pending ? new Promise<boolean>(() => undefined) : Promise.resolve(false);
        };
      },
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class LoginSection {
  protected readonly page = signal<"page" | "long" | null>(null);
  protected readonly shortcuts = signal(false);
  protected readonly nothing = () => undefined;
  protected readonly local: LoginConnection = fakeLoginConnection({
    gatewayUrl: `ws://${window.location.host}`,
  }).connection;
  protected readonly long = failure("Long", Codes.PAIRING_REQUIRED, {
    ...pairing("scope upgrade", ["operator.read", "operator.admin", "operator.approvals"]),
    gatewayUrl: "wss://a-very-long-gateway-name-without-any-place-to-break.internal.example:18789",
    reconnectPending: true,
  }).connection;

  protected readonly states: (ReturnType<typeof state> & { press?: string[] })[] = [
    state("Form", { gatewayUrl: `ws://${window.location.host}` }),
    state("Form with a setup code", { secret: setupCode }),
    failure("Busy with a countdown", "GATEWAY_BUSY", {
      reconnectPending: true,
      reconnectAt: Date.now() + 90_000,
    }),
    failure("Pairing required, waiting", Codes.PAIRING_REQUIRED, {
      ...pairing("scope upgrade", ["operator.read", "operator.admin"]),
      reconnectPending: true,
    }),
    failure("Pairing required, without a request", Codes.PAIRING_REQUIRED, {
      lastError: "pairing required",
      gatewayUrl: `ws://${window.location.host}`,
    }),
    failure("Pairing expired", Codes.PAIRING_EXPIRED),
    failure("Pairing rejected", Codes.PAIRING_REJECTED),
    failure("Pairing link used", Codes.AUTH_BOOTSTRAP_TOKEN_INVALID),
    failure("Device token stale", Codes.AUTH_DEVICE_TOKEN_STALE, {
      gatewayUrl: `ws://${window.location.host}`,
    }),
    failure("Token missing", Codes.AUTH_TOKEN_MISSING),
    failure("Token mismatch", Codes.AUTH_TOKEN_MISMATCH, {
      secret: "synthetic-secret",
      secretShown: true,
    }),
    failure("Password mismatch", Codes.AUTH_PASSWORD_MISMATCH, { secret: "synthetic-secret" }),
    failure("Rate limited", Codes.AUTH_RATE_LIMITED, { secret: "synthetic-secret" }),
    failure("Verified identity", Codes.AUTH_VERIFIED_USER_REQUIRED),
    failure("Access denied", Codes.OPERATOR_ACCESS_DENIED),
    failure("Profile unavailable", Codes.AUTHENTICATED_PROFILE_UNAVAILABLE),
    failure("Trusted proxy", Codes.AUTH_IDENTITY_HEADER_REQUIRED),
    failure("Insecure context", Codes.CONTROL_UI_DEVICE_IDENTITY_REQUIRED),
    failure("Blocked by the browser", "BROWSER_WEBSOCKET_SECURITY_ERROR", {
      gatewayUrl: "ws://gateway.example",
    }),
    failure("Origin not allowed", Codes.CONTROL_UI_ORIGIN_NOT_ALLOWED),
    failure("New build", Codes.CONTROL_UI_BUILD_MISMATCH),
    {
      ...failure("New build, refreshing", Codes.CONTROL_UI_BUILD_MISMATCH),
      press: ["Refresh page"],
    },
    {
      ...failure("Protocol mismatch, refresh failed", Codes.PROTOCOL_MISMATCH),
      press: ["Refresh page"],
    },
    failure("Network", null, {
      lastError: `WebSocket connection failed: ${"synthetic-detail-without-spaces-".repeat(6)}`,
    }),
  ];

  protected readonly pairs = Object.keys(answers).map((basePath) => ({
    basePath,
    connection: fakeLoginConnection({ gatewayUrl: `ws://${window.location.host}${basePath}` })
      .connection,
    press:
      basePath === "/withdrawn" || basePath === "/cancel-failed" || basePath === "/approved"
        ? ["Get a code", "Cancel"]
        : ["Get a code"],
  }));

  constructor() {
    globalThis.fetch = (url, init) => answer(String(url), init);
    inject(DestroyRef).onDestroy(() => (globalThis.fetch = realFetch));
  }
}
