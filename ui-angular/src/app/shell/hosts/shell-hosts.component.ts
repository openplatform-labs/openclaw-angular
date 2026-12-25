import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { PrivateDraftReviewHost } from "../../chat/composer/editor/private-draft-review-host";
import { FileDraftReviewHost } from "../../chat/side-panel/viewers/file-draft-review-host";
import { DialogHost, SecretRevealHost } from "../../shared/dialogs/dialog-host";
import { ShellHostsService, type ShellModal } from "../root/shell-hosts.service";
import { ShellSurface, type SurfaceModal } from "./shell-surface.component";

const isSurface = (modal: ShellModal): modal is SurfaceModal =>
  modal.kind === "gateway" || modal.kind === "browser-sign-in";

/**
 * Every dialog that may lie on top of the page: those of DialogService, a revealed secret, the
 * review of a private draft or of an edited file, the question about another gateway, and the sign-in of a proxy. Place
 * it once, in the root component and after its views, because the login page and the documents
 * without a shell ask questions too.
 *
 * Toasts are not here: `<openclaw-toast-host />` belongs into the view that fills the window.
 */
@Component({
  selector: "openclaw-shell-hosts",
  imports: [
    DialogHost,
    FileDraftReviewHost,
    PrivateDraftReviewHost,
    SecretRevealHost,
    ShellSurface,
  ],
  template: `
    <openclaw-dialog-host />
    <openclaw-secret-reveal-host />
    <openclaw-private-draft-review-host />
    <openclaw-file-draft-review-host />
    @for (modal of surfaces(); track modal.key) {
      <app-shell-surface [modal]="modal" />
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellHosts {
  private readonly hosts = inject(ShellHostsService);
  protected readonly surfaces = computed(() => this.hosts.modals().filter(isSurface));
}
