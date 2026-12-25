import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
} from "@angular/core";
import type {
  CommandPaletteInputHandoff,
  CommandPaletteOpenInput,
} from "@ui/components/command-palette-contract.ts";
import {
  CommandPaletteState,
  type CommandPaletteProperties,
} from "@ui/components/command-palette-state.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { COMMAND_PALETTE_TAG, CommandPaletteElement } from "./command-palette.element";
import { CommandPaletteView } from "./command-palette-view";

/**
 * Finds sessions, messages, pages, settings and actions, and starts a session from a text:
 *
 *     <openclaw-command-palette [onNavigate]="navigate" [onSelectSession]="selectSession" />
 *
 * Command-K and `element.openPalette()` open it. Without `onSelectSession` it does not search
 * sessions, and without `onSlashCommand` it lists no commands.
 */
@Component({
  selector: "openclaw-command-palette",
  imports: [CommandPaletteView],
  template: `
    @if (palette().open) {
      <app-command-palette-view [palette]="palette" />
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommandPalette {
  readonly onNavigate = input<CommandPaletteProperties["onNavigate"]>();
  readonly onSelectSession = input<CommandPaletteProperties["onSelectSession"]>();
  readonly onSlashCommand = input<CommandPaletteProperties["onSlashCommand"]>();
  readonly desktopAvailable = input(false);
  readonly custodianAvailable = input(false);

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly injector = inject(Injector);
  private readonly revision = signal(0);
  private readonly stops: (() => void)[] = [];
  private readonly state: CommandPaletteState;
  private destroyed = false;
  private observesDraft = false;

  /** Everything that the view shows. A new object after each change. */
  protected readonly palette = computed(() => {
    this.revision();
    return this.state.readProps();
  });

  constructor() {
    const element: unknown = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    if (!(element instanceof CommandPaletteElement)) {
      throw new Error(`The command palette needs the element "${COMMAND_PALETTE_TAG}".`);
    }
    this.state = new CommandPaletteState(
      element,
      this.properties(),
      this.context,
      () => this.rendered(),
      () => this.observeDraft(),
      () => untracked(() => this.revision.update((revision) => revision + 1)),
    );
    this.connectElement(element);
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      element.controller = undefined;
      this.state.disconnect();
      for (const stop of this.stops) {
        stop();
      }
    });
  }

  /** The state reads the properties when it needs them. */
  private properties(): CommandPaletteProperties {
    const { onNavigate, onSelectSession, onSlashCommand, desktopAvailable, custodianAvailable } =
      this;
    return {
      get onNavigate() {
        return onNavigate();
      },
      get onSelectSession() {
        return onSelectSession();
      },
      get onSlashCommand() {
        return onSlashCommand();
      },
      get desktopAvailable() {
        return desktopAvailable();
      },
      get custodianAvailable() {
        return custodianAvailable();
      },
    };
  }

  private connectElement(element: CommandPaletteElement): void {
    const { state } = this;
    const { gateway, agentSelection } = this.context;
    let connected = false;
    let pending: { input?: CommandPaletteOpenInput | CommandPaletteInputHandoff } | undefined;
    const available = {
      desktop: () => untracked(this.desktopAvailable),
      custodian: () => untracked(this.custodianAvailable),
    };
    element.controller = {
      get desktopAvailable() {
        return available.desktop();
      },
      get custodianAvailable() {
        return available.custodian();
      },
      get isOpen() {
        return state.open;
      },
      openPalette: (input) => {
        if (connected) {
          state.openPalette(input);
        } else {
          pending = { input };
        }
      },
      togglePalette: () => {
        if (connected) {
          state.togglePalette();
        } else {
          pending = pending ? undefined : {};
        }
      },
    };
    afterNextRender(() => {
      connected = true;
      this.stops.push(
        gateway.subscribeEvents(state.handleGatewayEvent),
        agentSelection.subscribe(state.handleAgentSelection),
        listen(element.ownerDocument, "keydown", state.handleGlobalKeydown),
      );
      state.connect();
      if (pending) {
        state.openPalette(pending.input);
        pending = undefined;
      }
    });
  }

  /** The draft of a session shows agents and defaults, which arrive on their own. */
  private observeDraft(): void {
    if (this.observesDraft) {
      return;
    }
    this.observesDraft = true;
    const { agents, agentIdentity, sessions, config } = this.context;
    for (const source of [agents, agentIdentity, sessions, config]) {
      this.stops.push(source.subscribe(this.state.changed));
    }
  }

  private rendered(): Promise<void> {
    if (this.destroyed) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      afterNextRender(() => resolve(), { injector: this.injector });
    });
  }
}
