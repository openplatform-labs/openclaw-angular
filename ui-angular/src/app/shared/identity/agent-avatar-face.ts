import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { fnv1aUtf16 } from "@openclaw-src/shared/fnv1a.ts";

const HUES = [8, 32, 48, 82, 142, 174, 202, 232, 272, 322] as const;

/** The face of an agent without a picture. The same id always has the same face. */
@Component({
  selector: "svg[appAgentAvatarFace]",
  template: `
    @let look = face();
    <svg:circle cx="16" cy="16" r="16" [attr.fill]="look.background" />
    <svg:g [attr.fill]="look.ink" [attr.stroke]="look.ink" stroke-width="0" stroke-linecap="round">
      @switch (look.eyes) {
        @case (0) {
          <svg:circle cx="11" cy="13.5" r="1.6" />
          <svg:circle cx="21" cy="13.5" r="1.6" />
        }
        @case (1) {
          <svg:ellipse cx="11" cy="13" rx="1.5" ry="2" />
          <svg:ellipse cx="21" cy="13" rx="1.5" ry="2" />
        }
        @case (2) {
          <svg:path d="M9 14q2-3 4 0m6 0q2-3 4 0" fill="none" stroke-width="1.6" />
        }
        @default {
          <svg:rect x="6.5" y="9" width="19" height="9.5" rx="4.75" />
          <svg:g [attr.fill]="look.pale">
            <svg:rect x="10.5" y="12" width="2.5" height="3.5" rx="1.25" />
            <svg:rect x="19" y="12" width="2.5" height="3.5" rx="1.25" />
          </svg:g>
        }
      }
      @switch (look.mouth) {
        @case (0) {
          <svg:path d="M11.5 20q4.5 4.5 9 0" fill="none" stroke-width="1.6" />
        }
        @case (1) {
          <svg:path d="M11 19q5 1.5 10 0c-.5 4.5-3 6-5 6s-4.5-1.5-5-6Z" />
          <svg:path d="M13.5 23q2.5-2 5 0-2.5 2-5 0Z" [attr.fill]="look.pale" />
        }
        @case (2) {
          <svg:path d="M12 22q5 2 8-1" fill="none" stroke-width="1.6" />
        }
        @default {
          <svg:path d="M13.5 22.5h5" fill="none" stroke-width="1.6" />
        }
      }
    </svg:g>
  `,
  host: {
    class: "identity-avatar__agent-face",
    viewBox: "0 0 32 32",
    width: "100%",
    height: "100%",
    "aria-hidden": "true",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentAvatarFace {
  readonly agentId = input.required<string>({ alias: "appAgentAvatarFace" });

  protected readonly face = computed(() => {
    const seed = fnv1aUtf16(this.agentId());
    const hue = HUES[seed % HUES.length];
    const eyes = Math.floor(seed / HUES.length);
    const mouth = Math.floor(eyes / 4);
    const pale = `hsl(${hue} 65% 90%)`;
    return {
      eyes: eyes % 4,
      mouth: mouth % 4,
      background: Math.floor(mouth / 4) % 2 === 1 ? pale : `hsl(${hue} 58% 62%)`,
      pale,
      ink: `hsl(${hue} 55% 18%)`,
    };
  });
}
