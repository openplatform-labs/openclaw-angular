import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PluginSvgIcon } from "../../../shared/cards/plugin-svg-icon";
import type { PanePanelDefinition } from "../../contracts";
import { launcherGroups } from "./panel-type-option";
import { REGION_CONTEXT } from "./region-context";

const EXPLORE_SLOTS: readonly SidebarSlotId[] = [
  "detail",
  "link-reader",
  "subagents",
  "processes",
  "desktop",
  "portal",
  "dashboard",
];

/** Fades the edges of an area of the phone sheet that hide something: `<div appScrollPort>`. */
@Directive({ selector: "[appScrollPort]" })
export class ScrollPortDirective {
  /** What `onScrollPortRef` of the panel data is. By default that of the region around it. */
  readonly appScrollPort = input<((port: HTMLElement) => () => void) | "" | undefined>("");

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const region = inject(REGION_CONTEXT, { optional: true });
    effect((onCleanup) => {
      const register = this.appScrollPort() || region?.mobileScrollFades()?.register;
      const release = register?.(element);
      if (release) {
        onCleanup(release);
      }
    });
  }
}

/** The panels to choose from in the phone sheet. Source: chat-panel-launcher-mobile.tsx. */
@Component({
  selector: "app-mobile-panel-launcher",
  imports: [NgTemplateOutlet, PluginSvgIcon, TranslatePipe],
  template: `
    @if (groups().quick.length > 0) {
      <section [attr.aria-label]="'chat.sidePanel.quickAccess' | t">
        <h3>{{ "chat.sidePanel.quickAccess" | t }}</h3>
        <div class="chat-panel-launcher-mobile__quick">
          <ng-container
            [ngTemplateOutlet]="options"
            [ngTemplateOutletContext]="{ $implicit: groups().quick }"
          />
        </div>
      </section>
    }
    @if (groups().explore.length > 0) {
      <section [attr.aria-label]="'chat.sidePanel.explorePanels' | t">
        <h3>{{ "chat.sidePanel.explorePanels" | t }}</h3>
        <div class="chat-panel-launcher-mobile__explore">
          <ng-container
            [ngTemplateOutlet]="options"
            [ngTemplateOutletContext]="{ $implicit: groups().explore }"
          />
        </div>
      </section>
    }
    <ng-template #options let-types>
      @for (type of definitions(types); track type.slot) {
        <button
          type="button"
          class="chat-panel-launcher-mobile__option"
          [disabled]="!type.available"
          (click)="open(type)"
        >
          <app-plugin-svg-icon
            class="chat-panel-launcher-mobile__icon"
            [icon]="type.icon"
            [iconSvg]="type.iconSvg"
            [size]="20"
          />
          <span class="chat-panel-launcher-mobile__label">{{ type.label }}</span>
        </button>
      }
    </ng-template>
  `,
  styleUrl: "./styles/mobile-panel-launcher.css",
  encapsulation: ViewEncapsulation.None,
  hostDirectives: [ScrollPortDirective],
  host: { class: "chat-panel-launcher-mobile" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobilePanelLauncher {
  readonly openPanel = output<SidebarSlotId>();

  private readonly context = inject(REGION_CONTEXT);
  protected readonly groups = computed(() =>
    launcherGroups(this.context.panelDefinitions(), EXPLORE_SLOTS, ["terminal"]),
  );
  /** Gives the variable of the template its type. */
  protected readonly definitions = (types: readonly PanePanelDefinition[]) => types;

  protected open(type: PanePanelDefinition): void {
    type.prepare?.();
    this.openPanel.emit(type.slot);
  }
}
