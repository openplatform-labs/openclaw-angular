import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  model,
  output,
  untracked,
} from "@angular/core";
import type { ThemeArtwork } from "@openclaw/gateway-protocol/theme";
import type {
  LobsterComposerElements,
  LobsterPetMode,
  LobsterPetProps,
  LobsterRunOutcome,
} from "@ui/components/lobster-pet-contract.ts";
import { LobsterPetOwner } from "@ui/components/lobster-pet-owner.ts";
import { storeSignal } from "../../core/state/store-signal";
import { LobsterPetDismissMenu } from "./lobster-pet-dismiss-menu";
import { LobsterPetScene } from "./lobster-pet-scene";
import { useLobsterStyles } from "./lobster-styles";

/**
 * The lobster that visits the composer. Put it into the composer element and tell it where the
 * parts of the composer are; it walks on their edge. It comes and goes by itself, stands still for
 * people who prefer reduced motion and rests while the page is hidden.
 */
@Component({
  selector: "openclaw-lobster-pet",
  imports: [LobsterPetDismissMenu, LobsterPetScene],
  template: `
    <openclaw-lobster-pet-scene [scene]="state().scene" />
    @if (state().menuPosition; as position) {
      <openclaw-lobster-pet-dismiss-menu
        [position]="position"
        (dismissed)="pet.dismiss($event)"
        (closed)="pet.closeMenu()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LobsterPet {
  readonly composerElements = input<(() => LobsterComposerElements | null) | undefined>();
  /** The same seed gives the same lobster; see lobsterPetSeed(). */
  readonly seed = input(0);
  readonly mode = input<LobsterPetMode>("idle");
  /** Turned off here when somebody chooses "don't show again". */
  readonly visitsEnabled = model(true);
  /** Whether the lobster itself comes; visitors of the theme come without it as well. */
  readonly residentEnabled = input(true);
  readonly critters = input<readonly string[] | undefined>();
  readonly critterArtwork = input<ThemeArtwork["critters"]>();
  readonly floorEnabled = input(false);
  readonly runOutcome = input<LobsterRunOutcome>("ok");
  readonly soundsEnabled = input(false);
  readonly gatewayVersion = input<string | null>(null);
  /** Somebody chose "don't show again". The setting is saved already. */
  readonly visitsDisabled = output<void>();

  private readonly props = computed<LobsterPetProps>(() => ({
    composerElements: this.composerElements(),
    seed: this.seed(),
    mode: this.mode(),
    visitsEnabled: this.visitsEnabled(),
    residentEnabled: this.residentEnabled(),
    critters: this.critters(),
    critterArtwork: this.critterArtwork(),
    floorEnabled: this.floorEnabled(),
    runOutcome: this.runOutcome(),
    soundsEnabled: this.soundsEnabled(),
    gatewayVersion: this.gatewayVersion(),
    onVisitsDisabled: () => this.visitsDisabled.emit(),
  }));
  // The owner reads the composer from its host whenever it measures.
  private readonly host =
    inject<ElementRef<HTMLElement & Pick<LobsterPetProps, "composerElements">>>(ElementRef)
      .nativeElement;
  protected readonly pet = new LobsterPetOwner(
    this.host,
    () => this.visitsEnabled.set(false),
    untracked(this.props),
  );
  protected readonly state = storeSignal(this.pet, () => this.pet.snapshot());

  constructor() {
    useLobsterStyles();
    let connected = false;
    afterRenderEffect(() => {
      const props = this.props();
      untracked(() => {
        this.host.composerElements = props.composerElements;
        if (!connected) {
          connected = true;
          this.pet.connect();
        }
        this.pet.update(props);
      });
    });
    inject(DestroyRef).onDestroy(() => this.pet.dispose());
  }
}
