import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import {
  resolveThemeBranding,
  THEME_AVATAR_HAT_IDS,
  type ThemeBranding,
} from "@openclaw/gateway-protocol/theme";
import type {
  LobsterComposerElements,
  LobsterPetAccessory,
  LobsterPetLook,
  LobsterPetPaletteId,
} from "@ui/components/lobster-pet-contract.ts";
import { canonicalLobsterLook, lobsterLookStyle } from "@ui/components/lobster-pet-identity.ts";
import { LOBSTER_PET_PALETTES } from "@ui/components/lobster-pet-palettes.ts";
import { MASCOT_MOODS } from "@ui/components/mascot-pose.ts";
import { AppearanceGlyph } from "../../app/shared/brand/appearance-glyph";
import { AppearancePicker, type AppearanceChange } from "../../app/shared/brand/appearance-picker";
import { ArtDirective } from "../../app/shared/brand/art.directive";
import { THEME_CRITTERS } from "../../app/shared/brand/artwork/critters";
import { AVATAR_HATS } from "../../app/shared/brand/artwork/hats";
import { LobsterDirective } from "../../app/shared/brand/lobster.directive";
import { LobsterPet } from "../../app/shared/brand/lobster-pet";
import {
  LobsterPetScene,
  type LobsterPetSceneState,
} from "../../app/shared/brand/lobster-pet-scene";
import { OpenclawMascot } from "../../app/shared/brand/openclaw-mascot";
import { ThemeBrandIcon, ThemeBrandingIcon } from "../../app/shared/brand/theme-brand-icon";
import { WorkingPhrase } from "../../app/shared/brand/working-phrase";
import { GalleryState } from "../gallery-state";

const lookOf = (id: LobsterPetPaletteId, change: Partial<LobsterPetLook> = {}): LobsterPetLook => ({
  ...canonicalLobsterLook(LOBSTER_PET_PALETTES.find((palette) => palette.id === id)!),
  ...change,
});
const nothing = () => undefined;

const calm: LobsterPetSceneState = {
  look: lookOf("crimson", { scale: 2.5 }),
  mode: "idle",
  presence: "in",
  shellVisible: false,
  shellAnchor: "top",
  scene: { top: { start: 30, end: 290, y: 0 }, floor: null, passage: null },
  travel: null,
  floorEnabled: true,
  visitsEnabled: true,
  residentEnabled: true,
  critterArtwork: undefined,
  dismissed: false,
  passer: null,
  twinPlanned: false,
  anniversary: false,
  entering: false,
  entrance: "walk",
  grumpy: false,
  vigil: false,
  elder: false,
  act: null,
  spotPct: 50,
  facing: 1,
  anchor: "top",
  shellScale: 2,
  shellSpotPct: 20,
  familiarityVisits: 0,
  seed: 1,
  movingDay: false,
  sailorDay: false,
  nameOverride: null,
  flavor: null,
  bottle: null,
  onPointerDown: nothing,
  onSprite: nothing,
  onPointerUp: nothing,
  onPointerCancel: nothing,
  onContextMenu: nothing,
  onBottleOpen: nothing,
};
/** With the delay in the styles below, the visitor stays in the middle of its way. */
const passer = (kind: string) => ({
  residentEnabled: false,
  passer: { kind, direction: 1 as const, crossMs: 1e9, anchor: "top" as const, hops: false },
  scene: { ...calm.scene, top: { start: 60, end: 260, y: 0 } },
});

