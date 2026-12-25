import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { DesktopObserveResult, EnvironmentSummary } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { DesktopPanelInputs } from "@ui/components/desktop/desktop-panel-inputs.ts";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { DesktopPanelHost } from "../../app/docks/desktop/desktop-panel-host";
import { createBareContext } from "../../app/docks/terminal/testing/bare-context";
import { GalleryState } from "../gallery-state";

type Connect = ReturnType<DesktopPanelInputs["desktopClientFactory"]>["connect"];

type Scene = {
  readonly machine?: Partial<EnvironmentSummary>;
  readonly setup?: "ready" | "needs-server";
  readonly observed?: Partial<DesktopObserveResult>;
  readonly auth?: "vnc-password" | "ard-account";
  /** The connection does not get this far. */
  readonly stops?: "observe" | "connect" | "lost" | "taken";
  readonly clipboard?: string;
  readonly inputs?: Partial<DesktopPanelInputs>;
};

const nothing = () => undefined;
const never = () => new Promise<never>(nothing);

const MACHINE: EnvironmentSummary = {
  id: "worker-desktop-1",
  type: "worker",
  label: "Release worker",
  status: "available",
  desktop: true,
  platform: "linux",
};

const chat = (platform: "desktop" | "mobile", expanded = false): Partial<DesktopPanelInputs> => ({
  sessionKey: "agent:main:main",
  presentation: {
    platform,
    expanded,
    onToggleExpanded: nothing,
    openWindowHref: "#desktop",
  },
});

/** The screen of a machine: a window on a blue ground. */
function drawScreen(target: HTMLElement): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement("canvas"), { width: 1280, height: 800 });
  canvas.style.cssText = "display:block;max-width:100%;max-height:100%;margin:auto";
  const context = canvas.getContext("2d");
  const fill = (color: string, ...box: [number, number, number, number]) => {
    if (context) {
      context.fillStyle = color;
      context.fillRect(...box);
    }
  };
  fill("#2b5876", 0, 0, 1280, 800);
  fill("#eeeeee", 160, 120, 760, 460);
  fill("#444444", 160, 120, 760, 36);
  target.append(canvas);
  return canvas;
}

function createInputs(scene: Scene): Partial<DesktopPanelInputs> {
  const machine = { ...MACHINE, ...scene.machine };
  let takeovers = 0;
  const request = async (method: string, params?: { control?: boolean }): Promise<unknown> => {
    switch (method) {
      case "environments.status":
        return machine;
      case "environments.list":
        return {
          environments: [
            scene.setup ? { ...machine, desktopSetup: { state: scene.setup } } : machine,
          ],
        };
      case "desktop.observe":
        if (scene.stops === "observe") {
          return never();
        }
        if (scene.auth) {
          throw Object.assign(new Error("Credentials required"), {
            details: { code: "DESKTOP_CREDENTIALS_REQUIRED", auth: scene.auth },
          });
        }
        return {
          transport: "rfb",
          wsPath: "/desktop",
          expiresAtMs: 0,
          control: params?.control === true,
          ...scene.observed,
        };
      default:
        return {};
    }
  };
  const connect: Connect = async (options) => {
    if (scene.stops === "connect") {
      return never();
    }
    const canvas = drawScreen(options.target);
    options.onConnect?.();
    const end = (code: number, reason: string, clean: boolean) =>
      setTimeout(() => options.onDisconnect?.({ code, reason, clean }), 100);
    if (scene.stops === "lost") {
      end(1006, "The machine went to sleep.", false);
    } else if (scene.stops === "taken" && (takeovers += 1) === 1) {
      end(4000, "control-taken:Ada", true);
    }
    return {
      clipboardText: scene.clipboard,
      disconnect: () => canvas.remove(),
      disableInput: nothing,
      setPresented: () => true,
      sendBackspace: nothing,
      sendKeyboardEvent: nothing,
      sendText: nothing,
      setSizingMode: nothing,
    };
  };
  return {
    // SAFETY: the panel uses no other member of a client.
    client: {
      gatewayUrl: location.origin.replace("http", "ws"),
      request,
      addEventListener: () => nothing,
    } as unknown as GatewayBrowserClient,
    requestedSource: machine.id,
    desktopClientFactory: () => ({ connect }),
    ...scene.inputs,
  };
}

