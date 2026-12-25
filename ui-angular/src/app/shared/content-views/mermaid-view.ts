import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  createComponent,
  ElementRef,
  inject,
  input,
  inputBinding,
  viewChild,
} from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark/16.js";
import close from "@carbon/icons/es/close/16.js";
import copy from "@carbon/icons/es/copy/16.js";
import more from "@carbon/icons/es/overflow-menu--horizontal/16.js";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { registerCodeBlocksEnglish } from "@ui/i18n/locales/en-code-blocks.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { I18nService } from "../../core/i18n/i18n.service";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import type { MarkdownViews } from "../content/markdown-views";
import type { MermaidDiagram, MermaidRenderer } from "../content/mermaid-diagram";
import { Menu, type MenuItem, type MenuSelectEvent } from "../floating/menu";
import { MenuTrigger } from "../floating/menu-trigger.directive";
import { ImageLightbox } from "../lightbox/image-lightbox";
import { IconButton } from "../ui/icon-button";

registerEnglishCatalog(registerCodeBlocksEnglish);

let instances = 0;

/**
 * A diagram with its source, a copy button and an enlarged view, inside `<openclaw-mermaid>`. The
 * frame and the source have their styles in markdown-code.css.
 */
@Component({
  selector: "app-mermaid-view",
  imports: [IconButton, ImageLightbox, Menu, MenuTrigger, TranslatePipe],
  template: `
    @let shown = diagram();
    <div class="actions">
      <button
        #copyButton
        appIconButton
        class="copy"
        [size]="28"
        [label]="copyLabel()"
        [icon]="copyIcon()"
        (click)="shown.copySource()"
      ></button>
      <button
        appIconButton
        [size]="28"
        [label]="'chat.mermaid.options' | t"
        [icon]="moreIcon"
        [appMenuTrigger]="options"
      ></button>
      <app-menu
        #options
        placement="bottom-end"
        [label]="'chat.mermaid.options' | t"
        [items]="items()"
        (itemSelect)="run($event)"
      />
    </div>
    <span class="sr-only" aria-live="polite">{{
      shown.copied() === undefined ? "" : copyLabel()
    }}</span>
    @if (shown.message(); as message) {
      <p class="status" role="status">{{ message }}</p>
      @if (shown.status() === "rendererError") {
        <button type="button" class="retry" (click)="retry()">
          {{ "common.retry" | t }}
        </button>
      }
    }
    @if (shown.sourceVisible()) {
      <pre class="source" tabindex="0"><code>{{ shown.source() }}</code></pre>
    } @else if (shown.image(); as image) {
      <button
        type="button"
        class="preview"
        aria-haspopup="dialog"
        [attr.aria-label]="
          image.title
            ? ('chat.mermaid.expandNamed' | t: { title: image.title })
            : ('chat.mermaid.expand' | t)
        "
        [attr.aria-describedby]="image.description ? descriptionId : null"
        (click)="shown.expand()"
      >
        <img
          [src]="image.url"
          [alt]="shown.title()"
          [attr.aria-describedby]="image.description ? descriptionId : null"
          (error)="shown.imageFailed(image.url)"
        />
        @if (image.description) {
          <span class="description" hidden [id]="descriptionId">{{ image.description }}</span>
        }
      </button>
    }
    <openclaw-image-lightbox
      [item]="expanded()"
      [description]="shown.image()?.description ?? ''"
      (closeRequest)="shown.closeExpanded()"
    />
  `,
  styles: `
    :host {
      display: contents;
    }

    .actions {
      position: absolute;
      z-index: 2;
      inset-block-start: 6px;
      inset-inline-end: 6px;
      display: flex;
      gap: 2px;
      align-items: center;
    }

    button[appIconButton] {
      --icon-button-radius: var(--radius-sm);
    }

    .copy {
      opacity: 0;
      pointer-events: none;
    }

    :host-context(openclaw-mermaid:hover) .copy,
    :host-context(openclaw-mermaid:focus-within) .copy {
      opacity: 1;
      pointer-events: auto;
    }

    .preview {
      display: block;
      width: 100%;
      padding: 36px 16px 16px;
      overflow: auto;
      border: 0;
      border-radius: 0;
      background: transparent;
      color: inherit;
      font: inherit;

      &:focus-visible {
        outline-offset: -2px;
      }
    }

    img {
      display: block;
      width: 100%;
      max-height: 480px;
      object-fit: contain;
    }

    @media (hover: none), (pointer: coarse) {
      button[appIconButton] {
        --icon-button-size: 36px;
      }

      .copy {
        opacity: 1;
        pointer-events: auto;
      }

      .preview {
        padding-block-start: 44px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MermaidView {
  private readonly i18n = inject(I18nService);

  readonly diagram = input.required<MermaidDiagram>();
  private readonly copyButton = viewChild.required<string, ElementRef<HTMLElement>>("copyButton", {
    read: ElementRef,
  });

  protected readonly moreIcon = more;
  protected readonly descriptionId = `app-mermaid-description-${(instances += 1)}`;
  protected readonly copyIcon = computed(() => {
    const copied = this.diagram().copied();
    return copied === undefined ? copy : copied ? checkmark : close;
  });
  protected readonly copyLabel = computed(() => {
    const copied = this.diagram().copied();
    return this.i18n.t(
      copied === undefined
        ? "chat.mermaid.copySource"
        : copied
          ? "common.copied"
          : "common.copyFailed",
    );
  });
  protected readonly items = computed((): readonly MenuItem[] => {
    const diagram = this.diagram();
    const sourceVisible = diagram.sourceVisible();
    const missing = diagram.image() === undefined;
    return [
      sourceVisible
        ? { id: "diagram", label: this.i18n.t("chat.mermaid.diagram"), disabled: missing }
        : { id: "source", label: this.i18n.t("chat.mermaid.source") },
      { id: "expand", label: this.i18n.t("chat.mermaid.expand"), disabled: missing },
    ];
  });
  protected readonly expanded = computed((): ImageLightboxItem | null => {
    const diagram = this.diagram();
    const image = diagram.image();
    diagram.expansions(); // The viewer opens again only for a new item.
    return image && diagram.expanded() ? { src: image.url, title: diagram.title() } : null;
  });

  /** The pressed button goes, so the focus moves to one that stays. */
  protected retry(): void {
    this.copyButton().nativeElement.focus({ preventScroll: true });
    this.diagram().retry();
  }

  protected run({ detail }: MenuSelectEvent): void {
    if (detail.id === "expand") {
      this.diagram().expand();
    } else {
      this.diagram().showSource(detail.id === "source");
    }
  }
}

/** Needs an injection context. */
export function createMermaidView(
  renderer: MermaidRenderer,
  application = inject(ApplicationRef),
): MarkdownViews["mermaid"] {
  return {
    renderer,
    mount: (host, diagram) => {
      const hostElement = host.appendChild(document.createElement("app-mermaid-view"));
      const view = createComponent(MermaidView, {
        environmentInjector: application.injector,
        hostElement,
        bindings: [inputBinding("diagram", () => diagram)],
      });
      application.attachView(view.hostView);
      return () => {
        view.destroy();
        hostElement.remove();
      };
    },
  };
}
