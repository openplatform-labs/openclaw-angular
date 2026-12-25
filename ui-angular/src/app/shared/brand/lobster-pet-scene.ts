import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { isThemeCritterId } from "@openclaw/gateway-protocol/theme";
import { lobsterHonorific } from "@ui/components/lobster-dex.ts";
import type {
  LobsterPasserKind,
  LobsterPetLook,
  LobsterPetPaletteId,
} from "@ui/components/lobster-pet-contract.ts";
import {
  createLobsterPetLook,
  lobsterLookStyle,
  lobsterPetName,
} from "@ui/components/lobster-pet-identity.ts";
import type { LobsterPetOwner } from "@ui/components/lobster-pet-owner.ts";
import { lobsterLanePoint, lobsterTravelDuration } from "@ui/components/lobster-pet-scene.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import type { Art } from "./art";
import { ArtDirective } from "./art.directive";
import { THEME_CRITTER_TITLES, THEME_CRITTERS } from "./artwork/critters";
import { BALLOON, CLOSED_BOTTLE, OPEN_BOTTLE, PASSER_TITLES, PASSERS } from "./artwork/visitors";
import { LobsterDirective } from "./lobster.directive";
import { pluginThemeArtwork } from "./theme-branding";
import { themeCritterStyle } from "./theme-critters";

/** What the pet does right now, and what to call when somebody touches it. */
export type LobsterPetSceneState = NonNullable<ReturnType<LobsterPetOwner["snapshot"]>["scene"]>;

const VISITORS = new Map<string, Art>(Object.entries({ ...PASSERS, ...THEME_CRITTERS }));
const VISITOR_TITLES = new Map<string, string>(
  Object.entries({ ...PASSER_TITLES, ...THEME_CRITTER_TITLES }),
);

function lookAndPlace(look: LobsterPetLook, scale: number, spotPct: number, facing: 1 | -1) {
  return `${lobsterLookStyle(look)};--lob-scale:${scale};--lob-x:${spotPct}%;--lob-face:${facing}`;
}

/** A lobster that does not look like the one who lives here. */
function strangerLook(seed: number, own: LobsterPetPaletteId): LobsterPetLook {
  for (let offset = 1; offset <= 24; offset++) {
    const look = createLobsterPetLook((seed + offset * 7919) >>> 0);
    if (look.palette.id !== own) {
      return look;
    }
  }
  return createLobsterPetLook((seed + 1) >>> 0);
}

function visitorStyle(kind: LobsterPasserKind, direction: 1 | -1): string {
  if (isThemeCritterId(kind)) {
    return themeCritterStyle(kind, direction);
  }
  switch (kind) {
    case "crab":
      return "--lob-scale:2;--lob-w:1;--lob-h:0.82;--lob-face:1";
    case "snail":
      return `--lob-scale:1.7;--lob-w:1;--lob-h:0.9;--lob-face:${direction}`;
    case "duck":
      return `--lob-scale:1.9;--lob-w:1;--lob-h:1;--lob-face:${direction}`;
    case "jellyfish":
      return "--lob-scale:1.7;--lob-w:0.9;--lob-h:1.1;--lob-face:1";
    default:
      return `--lob-scale:1.8;--lob-w:1;--lob-h:1;--lob-face:${direction}`;
  }
}

