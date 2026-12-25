import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  createComponent,
  inject,
  input,
  inputBinding,
  viewChild,
  type ElementRef,
} from "@angular/core";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import {
  createTemplateArtwork,
  templateArtworkInk,
} from "../../pages/templates/catalog/template-artwork";
import { IconDirective } from "../carbon/icon.directive";
import type { MarkdownViews } from "../content/markdown-views";
import { watchTemplateIcon } from "../content/template-icon";

/** The icon in front of a link to a template. Its address comes from a publisher. */
@Component({
  selector: "app-template-artwork",
  imports: [IconDirective],
  template: `
    @if (artwork.url(); as url) {
      <img
        #image
        alt=""
        crossorigin="anonymous"
        decoding="async"
        loading="lazy"
        referrerpolicy="no-referrer"
        [src]="url"
        (error)="artwork.fail(url)"
      />
    } @else {
      <svg [appIcon]="icon" [style.color]="ink()"></svg>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    img,
    svg {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    /* A tile around it can make the drawing smaller than a picture. */
    svg {
      width: var(--template-glyph-size, 100%);
      height: var(--template-glyph-size, 100%);
      stroke-width: 1.55px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateArtwork {
  /** Gives the drawing its colour. Without it, the drawing has the colour of the text. */
  readonly packageName = input<string>();
  readonly source = input<string>();

  protected readonly icon = iconData.blobster;
  protected readonly ink = computed(() => templateArtworkInk(this.packageName()));
  private readonly image = viewChild<ElementRef<HTMLImageElement>>("image");
  protected readonly artwork = createTemplateArtwork({
    src: this.source,
    image: () => this.image()?.nativeElement,
  });
}

/** Needs an injection context. */
export function createTemplateArtworkView(
  application = inject(ApplicationRef),
  gateway: Pick<ApplicationGateway, "snapshot" | "subscribe"> = inject(APPLICATION_CONTEXT).gateway,
): MarkdownViews["templateArtwork"] {
  return (host, packageName) => {
    const icon = watchTemplateIcon(host, packageName, gateway);
    const hostElement = host.appendChild(document.createElement("app-template-artwork"));
    const artwork = createComponent(TemplateArtwork, {
      environmentInjector: application.injector,
      hostElement,
      bindings: [inputBinding("packageName", () => packageName), inputBinding("source", icon.url)],
    });
    application.attachView(artwork.hostView);
    return () => {
      icon.stop();
      artwork.destroy();
      hostElement.remove();
    };
  };
}
