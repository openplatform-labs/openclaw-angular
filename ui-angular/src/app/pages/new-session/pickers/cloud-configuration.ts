import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import {
  machineShapeText,
  type CloudChoiceMenuItemsOptions,
} from "@ui/pages/new-session/cloud-target.ts";
import {
  defaultCloudMachine,
  defaultCloudOs,
  type DraftCloudProfile,
} from "@ui/pages/new-session/discovery.ts";
import { MenuHeading } from "../../../shared/floating/menu-heading";
import { SessionMenuItem, type SessionMenuItemData } from "./session-menu-item";

registerEnglishCatalog(registerNewSessionSetupEnglish);

type Choice = CloudChoiceMenuItemsOptions["choices"][number];
type Group = {
  readonly kind: CloudChoiceMenuItemsOptions["kind"];
  readonly label: string;
  /** The only choice is shown as text. */
  readonly fixed: {
    readonly value: string;
    readonly label: string;
    readonly shape?: string;
  } | null;
  readonly items: readonly SessionMenuItemData[];
};

/** The operating system and the size of a cloud machine. */
@Component({
  selector: "app-cloud-configuration",
  imports: [MenuHeading, SessionMenuItem],
  template: `
    <section class="new-session-page__cloud-configuration" [attr.aria-label]="profile().id">
      @for (group of groups(); track group.kind) {
        <app-menu-heading class="new-session-page__environment-heading" [label]="group.label" />
        <div
          class="new-session-page__cloud-choice-list"
          role="group"
          [attr.aria-label]="group.label"
        >
          @if (group.fixed; as fixed) {
            <span class="new-session-page__fixed-{{ group.kind }}" [attr.data-value]="fixed.value">
              <span>{{ fixed.label }}</span>
              @if (fixed.shape; as shape) {
                <span>{{ shape }}</span>
              }
            </span>
          }
          @for (item of group.items; track item.value) {
            <app-session-menu-item [item]="item" [submitting]="submitting()" />
          }
        </div>
      }
    </section>
  `,
  styleUrl: "./styles/cloud.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CloudConfiguration {
  readonly profile = input.required<DraftCloudProfile>();
  readonly machines = input.required<readonly Choice[]>();
  /** Nothing is chosen yet: the defaults are marked. */
  readonly suggested = input(false, { transform: booleanAttribute });
  readonly selectedOs = input("");
  readonly selectedMachine = input("");
  readonly submitting = input(false, { transform: booleanAttribute });
  readonly selectOs = output<string>();
  readonly selectMachine = output<string>();

  protected readonly groups = computed((): readonly Group[] => {
    const profile = this.profile();
    const suggested = this.suggested();
    return [
      this.group({
        kind: "os",
        label: t("newSession.operatingSystem"),
        choices: profile.operatingSystems?.filter((os) => !os.disabledReason) ?? [],
        selectedId: this.selectedOs(),
        suggestedId: suggested ? defaultCloudOs(profile) : undefined,
        choose: (id) => this.selectOs.emit(id),
      }),
      this.group({
        kind: "machine",
        label: t("newSession.machine"),
        choices: this.machines(),
        selectedId: this.selectedMachine(),
        suggestedId: suggested ? defaultCloudMachine(profile, this.selectedOs())?.id : undefined,
        choose: (id) => this.selectMachine.emit(id),
      }),
    ].filter((group) => group.fixed !== null || group.items.length > 0);
  });

  private group(options: {
    readonly kind: Group["kind"];
    readonly label: string;
    readonly choices: readonly Choice[];
    readonly selectedId: string;
    readonly suggestedId: string | undefined;
    readonly choose: (id: string) => void;
  }): Group {
    const { choices, kind, label, selectedId, suggestedId } = options;
    const [only] = choices;
    if (only && choices.length === 1) {
      const shape = kind === "machine" ? machineShapeText(only) : undefined;
      return {
        kind,
        label,
        fixed: { value: `${kind}:${only.id}`, label: only.label, shape },
        items: [],
      };
    }
    return {
      kind,
      label,
      fixed: null,
      items: choices.map((choice) => ({
        suggested: suggestedId === choice.id,
        value: `${kind}:${choice.id}`,
        label: choice.label,
        ...(kind === "machine"
          ? { sub: machineShapeText(choice) }
          : {
              description: choice.disabledReason,
              disabled: Boolean(choice.disabledReason),
              title: choice.disabledReason,
            }),
        checked: selectedId === choice.id || (!selectedId && suggestedId === choice.id),
        keepOpen: true,
        onSelect: () => options.choose(choice.id),
      })),
    };
  }
}