/** The lobster itself, or its twin. */
@Component({
  selector: "div[appLobsterSprite]",
  imports: [ArtDirective, LobsterDirective],
  template: `
    @let state = scene();
    @let view = sprite();
    <div
      #figure
      [class]="view.classes"
      [style]="view.style"
      aria-hidden="true"
      [title]="view.title"
    >
      <div class="lobster-pet__body">
        <svg
          [appLobster]="view.look"
          [grumpy]="state.grumpy"
          [bindle]="view.bindle"
          [sailorCap]="state.sailorDay"
        ></svg>
        @if (state.entering && state.entrance === "balloon") {
          <span style="display: contents" [appArt]="balloon"></span>
        }
        @if (state.entering && state.entrance === "bubble") {
          <span class="lobster-pet__entry-bubble"></span>
        }
        @if (state.look.shiny) {
          <span class="lobster-pet__sparkle" style="--i: 0; left: 12%; bottom: 64%">✦</span>
          <span class="lobster-pet__sparkle" style="--i: 1; left: 76%; bottom: 82%">✦</span>
        }
        <span class="lobster-pet__z" style="--i: 0">z</span>
        <span class="lobster-pet__z" style="--i: 1">z</span>
        <span class="lobster-pet__z" style="--i: 2">Z</span>
        <span class="lobster-pet__bubble" style="--i: 0"></span>
        <span class="lobster-pet__bubble" style="--i: 1"></span>
        <span class="lobster-pet__bubble" style="--i: 2"></span>
        <span class="lobster-pet__heart">♥</span>
        <svg class="lobster-pet__broom" viewBox="0 0 24 40" aria-hidden="true">
          <path d="M12 2 L12 24" stroke="#8a5a2b" stroke-width="3" stroke-linecap="round" />
          <path d="M6 24 L18 24 L21 38 L3 38 Z" fill="#e8b04b" />
          <path
            d="M7.5 28 L6.5 36 M12 28 L12 36 M16.5 28 L17.5 36"
            stroke="#b6791f"
            stroke-width="1.5"
          />
        </svg>
      </div>
    </div>
  `,
  host: {
    class: "lobster-pet__motion",
    "[class.lobster-pet__motion--hop]": "scene().travel?.hop === true",
    "[class.lobster-pet__motion--walk]": "scene().travel?.hop === false",
    "[style]": "travelStyle()",
  },
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LobsterSprite {
  readonly scene = input.required<LobsterPetSceneState>();
  readonly twin = input(false, { transform: booleanAttribute });

  protected readonly balloon = BALLOON;
  private readonly figure = viewChild.required<ElementRef<HTMLElement>>("figure");

  protected readonly travelStyle = computed(() => {
    const { travel } = this.scene();
    if (!travel) {
      return "";
    }
    const x = travel.from.x - travel.to.x;
    const y = travel.from.y - travel.to.y;
    const delay = this.twin() ? ";animation-delay:0.18s" : "";
    return `--lob-from-x:${x}px;--lob-from-y:${y}px;--lob-travel-ms:${lobsterTravelDuration(travel)}ms${delay}`;
  });

  protected readonly sprite = computed(() => {
    const scene = this.scene();
    const twin = this.twin();
    const lane = scene.scene[scene.anchor] ?? scene.scene.top!;
    const look: LobsterPetLook =
      scene.anniversary && scene.look.accessory !== "party"
        ? { ...scene.look, accessory: "party" }
        : scene.look;
    const classes = {
      "lobster-pet": true,
      [`lobster-pet--${scene.mode}`]: true,
      [`lobster-pet--palette-${scene.look.palette.id}`]: true,
      "lobster-pet--twin": twin,
      "lobster-pet--party": look.accessory === "party",
      "lobster-pet--shiny": scene.look.shiny,
      "lobster-pet--elder": scene.elder,
      "lobster-pet--away": scene.presence === "leaving",
      "lobster-pet--entering": scene.entering,
      [`lobster-pet--enter-${scene.entrance}`]: scene.entering && scene.entrance !== "walk",
      "lobster-pet--grumpy": scene.grumpy,
      "lobster-pet--vigil": scene.vigil,
      [`lobster-pet--act-${scene.act}`]: scene.act !== null,
    };
    const point = lobsterLanePoint(lane, scene.spotPct);
    if (twin) {
      point.x = Math.max(lane.start, Math.min(lane.end, point.x - scene.facing * 28));
    }
    const scale = twin ? scene.look.scale * 0.55 : scene.look.scale;
    const place = `;--lob-x:${point.x}px;--lob-y:${point.y}px${twin ? ";--lob-act-delay:0.18s" : ""}`;
    const honorific = lobsterHonorific(scene.familiarityVisits);
    const baseName = scene.nameOverride ?? lobsterPetName(scene.look, scene.seed);
    const titled = honorific ? `${honorific} ${baseName}` : baseName;
    const name = scene.look.shiny ? `✦ ${titled}` : titled;
    const bindle = scene.movingDay && !twin;
    const flavored = scene.flavor ? `${name} · ${scene.flavor}` : name;
    return {
      look,
      classes,
      style: lookAndPlace(scene.look, scale, scene.spotPct, scene.facing) + place,
      bindle,
      title: twin ? `${name} Jr.` : bindle ? `${name} · just moved in` : flavored,
    };
  });

  constructor() {
    const releases: (() => void)[] = [];
    inject(DestroyRef).onDestroy(() => releases.forEach((release) => release()));
    afterNextRender(() => {
      const figure = this.figure().nativeElement;
      if (!this.twin()) {
        this.scene().onSprite?.(figure);
      }
      // Not in the template: a pointer that only passes by must not start change detection. What a
      // touch really changes arrives with the next scene.
      releases.push(
        listen(figure, "pointerdown", (event) => {
          if (event.button === 2) {
            event.preventDefault();
          }
          this.scene().onPointerDown(event);
        }),
        listen(figure, "pointerup", (event) => this.scene().onPointerUp(event)),
        listen(figure, "pointercancel", () => this.scene().onPointerCancel()),
        listen(figure, "pointerleave", () => this.scene().onPointerCancel()),
        listen(figure, "contextmenu", (event) => this.scene().onContextMenu(event)),
      );
    });
  }
}

/**
 * Everything on the ledge of the composer: the lobster and its twin, a shed shell, a visitor that
 * crosses, and a bottle. It is decoration and hidden from assistive technology.
 */
@Component({
  selector: "openclaw-lobster-pet-scene",
  imports: [ArtDirective, LobsterDirective, LobsterSprite],
  template: `
    @let state = scene();
    @if (state?.scene?.top) {
      @if (shell(); as style) {
        <div class="lobster-pet lobster-pet--shell" [style]="style" aria-hidden="true">
          <div class="lobster-pet__body">
            <svg [appLobster]="state.look" shell></svg>
          </div>
        </div>
      }
      @if (bottle(); as view) {
        <div
          class="lobster-bottle"
          [class.lobster-bottle--open]="view.opened"
          [style.--lob-x.px]="view.x"
          [title]="view.opened ? view.fortune : 'a message in a bottle'"
          aria-hidden="true"
          (pointerdown)="state.onBottleOpen()"
          [appArt]="view.art"
        ></div>
      }
      @if (state.residentEnabled && state.presence !== "out") {
        <div appLobsterSprite [scene]="state"></div>
        @if (state.twinPlanned) {
          <div appLobsterSprite [twin]="true" [scene]="state"></div>
        }
      }
      @if (visitor(); as view) {
        <div [class]="view.classes" [style]="view.style" aria-hidden="true" [title]="view.title">
          @if (view.pluginArtwork) {
            <div class="lobster-pet__body">
              @if (artwork.value(); as source) {
                <img class="lobster-pet__svg" alt="" [src]="source" />
              }
            </div>
          } @else if (view.stranger; as look) {
            <div class="lobster-pet__body"><svg [appLobster]="look" standalone></svg></div>
          } @else {
            <div class="lobster-pet__body" [appArt]="view.art"></div>
          }
        </div>
      }
    }
  `,
  styles: `
    openclaw-lobster-pet-scene {
      display: contents;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LobsterPetScene {
  readonly scene = input.required<LobsterPetSceneState | null>();

  /** On the floor there may be no room any more, because the controls of the composer grew. */
  private hasLane(scene: LobsterPetSceneState, anchor: "top" | "floor"): boolean {
    return anchor === "top" || (scene.floorEnabled && scene.scene.floor !== null);
  }

  protected readonly shell = computed(() => {
    const scene = this.scene();
    if (
      !scene?.residentEnabled ||
      !scene.shellVisible ||
      !scene.visitsEnabled ||
      scene.dismissed ||
      !this.hasLane(scene, scene.shellAnchor)
    ) {
      return undefined;
    }
    const { x, y } = lobsterLanePoint(scene.scene[scene.shellAnchor], scene.shellSpotPct);
    const style = lookAndPlace(scene.look, scene.shellScale, scene.shellSpotPct, scene.facing);
    return `${style};--lob-x:${x}px;--lob-y:${y}px`;
  });

  protected readonly bottle = computed(() => {
    const scene = this.scene();
    if (!scene?.bottle || !scene.visitsEnabled || scene.dismissed) {
      return undefined;
    }
    const { opened, fortune, spotPct } = scene.bottle;
    const { x } = lobsterLanePoint(scene.scene.top, spotPct);
    return { opened, fortune, x, art: opened ? OPEN_BOTTLE : CLOSED_BOTTLE };
  });

  private readonly plugin = computed(() => {
    const scene = this.scene();
    return scene?.passer && !isThemeCritterId(scene.passer.kind)
      ? scene.critterArtwork?.[scene.passer.kind]
      : undefined;
  });
  private readonly stranger = computed(() => {
    const scene = this.scene();
    return scene?.passer?.kind === "stranger" && !this.plugin()
      ? strangerLook(scene.seed, scene.look.palette.id)
      : undefined;
  });
  protected readonly artwork = pluginThemeArtwork(() =>
    this.visitor() ? this.plugin()?.url : undefined,
  );

  protected readonly visitor = computed(() => {
    const scene = this.scene();
    const passer = scene?.passer;
    const plugin = this.plugin();
    const stranger = this.stranger();
    if (
      !passer ||
      !scene.visitsEnabled ||
      (stranger && !scene.residentEnabled) ||
      scene.dismissed ||
      !this.hasLane(scene, passer.anchor)
    ) {
      return undefined;
    }
    const { kind, direction } = passer;
    const { passage } = scene.scene;
    const hops = passer.hops && passage !== null;
    const lane = scene.scene[passer.anchor];
    const [start, end] = hops ? passage : [lane?.start ?? 0, lane?.end ?? 0];
    const [from, to] = direction === 1 ? [start, end] : [end, start];
    const classes = {
      "lobster-pet": true,
      "lobster-pet--passer": true,
      [stranger ? `lobster-pet--palette-${stranger.palette.id}` : `lobster-pet--${kind}`]: true,
      "lobster-pet--shiny": stranger?.shiny === true,
      "lobster-pet--passer-ltr": direction === 1,
      "lobster-pet--passer-rtl": direction === -1,
      "lobster-pet--passer-hop": hops,
    };
    const style = plugin
      ? `--lob-scale:1.8;--lob-w:1;--lob-h:1;--lob-face:${direction}`
      : stranger
        ? lookAndPlace(stranger, Math.min(stranger.scale, 2), 0, direction)
        : visitorStyle(kind, direction);
    return {
      classes,
      style: `${style};--lob-cross:${passer.crossMs}ms;--lob-cross-from:${from}px;--lob-cross-to:${to}px;--lob-y:${lane?.y ?? 0}px`,
      title: plugin?.title ?? VISITOR_TITLES.get(kind) ?? kind,
      pluginArtwork: plugin !== undefined,
      stranger,
      art: VISITORS.get(kind) ?? [],
    };
  });
}
