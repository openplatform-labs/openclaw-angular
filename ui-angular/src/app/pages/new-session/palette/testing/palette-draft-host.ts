import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { createChangeListeners } from "@openclaw-src/shared/listeners.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createDraftFixture } from "@ui/pages/new-session/draft-submission-flow.test-support.ts";
import { PaletteSessionDraft } from "@ui/pages/new-session/palette-session-draft.ts";
import { expect, vi } from "vitest";
import { AttachmentPreview } from "../../../../chat/composer-menus/attachments/attachment-preview-view";
import { AgentSelect } from "../../../../shared/identity/agent-select";
import { overlaySettled } from "../../../../shared/floating/testing/popover-dom";
import { NewSessionAgentSelect } from "../../pickers/agent-select";
import { ConnectMachineDialog } from "../../pickers/connect-machine-dialog";
import { PaletteSessionSettings } from "../palette-session-settings";

@Component({
  selector: "app-palette-draft-page",
  imports: [AttachmentPreview, ConnectMachineDialog, PaletteSessionSettings],
  template: `
    <textarea aria-label="Palette prompt" [value]="message()"></textarea>
    @if (settings(); as session) {
      <app-palette-session-settings [session]="session" />
    }
    <app-connect-machine-dialog [params]="auxiliary()" />
    @if (attachments(); as controls) {
      <app-attachment-preview [controls]="controls" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PaletteDraftPage {
  readonly draft = input.required<PaletteSessionDraft>();
  readonly revision = signal({});

  protected readonly message = computed(() => (this.revision(), this.draft().message));
  protected readonly settings = computed(() => (this.revision(), this.draft().settingsView()));
  protected readonly attachments = computed(() => {
    this.revision();
    const controls = this.draft().attachmentProps();
    return controls && { ...controls };
  });
  protected readonly auxiliary = computed(() => (this.revision(), this.draft().auxiliaryView()));
}

/** Test support only. A draft of the palette with its buttons, without the palette around them. */
export class PaletteDraftHost {
  private readonly fixture: ComponentFixture<PaletteDraftPage>;
  readonly element: HTMLElement;
  private readonly stops: (() => void)[] = [];
  private queued = false;
  private removed = false;
  paletteOpen = true;
  readonly started = vi.fn<() => void>();
  readonly draft: PaletteSessionDraft;

  constructor(readonly context: ApplicationContext) {
    this.fixture = TestBed.createComponent(PaletteDraftPage);
    this.element = this.fixture.nativeElement as HTMLElement;
    document.body.append(this.element);
    this.draft = new PaletteSessionDraft(
      this.element,
      () => ({ context: this.context, open: this.paletteOpen }),
      {
        changed: () => this.publish(),
        updateComplete: () => this.updateComplete,
        onClose: () => {
          this.paletteOpen = false;
          this.started();
        },
      },
    );
    this.fixture.componentRef.setInput("draft", this.draft);
    this.fixture.autoDetectChanges();
    this.stops = [context.agents, context.agentIdentity, context.sessions, context.config].map(
      (source) => source.subscribe(() => this.publish()),
    );
    this.draft.connect();
    this.publish();
  }

  /** The owner of the real palette does the same after each change. */
  private publish(): void {
    if (this.removed) {
      return;
    }
    this.fixture.componentInstance.revision.set({});
    if (this.queued) {
      return;
    }
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      if (!this.removed) {
        this.draft.synchronize();
        this.draft.settled();
      }
    });
  }

  get updateComplete(): Promise<boolean> {
    return (async () => {
      for (let turn = 0; turn < 5; turn += 1) {
        await Promise.resolve();
        TestBed.tick();
      }
      return true;
    })();
  }

  async settle(): Promise<void> {
    await this.updateComplete;
    await overlaySettled();
    await this.updateComplete;
  }

  find<T extends Element = HTMLElement>(selector: string): T | null {
    return this.element.querySelector<T>(selector);
  }

  get<T extends Element = HTMLElement>(selector: string): T {
    const element = this.find<T>(selector);
    if (!element) {
      throw new Error(`Expected ${selector}`);
    }
    return element;
  }

  part(name: string): HTMLElement | null {
    return this.find(`.palette-session-settings__${name}`);
  }

  async openSettings(): Promise<HTMLElement> {
    return this.openPanel(".palette-session-settings__trigger");
  }

  async openProjects(): Promise<HTMLElement> {
    return this.openPanel(".palette-session-settings__workspace");
  }

  private async openPanel(trigger: string): Promise<HTMLElement> {
    const button = this.get<HTMLButtonElement>(trigger);
    const panel = this.get(`#${button.getAttribute("aria-controls") ?? ""}`);
    if (!panel.matches(":popover-open")) {
      button.click();
    }
    await vi.waitFor(() => expect(panel.matches(":popover-open")).toBe(true));
    await this.settle();
    return panel;
  }

  /** The agent that is shown. The panel has to have been open once. */
  get agentId(): string {
    return this.agents().value();
  }

  async chooseAgent(id: string): Promise<void> {
    const { componentInstance } = this.fixture.debugElement.query(
      By.directive(NewSessionAgentSelect),
    ) as { componentInstance: NewSessionAgentSelect };
    componentInstance.params().onSelect(id);
    await this.updateComplete;
  }

  private agents(): AgentSelect {
    return this.fixture.debugElement.query(By.directive(AgentSelect))
      .componentInstance as AgentSelect;
  }

  remove(): void {
    this.removed = true;
    for (const stop of this.stops) {
      stop();
    }
    this.draft.disconnect();
    this.fixture.destroy();
    this.element.remove();
  }
}

export async function mountPaletteDraft(options: Parameters<typeof createDraftFixture>[0] = {}) {
  const fixture = createDraftFixture(options);
  const { context } = fixture;
  const changes = createChangeListeners();
  Object.assign(context.gateway, {
    connectionRevision: 1,
    subscribe: (listener: Parameters<ApplicationContext["gateway"]["subscribe"]>[0]) =>
      changes.subscribe(() => listener(context.gateway.snapshot)),
  });
  Object.assign(context.agents.state, { connected: true, client: context.gateway.snapshot.client });
  Object.assign(context, {
    agentIdentity: {
      subscribe: () => () => {},
      ensure: vi.fn(async () => {}),
      get: () => undefined,
    },
    navigate: vi.fn(),
  });
  Object.assign(context.placementStartup, { start: vi.fn() });
  const host = new PaletteDraftHost(context);
  host.draft.open();
  await host.updateComplete;
  await host.updateComplete;
  return { ...fixture, host, publish: () => changes.publish() };
}
