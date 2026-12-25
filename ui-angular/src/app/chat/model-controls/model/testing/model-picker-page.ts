import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
  type OnDestroy,
  type OnInit,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayEventFrame } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { onTestFinished, vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { createModelPicker, type ModelPicker } from "../model-picker";
import type { ModelRow, PickerRow } from "../model-picker-rows";
import type { ChatModelPickerOption, ModelPickerOptions } from "../model-picker-types";

/** Test support only. */
export function modelOption(
  provider: string,
  id: string,
  overrides: Partial<ChatModelPickerOption> = {},
): ChatModelPickerOption {
  return {
    provider,
    value: `${provider}/${id}`,
    commitValue: `${provider}/${id}`,
    label: id,
    isDefault: false,
    ...overrides,
  };
}

export function modelPickerOptions(
  overrides: Partial<ModelPickerOptions> = {},
): ModelPickerOptions {
  return {
    disabled: false,
    modelSelectionLocked: false,
    modelOptions: [],
    selectedModelValue: "fixture/current",
    sessionModelPinned: true,
    sessionKey: "main",
    triggerModelLabel: "Current",
    onModelSelect: vi.fn(async () => undefined),
    ...overrides,
  };
}

/** An application with a gateway whose requests and events a test controls. */
export function createPickerContext(
  request: RequestHandler = async () => undefined,
  overrides: Partial<ApplicationGatewaySnapshot> = {},
) {
  const fixture = createGatewayFixture({ client: gatewayClient(request), ...overrides });
  const listeners = new Set<(event: GatewayEventFrame) => void>();
  Object.assign(fixture.gateway, {
    subscribeEvents(listener: (event: GatewayEventFrame) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
  // SAFETY: the favorites read only the gateway and the selected agent.
  const context = {
    gateway: fixture.gateway,
    agentSelection: { state: { selectedId: null }, subscribe: () => () => undefined },
  } as unknown as ApplicationContext;
  return {
    ...fixture,
    context,
    publishEvent(event: string, payload: unknown) {
      for (const listener of [...listeners]) {
        listener({ type: "event", event, payload });
      }
    },
  };
}

export const operatorHello = (scopes: readonly string[] = ["operator.write"]) =>
  gatewayHello(["users.prefs.get", "users.prefs.set"], scopes);

/** jsdom has no layout, so the scroll container and the rows get a size here. */
export function installPickerLayout(): void {
  const size = (viewport: number, row: number) =>
    function (this: HTMLElement) {
      return this.matches("[data-viewport], [data-chat-model-window]")
        ? viewport
        : this.hasAttribute("data-index")
          ? row
          : 0;
    };
  const height = vi
    .spyOn(HTMLElement.prototype, "offsetHeight", "get")
    .mockImplementation(size(320, 32));
  const width = vi
    .spyOn(HTMLElement.prototype, "offsetWidth", "get")
    .mockImplementation(size(340, 340));
  onTestFinished(() => {
    height.mockRestore();
    width.mockRestore();
  });
}

@Directive({ selector: "[pickerRow]" })
class PickerRowRef implements OnInit, OnDestroy {
  readonly key = input.required<string>({ alias: "pickerRow" });
  readonly picker = input.required<ModelPicker>();
  readonly #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #release?: () => void;

  ngOnInit() {
    this.#release = this.picker().registerRow(this.key(), this.#element.nativeElement);
  }

  ngOnDestroy() {
    this.#release?.();
  }
}

@Component({
  imports: [PickerRowRef],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button #trigger type="button" (click)="picker.setOpen(!picker.open())">
      {{ picker.trigger().label }}
    </button>
    @if (picker.mounted()) {
      <details #surface [open]="picker.open()" (keydown)="picker.keydown($event)">
        @if (picker.search.shown()) {
          <input
            #field
            type="search"
            [value]="picker.search.query()"
            [attr.aria-activedescendant]="picker.search.activeDescendant()"
            (input)="picker.search.setQuery(field.value)"
            (keydown)="picker.search.keydown($event)"
          />
        }
        @if (picker.rail(); as rail) {
          @for (tab of rail.tabs(); track tab.id) {
            <button
              type="button"
              role="tab"
              [attr.data-tab]="tab.id"
              (click)="rail.select(tab.id)"
              (keydown)="rail.keydown(tab.id, $event)"
            >
              {{ tab.label }}
            </button>
          }
        }
        <div #viewport data-viewport>
          @for (section of picker.sections(); track section.id) {
            <section [attr.data-section]="section.id">
              @for (list of section.lists; track list.id) {
                <div role="listbox" [id]="list.id" [attr.aria-label]="list.label">
                  @for (row of list.rows; track row.key) {
                    <div [attr.data-index]="row.place?.index">
                      <div
                        role="option"
                        tabindex="0"
                        [picker]="picker"
                        [pickerRow]="row.key"
                        [id]="row.id"
                        [attr.data-key]="row.key"
                        (click)="row.select($event)"
                        (keydown)="row.kind === 'model' && row.keydown($event)"
                      >
                        {{ row.label }}
                        @if (row.kind === "model" && row.favorite; as favorite) {
                          <button
                            type="button"
                            [attr.data-star]="row.entry.value"
                            [disabled]="favorite.disabled"
                            (click)="favorite.toggle($event)"
                          ></button>
                        }
                      </div>
                    </div>
                  }
                </div>
              }
              @if (section.moreToggle; as more) {
                <button type="button" data-more (click)="more.expand($event)">
                  {{ more.label }}
                </button>
              }
            </section>
          }
        </div>
      </details>
    }
  `,
})
class ModelPickerPage {
  readonly options = input.required<ModelPickerOptions>();
  readonly trigger = viewChild.required<ElementRef<HTMLElement>>("trigger");
  readonly surface = viewChild<ElementRef<HTMLElement>>("surface");
  readonly viewport = viewChild<ElementRef<HTMLDivElement>>("viewport");
  readonly picker = createModelPicker(this.options, {
    trigger: () => this.trigger().nativeElement,
    surface: () => this.surface()?.nativeElement,
    viewport: () => this.viewport()?.nativeElement,
  });
  readonly field = viewChild<ElementRef<HTMLInputElement>>("field");
}

/** Test support only. A picker with as much of a view as its behavior needs. */
export async function createModelPickerPage(
  overrides: Partial<ModelPickerOptions> = {},
  application = createPickerContext(),
) {
  installPickerLayout();
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: application.context }],
  });
  const options = signal(modelPickerOptions({ open: true, ...overrides }));
  const fixture = TestBed.createComponent(ModelPickerPage);
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  const { componentInstance: page } = fixture;
  let release: (() => void) | undefined;
  const settle = async () => {
    fixture.componentRef.setInput("options", options());
    await fixture.whenStable();
    const field = page.field()?.nativeElement;
    if (field && !release) {
      release = page.picker.search.register(field);
    }
    await Promise.resolve();
    await fixture.whenStable();
  };
  await settle();
  onTestFinished(() => {
    release?.();
    fixture.destroy();
    root.remove();
  });
  const rows = (): PickerRow[] =>
    page.picker.sections().flatMap((section) => section.lists.flatMap((list) => list.rows));
  const models = () => rows().filter((row): row is ModelRow => row.kind === "model");
  return {
    picker: page.picker,
    root,
    settle,
    rows,
    models,
    values: () => models().map((row) => row.entry.value),
    model: (value: string, runtime?: string) =>
      models().find(
        (row) =>
          row.entry.value === value &&
          (runtime === undefined || row.entry.agentRuntime === runtime),
      ),
    section: (id: string) => page.picker.sections().find((section) => section.id === id),
    tabs: () => page.picker.rail()?.tabs() ?? [],
    async selectTab(id: string) {
      page.picker.rail()?.select(id);
      await settle();
    },
    element: (selector: string) => root.querySelector<HTMLElement>(selector),
    field: () => page.field()?.nativeElement,
    async update(patch: Partial<ModelPickerOptions>) {
      options.update((current) => ({ ...current, ...patch }));
      await settle();
    },
    async search(query: string) {
      page.picker.search.setQuery(query);
      await settle();
    },
    async press(target: HTMLElement | undefined | null, key: string, init: KeyboardEventInit = {}) {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
      target?.dispatchEvent(event);
      await settle();
      return event;
    },
    async click(selector: string, detail = 1) {
      root
        .querySelector<HTMLElement>(selector)
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail }));
      await settle();
    },
  };
}
