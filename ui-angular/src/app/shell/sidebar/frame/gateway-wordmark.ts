import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { DomSanitizer } from "@angular/platform-browser";
import { openClawWordmarkTextSvg } from "@openclaw-src/shared/openclaw-wordmark.ts";

/** The letters of the word mark, in the colour of the strongest text. */
@Component({
  selector: "app-gateway-wordmark-text",
  template: "",
  host: {
    role: "img",
    "[attr.aria-label]": "label()",
    "[innerHTML]": "drawing",
  },
  styles: ":host { color: var(--text-strong); }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GatewayWordmarkText {
  readonly label = input.required<string>();

  /** Constant markup of the repository, without its own name for assistive technology. */
  protected readonly drawing = inject(DomSanitizer).bypassSecurityTrustHtml(
    openClawWordmarkTextSvg.replace('role="img" aria-label="OpenClaw"', 'aria-hidden="true"'),
  );
}