/** Stands for the element of the pet, whose name the styles use, with a scene that stays. */
@Component({
  selector: "openclaw-lobster-pet[still]",
  imports: [LobsterPetScene],
  template: `<openclaw-lobster-pet-scene [scene]="still()" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class StillPet {
  readonly still = input.required<LobsterPetSceneState>();
}

@Component({
  selector: "gallery-pet-scenes",
  imports: [StillPet],
  template: `
    @for (scene of scenes; track scene.label) {
      <figure>
        <div class="composer"><openclaw-lobster-pet [still]="scene.state" /></div>
        <figcaption>{{ scene.label }}</figcaption>
      </figure>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(auto-fill, 320px);
      gap: var(--space-4) var(--space-6);
    }

    figure {
      justify-items: stretch;
      padding-block-start: 64px;
    }

    .composer {
      position: relative;
      height: 40px;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-lg);
      background: var(--card);
    }

    figcaption {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }

    :host ::ng-deep .lobster-pet--passer {
      animation-delay: -5e8ms;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PetScenes {
  protected readonly scenes = (
    [
      ["Idle", {}],
      ["Busy", { mode: "busy" }],
      ["Offline", { mode: "offline" }],
      ["Asleep", { act: "nap" }],
      ["Grumpy", { grumpy: true }],
      ["A long run: vigil", { mode: "busy", vigil: true }],
      ["Elder", { elder: true, look: lookOf("blue", { scale: 3, accessory: "barnacle" }) }],
      [
        "Shiny, with a twin",
        { twinPlanned: true, look: lookOf("gold", { scale: 2.5, shiny: true }) },
      ],
      ["Shed shell", { shellVisible: true, shellScale: 2.5 }],
      ["Sweeping", { act: "sweep" }],
      ["Petted", { act: "pet" }],
      ["Moving day, sailor cap", { movingDay: true, sailorDay: true }],
      ["Anniversary", { anniversary: true }],
      ["Bottle", { residentEnabled: false, bottle: { spotPct: 50, opened: false, fortune: "" } }],
      ["Bottle, opened", { bottle: { spotPct: 20, opened: true, fortune: "Molt when ready." } }],
      ["Visitor: crab", passer("crab")],
      ["Visitor: snail", passer("snail")],
      ["Visitor: duck", passer("duck")],
      ["Visitor: jellyfish", passer("jellyfish")],
      ["Visitor: penguin", passer("penguin")],
      ["Visitor: fedora", passer("fedora")],
      ["Visitor: another lobster", { ...passer("stranger"), residentEnabled: true, spotPct: 5 }],
    ] satisfies [string, Partial<LobsterPetSceneState>][]
  ).map(([label, change]) => ({ label, state: { ...calm, ...change } }));
}

/** A composer with a pet that lives; offline, because it arrives without a delay then. */
@Component({
  selector: "gallery-live-pet",
  imports: [LobsterPet],
  template: `
    <div #root class="room">
      <div #composer class="composer">
        <openclaw-lobster-pet
          mode="offline"
          [seed]="7"
          [floorEnabled]="true"
          [composerElements]="elements"
          [(visitsEnabled)]="visits"
        />
        <textarea #editor rows="2" aria-label="Message" placeholder="Message"></textarea>
        <div #footer class="footer"><button type="button" #control>Model</button></div>
      </div>
    </div>
    <button type="button" id="open-pet-menu" (click)="openMenu()">Open the menu of the pet</button>
    <button type="button" (click)="visits.set(true)" [disabled]="visits()">
      Let it come again
    </button>
  `,
  styles: `
    .room {
      padding-block: 80px var(--space-3);
    }

    .composer {
      position: relative;
      max-width: 640px;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-lg);
      background: var(--card);
    }

    textarea {
      display: block;
      box-sizing: border-box;
      width: 100%;
      padding: var(--space-3);
      border: 0;
      background: transparent;
      color: var(--text);
      font: inherit;
      resize: none;
    }

    .footer {
      padding: var(--space-2) var(--space-3);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class LivePet {
  protected readonly visits = signal(true);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly root = viewChild.required<ElementRef<HTMLElement>>("root");
  private readonly composer = viewChild.required<ElementRef<HTMLElement>>("composer");
  private readonly editor = viewChild.required<ElementRef<HTMLTextAreaElement>>("editor");
  private readonly footer = viewChild.required<ElementRef<HTMLElement>>("footer");
  private readonly control = viewChild.required<ElementRef<HTMLElement>>("control");

  protected readonly elements = (): LobsterComposerElements => ({
    root: this.root().nativeElement,
    composer: this.composer().nativeElement,
    editor: this.editor().nativeElement,
    footer: this.footer().nativeElement,
    controls: [this.control().nativeElement],
    obstacles: [],
  });

  protected openMenu(): void {
    const pet = this.host.querySelector(".lobster-pet")!;
    const { x, y, width, height } = pet.getBoundingClientRect();
    pet.dispatchEvent(
      new MouseEvent("contextmenu", {
        clientX: x + width / 2,
        clientY: y + height / 2,
        bubbles: true,
        cancelable: true,
      }),
    );
  }
}

const picture =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 12"><rect width="24" height="12" rx="3" fill="#206040"/></svg>',
  );

@Component({
  selector: "gallery-brand",
  imports: [
    AppearanceGlyph,
    AppearancePicker,
    ArtDirective,
    GalleryState,
    LivePet,
    LobsterDirective,
    OpenclawMascot,
    PetScenes,
    ThemeBrandIcon,
    ThemeBrandingIcon,
    WorkingPhrase,
  ],
  template: `
    <gallery-state label="Icons of the theme: lobster, mark, content instead of the lobster">
      <div class="row icons">
        <span><openclaw-theme-branding-icon [branding]="claw" /></span>
        <span><openclaw-theme-branding-icon [branding]="neutral" /></span>
        <span><openclaw-theme-branding-icon [branding]="missing" /></span>
        <span><openclaw-theme-brand-icon [branding]="neutral" /></span>
        <span>
          <openclaw-theme-branding-icon [branding]="claw">
            <span class="lobster-pet" [style]="style(calm.look)" [class]="palette(calm.look)">
              <svg [appLobster]="calm.look" standalone></svg>
            </span>
          </openclaw-theme-branding-icon>
        </span>
      </div>
    </gallery-state>

    <gallery-state label="Mascot">
      <div class="row">
        @for (mood of moods; track mood) {
          <figure>
            <openclaw-mascot [mood]="mood" size="96" />
            <figcaption>{{ mood }}</figcaption>
          </figure>
        }
        <figure>
          <openclaw-mascot size="48" tease />
          <figcaption>48 px, tease</figcaption>
        </figure>
      </div>
    </gallery-state>

    <gallery-state label="Lobsters: every palette">
      <div class="row">
        @for (look of palettes; track look.palette.id) {
          <figure>
            <span class="lobster-pet" [style]="style(look)" [class]="palette(look)">
              <svg [appLobster]="look" standalone></svg>
            </span>
            <figcaption>{{ look.palette.id }}</figcaption>
          </figure>
        }
      </div>
    </gallery-state>

    <gallery-state label="Lobsters: what they wear and do">
      <div class="row">
        @for (look of dressed; track look.accessory) {
          <figure>
            <span class="lobster-pet" [style]="style(look)" [class]="palette(look)">
              <svg [appLobster]="look" standalone></svg>
            </span>
            <figcaption>{{ look.accessory }}</figcaption>
          </figure>
        }
        <figure>
          <span class="lobster-pet" [style]="style(calm.look)" [class]="palette(calm.look)">
            <svg [appLobster]="calm.look" sleeping standalone></svg>
          </span>
          <figcaption>sleeping</figcaption>
        </figure>
        <figure>
          <span class="lobster-pet" [style]="style(calm.look)" [class]="palette(calm.look)">
            <svg [appLobster]="calm.look" reading standalone></svg>
          </span>
          <figcaption>reading</figcaption>
        </figure>
        <figure>
          <span class="lobster-pet" [style]="style(calm.look)" [class]="palette(calm.look)">
            <svg [appLobster]="calm.look" shell></svg>
          </span>
          <figcaption>shell</figcaption>
        </figure>
        <figure>
          <span class="lobster-pet" [style]="style(calm.look)" [class]="palette(calm.look)">
            <svg [appLobster]="calm.look" bindle sailorCap standalone></svg>
          </span>
          <figcaption>bindle, sailor cap</figcaption>
        </figure>
      </div>
    </gallery-state>

    <gallery-state label="Artwork of themes: critters and hats for avatars">
      <div class="row">
        @for (critter of critters; track critter.id) {
          <figure>
            <span class="art" [appArt]="critter.art"></span>
            <figcaption>{{ critter.id }}</figcaption>
          </figure>
        }
        @for (hat of hats; track hat.id) {
          <figure>
            <span class="art" [appArt]="hat.art"></span>
            <figcaption>{{ hat.id }}</figcaption>
          </figure>
        }
      </div>
    </gallery-state>

    <gallery-state label="Pet: scenes">
      <gallery-pet-scenes />
    </gallery-state>

    <gallery-state label="Pet: in a composer">
      <gallery-live-pet />
    </gallery-state>

    <gallery-state label="Working phrase: not yet, translated, of a theme, theme without phrases">
      <p class="phrases">
        <span>12s <openclaw-working-phrase [startMs]="now - 12_000" seed="a" /></span>
        <span>1m <openclaw-working-phrase [startMs]="now - 60_000" seed="a" /></span>
        <span
          >1m <openclaw-working-phrase [startMs]="now - 60_000" seed="a" [phrases]="phrases"
        /></span>
        <span>1m <openclaw-working-phrase [startMs]="now - 60_000" seed="a" [phrases]="[]" /></span>
      </p>
    </gallery-state>

    <gallery-state label="Appearance: glyphs">
      <div class="row glyphs">
        <openclaw-appearance-glyph icon="bot" color="blue" />
        <openclaw-appearance-glyph icon="kanban" color="#c04080" />
        <openclaw-appearance-glyph icon="coins" [color]="null" />
        <openclaw-appearance-glyph icon="book" />
        <openclaw-appearance-glyph icon="🦉" />
        <openclaw-appearance-glyph [icon]="picture" />
        <openclaw-appearance-glyph fallback="B" />
      </div>
    </gallery-state>

    <gallery-state label="Appearance picker">
      <div class="row pickers">
        <figure>
          <openclaw-appearance-picker
            id="picker"
            [icon]="chosen().icon"
            [color]="chosen().color"
            (appearanceChange)="chosen.set($event)"
          />
          <figcaption>
            <openclaw-appearance-glyph
              [icon]="chosen().icon"
              [color]="chosen().color"
              fallback="-"
            />
            {{ chosen().changed }}
          </figcaption>
        </figure>
        <figure>
          <openclaw-appearance-picker id="picker-svg" allowSvg />
          <figcaption>nothing chosen, SVG allowed</figcaption>
        </figure>
        <figure>
          <openclaw-appearance-picker icon="🚀" color="green" [clearable]="false" />
          <figcaption>not clearable</figcaption>
        </figure>
        <figure>
          <openclaw-appearance-picker icon="🚀" color="green" disabled />
          <figcaption>disabled</figcaption>
        </figure>
      </div>
    </gallery-state>

    <gallery-state label="Appearance picker: page">
      <div class="page">
        <openclaw-appearance-picker layout="page" allowSvg icon="monitor" color="orange" />
      </div>
    </gallery-state>
  `,
  styles: `
    gallery-brand {
      .row {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-4);
        align-items: end;
      }

      figure {
        display: grid;
        justify-items: center;
        margin: 0;
      }

      figcaption {
        color: var(--muted);
        font-size: var(--control-ui-text-sm);
      }

      gallery-state .row .lobster-pet {
        position: static;
        display: block;
        transform: none;
      }

      .icons > span {
        display: grid;
        place-items: center;
        width: 40px;
        height: 40px;
        color: var(--accent);
      }

      .art {
        position: relative;
        display: grid;
        place-items: center;
        width: 64px;
        height: 56px;
      }

      .phrases {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-6);
        margin: 0;
      }

      .glyphs {
        font-size: 28px;
      }

      .pickers {
        align-items: start;
      }

      .pickers openclaw-appearance-picker {
        border-radius: var(--menu-radius);
        background: var(--menu-surface);
        box-shadow: var(--menu-shadow);
      }

      .page {
        max-width: 480px;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class BrandSection {
  protected readonly claw = resolveThemeBranding({ mascot: "claw", critters: [] });
  protected readonly neutral = resolveThemeBranding({ mascot: "none", critters: [] });
  protected readonly missing: ThemeBranding = { ...this.neutral, brandIcon: "missing" };
  protected readonly calm = calm;
  protected readonly moods = MASCOT_MOODS;
  protected readonly palettes = LOBSTER_PET_PALETTES.map((palette) => ({
    ...canonicalLobsterLook(palette),
    scale: 3.5,
  }));
  protected readonly dressed = (
    [
      "none",
      "crown",
      "sprout",
      "patch",
      "santa",
      "pumpkin",
      "party",
      "barnacle",
      "monocle",
    ] satisfies LobsterPetAccessory[]
  ).map((accessory) => lookOf("blue", { accessory, scale: 3.5 }));
  protected readonly critters = Object.entries(THEME_CRITTERS).map(([id, art]) => ({ id, art }));
  protected readonly hats = THEME_AVATAR_HAT_IDS.map((id) => ({ id, art: AVATAR_HATS[id] }));
  protected readonly now = Date.now();
  protected readonly phrases = ["Reticulating", "Percolating"];
  protected readonly picture = picture;
  protected readonly chosen = signal<
    Partial<AppearanceChange> & Pick<AppearanceChange, "icon" | "color">
  >({ icon: "bot", color: "blue" });

  protected style(look: LobsterPetLook): string {
    return `${lobsterLookStyle(look)};--lob-scale:${look.scale};--lob-face:1`;
  }
  protected palette(look: LobsterPetLook): string {
    return `lobster-pet lobster-pet--palette-${look.palette.id}`;
  }
}