/** The panel in one state, with a machine that answers at once. */
@Component({
  selector: "gallery-desktop",
  imports: [DesktopPanelHost],
  template: `
    @let given = inputs();
    <openclaw-desktop-panel
      embedded
      available
      presented
      [client]="given.client ?? null"
      [requestedSource]="given.requestedSource ?? null"
      [sessionKey]="given.sessionKey ?? null"
      [presentation]="given.presentation ?? null"
      [documentControl]="given.documentControl ?? false"
      [runtimeConfig]="given.runtimeConfig ?? null"
      [desktopClientFactory]="given.desktopClientFactory!"
    />
  `,
  styles: `
    :host {
      position: relative;
      display: flex;
      height: 340px;
      min-width: 0;
      overflow: hidden;
      border: 1px solid var(--border);
    }

    openclaw-desktop-panel {
      display: flex;
      flex: 1 1 0;
      min-width: 0;
      min-height: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryDesktop {
  readonly scene = input.required<Scene>();
  protected readonly inputs = computed(() => createInputs(this.scene()));
}

const runtimeConfig = {
  canPatch: true,
  state: { lastError: null },
  ensureLoaded: async () => {},
  patch: never,
} satisfies DesktopPanelInputs["runtimeConfig"];

const gateway = { id: "gateway", type: "local", platform: "darwin", desktop: false } as const;
const control = { documentControl: true };

const SCENES: readonly (readonly [label: string, scene: Scene, phone?: boolean])[] = [
  ["Chat, view only", { inputs: chat("desktop") }],
  ["Chat, in control", { inputs: { ...chat("desktop", true), ...control } }],
  [
    "Chat, somebody else took control",
    { stops: "taken", inputs: { ...chat("desktop"), ...control } },
  ],
  ["Chat, connecting", { stops: "observe", inputs: chat("desktop") }],
  ["Chat, connection lost", { stops: "lost", inputs: chat("desktop") }],
  ["Chat, the machine wants an account", { auth: "ard-account", inputs: chat("desktop") }],
  ["Chat on a phone, view only", { inputs: chat("mobile") }, true],
  ["Chat on a phone, in control", { inputs: { ...chat("mobile"), ...control } }, true],
  [
    "Every action of the toolbar",
    {
      machine: {
        worker: {
          providerId: "crabbox",
          state: "attached",
          ageMs: 1_000,
          attachedSessionIds: ["main"],
          tunnelStatus: "connected",
          desktopApps: ["browser", "terminal"],
        },
      },
      observed: { canResize: true, audioUnavailableReason: "setup-unavailable" },
      clipboard: "Copied on the machine",
      inputs: control,
    },
  ],
  ["This computer, off", { machine: gateway, setup: "ready", inputs: { runtimeConfig } }],
  [
    "This computer, without a server for its screen",
    { machine: gateway, setup: "needs-server", inputs: { runtimeConfig } },
  ],
  ["A password is needed", { auth: "vnc-password" }],
];

@Component({
  selector: "gallery-section-desktop",
  imports: [GalleryDesktop, GalleryState],
  template: `
    @for (scene of scenes; track scene[0]) {
      <gallery-state [label]="scene[0]">
        <gallery-desktop [scene]="scene[1]" [class.phone]="scene[2]" />
      </gallery-state>
    }
  `,
  styles: ".phone { max-width: 390px; }",
  providers: [
    {
      provide: APPLICATION_CONTEXT,
      useFactory: () =>
        createBareContext({
          sessions: { subscribe: () => nothing, canonicalListReady: false, state: {} },
        }),
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class DesktopSection {
  protected readonly scenes = SCENES;
}
