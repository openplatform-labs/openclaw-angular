import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { normalizeAgentTargetLabel, resolveAgentTextAvatar } from "@ui/lib/agents/display.ts";
import { resolveAgentAvatarUrl } from "@ui/lib/avatar.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { normalizeAgentId } from "@ui/lib/sessions/session-key.ts";
import { resolveAssistantDisplayAvatar } from "@ui/pages/chat/components/chat-welcome.ts";
import {
  createAgentArcMotion,
  type AgentArcMotion,
} from "@ui/pages/new-session/agent-arc-motion.ts";
import type { AgentSelectOptions } from "@ui/pages/new-session/target-controls.ts";
import { createMediaQuery } from "../../../shared/content/platform";
import { AgentIdentityAvatar } from "../../../shared/identity/agent-identity-avatar";
import type { NewSessionAgentSelect } from "../pickers/agent-select";

registerEnglishCatalog(registerNewSessionSetupEnglish);

/** Structural part of ui/src's PickerInteractionHandle that the motion uses. */
type ArcPicker = Parameters<typeof createAgentArcMotion>[0]["picker"];

/**
 * The faces of the agents around the one that is chosen. They spread under the mouse; on a touch
 * screen the neighbours are always there. A click on the face in the middle opens the list.
 *
 * Port of ui/src/pages/new-session/agent-arc.tsx.
 */
@Component({
  selector: "app-draft-agent-arc",
  imports: [AgentIdentityAvatar],
  template: `
    <div
      #arc
      class="agent-chat__welcome-avatar agent-arc"
      data-open="false"
      [attr.data-touch]="touch() ? '' : null"
    >
      <span class="agent-arc__zone" aria-hidden="true"></span>
      @for (entry of entries(); track entry.id) {
        <button
          #face
          type="button"
          class="agent-arc__face"
          tabindex="-1"
          [attr.data-agent-id]="entry.id"
          [attr.aria-haspopup]="entry.id === current() ? 'listbox' : null"
        >
          <openclaw-agent-identity-avatar [agent]="entry.avatar" />
        </button>
      }
      <span class="agent-arc__hit" aria-hidden="true"></span>
      <span #tip class="agent-arc__tip" aria-hidden="true"></span>
    </div>
  `,
  styleUrl: "./styles/agent-arc.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftAgentArc {
  readonly params = input.required<AgentSelectOptions>();
  /** The list of agents below, which the face in the middle opens. */
  readonly picker = input<NewSessionAgentSelect>();
  /** The name turns together with the faces. */
  readonly nameElement = input<HTMLElement>();

  private readonly arc = viewChild.required<ElementRef<HTMLElement>>("arc");
  private readonly tip = viewChild.required<ElementRef<HTMLElement>>("tip");
  private readonly faces = viewChildren<ElementRef<HTMLElement>>("face");
  private readonly width = signal(0);
  private motion: AgentArcMotion | undefined;
  private layout: string | undefined;

  protected readonly touch = createMediaQuery("(hover: none)");
  private readonly reducedMotion = createMediaQuery("(prefers-reduced-motion: reduce)");
  protected readonly current = computed(() => normalizeAgentId(this.params().agentId));
  protected readonly entries = computed(() => {
    const { agentIdentity, agents } = this.params();
    return agents.map((agent) => {
      const identity = agentIdentity?.get(agent.id) ?? undefined;
      return {
        id: normalizeAgentId(agent.id),
        name: normalizeAgentTargetLabel(agent, identity),
        avatar: resolveAssistantDisplayAvatar(
          {
            currentAgentId: agent.id,
            assistantAvatar: resolveAgentTextAvatar(agent, identity),
            assistantAvatarUrl: resolveAgentAvatarUrl(agent, identity),
          },
          agent.id,
        ),
      };
    });
  });
  /** Other faces need another motion; everything else goes on in the one that runs. */
  private readonly arrangement = computed(() =>
    [
      this.touch() ? "touch" : "pointer",
      this.reducedMotion() ? "reduced" : "motion",
      ...this.entries().map((entry) => entry.id),
    ].join("\n"),
  );

  constructor() {
    afterRenderEffect({
      earlyRead: (onCleanup) => {
        const element = this.arc().nativeElement;
        const measure = () => this.width.set(element.offsetWidth);
        measure();
        if (typeof ResizeObserver === "undefined") {
          return;
        }
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        onCleanup(() => observer.disconnect());
      },
      write: () => this.present(),
    });
    inject(DestroyRef).onDestroy(() => this.motion?.dispose());
  }

  private present(): void {
    const layout = this.arrangement();
    const entries = this.entries();
    const index = entries.findIndex((entry) => entry.id === this.current());
    const width = this.width();
    const menuOpen = this.picker()?.select().isOpen() ?? false;
    const faces = this.faces().map((face) => face.nativeElement);
    untracked(() => {
      if (this.layout === layout) {
        this.motion?.setWidth(width);
        this.motion?.setCurrent(index);
        this.motion?.relabel();
      } else {
        this.layout = layout;
        this.motion?.dispose();
        this.motion = this.createMotion();
        this.motion.setWidth(width);
        this.motion.setFaces(faces, index);
      }
      this.motion?.setMenuOpen(menuOpen);
    });
  }

  private createMotion(): AgentArcMotion {
    const params = () => untracked(this.params);
    const entry = (index: number) => untracked(this.entries)[index];
    return createAgentArcMotion({
      root: this.arc().nativeElement,
      tip: this.tip().nativeElement,
      picker: this.pickerHandle,
      nameElement: () => untracked(this.nameElement),
      touch: this.touch(),
      reducedMotion: this.reducedMotion(),
      disabled: () => params().disabled,
      name: (index) => entry(index)?.name ?? "",
      labels: (index, centre) => {
        const name = entry(index)?.name ?? "";
        return centre ? `${t("newSession.agent")}: ${name}` : t("newSession.switchAgent", { name });
      },
      pick: (index) => {
        const chosen = entry(index);
        if (chosen && !params().disabled) {
          params().onSelect(chosen.id);
        }
      },
    });
  }

  private readonly pickerHandle: ArcPicker = () => {
    const picker = untracked(this.picker);
    const select = picker && untracked(picker.select);
    const surface = picker?.element.querySelector<HTMLDivElement>("[popover]");
    return select && surface
      ? {
          trigger: select.trigger,
          surface,
          open: () => untracked(select.isOpen),
          toggle: () => {
            if (untracked(select.isOpen)) {
              select.close();
            } else {
              select.open();
            }
          },
        }
      : undefined;
  };
}
