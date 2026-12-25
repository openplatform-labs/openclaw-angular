# Using Carbon in ui-angular

How to write it. Which component to choose, and the known problems of each one: `ui-style-policy.md` and `carbon-components.md`. Working examples: `src/gallery/foundation.ts`.

## Elements

`src/app/shared/carbon/elements/<folder>.ts` has one Angular directive for each `cds-*` element. Import the directive, use the tag:

```ts
import { CdsButton } from "../../shared/carbon/elements/button";
import { CdsTextInput } from "../../shared/carbon/elements/text-input";

@Component({
  imports: [CdsButton, CdsTextInput, TranslatePipe],
  template: `
    <cds-text-input [label]="'x.name' | t" [(value)]="name" [invalid]="tooShort()" />
    <cds-button size="md" [disabled]="busy()" (click)="save()">{{ "x.save" | t }}</cds-button>
  `,
})
```

- **Loading:** the import registers only that Carbon folder. Import it from code that is itself loaded on demand (a route, a dialog, `@defer`), never from the shell. Do not import `@carbon/web-components/es/index.js`.
- **Properties:** use the camelCase property (`helperText`, not `helper-text`). The build fails on wrong values, unknown `[properties]`, unknown `(events)` and tags without an import. It cannot see an unknown attribute without brackets, such as `tooltiptext="Add"`: `node src/app/shared/carbon/check-templates.mjs` finds those, and `screenshots.mjs` runs it for your section. Do not add `CUSTOM_ELEMENTS_SCHEMA`; it switches the checks off.
- **Booleans:** `disabled` or `[disabled]="busy()"`. `disabled="false"` fails the build. To turn off one that is on by default, bind it: `[open]="false"`.
- **Slots:** plain HTML, for example `<svg slot="icon" …>`. Slot and event names are in the comment above each directive.
- **References:** `#field` has the element's type, so `field.focus()` and `field.value` are checked.
- **Addresses:** our directives sanitize `href` as Angular does for an `<a>`. An address that you set on the element yourself is not checked.
- **Own events on a `cds-*` tag:** an event of your own (from a directive that dispatches DOM events) must be declared in `HTMLElementEventMap`, or the build refuses it. Outputs of a directive need nothing.

The files are generated. After a Carbon update run `node src/app/shared/carbon/generate.mjs` and read the diff. `--check` fails when they are out of date. Two-way bindings, event details, lists with options and corrected types are tables at the top of the script.

## Values and events

| Kind                                         | Elements                                                                                                                                                               |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[(value)]`                                  | text-input, textarea, password-input, number-input, search, select, dropdown, combo-box, multi-select, date-picker, slider, tabs, content-switcher, radio-button-group |
| `[(checked)]`, `[(toggled)]`, `[(selected)]` | checkbox; toggle; selectable-tag, selectable-tile (mouse only)                                                                                                         |
| `[(open)]`, `[(expanded)]`                   | modal, side-panel, popover, notifications, accordion-item; expandable-tile                                                                                             |
| `[(page)]`, `[(pageSize)]`                   | pagination                                                                                                                                                             |

They take a signal: `[(value)]="name"`. With signal forms, bind the field's value: `[(value)]="form.name().value"`, and use `(focusout)` for "touched". Other `cds-*` events bind by name with a typed `$event.detail`; it is `unknown` where the script has no entry yet. `(keydown.enter)` and the like give a `KeyboardEvent`.

Options may arrive later than the value, change, move or go: the list then selects again, so `[(value)]` on the list is all you need. An empty value works in a select: `<cds-select-item value="" label="Default">`. Dates are `"2026-12-10"`, a range is `"2026-12-10/2026-12-12"`. Changing the page size also sets `page` to 1.

Four traps:

1. **Refusing an event.** Only events named `-being…` can be refused. Angular calls `preventDefault()` when a handler returns `false`, so `busy() && $event.preventDefault()` refuses every time. Write `busy() ? $event.preventDefault() : null`.
2. **Refusing a value.** Angular writes a property only when the bound value changes. If a handler keeps the old value, the element still shows the new one: set it back on the element.
3. **Bubbling.** `cds-*` events also arrive from nested elements of the same kind. The two-way bindings read their own element. In your own handler compare `$event.target`.
4. **Too early.** Some elements send their event before they change `value` (search, date picker). Read `$event.detail` or your signal, not `element.value`.

A native `<form>` receives the values, but `cds-button type="submit"` and Enter in a field do not submit it: handle both in the owner. A modal needs an `aria-label`; it focuses `data-modal-primary-focus`, closes with `data-modal-close` and returns focus. An icon-only button needs `tooltipText`, which is also its accessible name.

## Icons

```html
<svg [appIcon]="add"></svg> <svg [appIcon]="icons.pencil" [iconLabel]="'x.edited' | t"></svg>
```

`IconDirective` (`shared/carbon/icon.directive.ts`) draws a Carbon icon (`import add from "@carbon/icons/es/add/16.js"`, one file for each) or an original one (`iconData` from `@ui/components/icon-data.ts`; the whole set is about 60 kB, so use it only where the original icon matters). Without a label an icon is hidden from screen readers.

## Colours, type and spacing

- The theme store sets the theme on `<html>`. Claw, the default, is Carbon **Gray 100** in dark and **Gray 10** in light. Other palettes change the original variables, and the Carbon tokens follow.
- Text in the accent colour uses `--link`. `--accent` is for surfaces and lines: in some palettes, and with an own accent colour, it is below 3:1 as text.
- A native `<button>` needs a background of its own. The browser's grey does not follow the theme.
- In layouts from the original use its variables (`--bg-elevated`, `--text`, `--border`, `--space-3`): `src/styles/_bridge.scss`. In new layouts use Carbon's (`--cds-layer-01`, `--cds-text-primary`). Never write a colour.
- For a zone in another theme: `@use "styles/carbon"; @media (forced-colors: none) { .zone { @include carbon.theme("g90"); } }`. Inside it use only `--cds-*`: the original variables keep the colours of the page.
- Restyle an element only with tokens, attributes, slots and `::part()`. If that is not enough, policy option 3 applies.
- Carbon elements draw their own focus ring. All others get one from `src/styles/_base.scss`. Both use `--ring`, which has 3:1 on every surface in every built-in theme.

## Content security policy

The gateway sends `script-src 'self'` and `base-uri 'none'`. Carbon works with it: its styles are constructed style sheets. No inline scripts, no inline event handlers, no fonts or icons from a CDN.

## Tests and gallery

- In a spec call `prepareJsdomForCarbon()` (`shared/carbon/testing/jsdom.ts`) first. Read inside an element after `await element.updateComplete`.
- Show every state in your file in `src/gallery/sections`, each in a `<gallery-state label="Busy">`. Then take pictures, and look at them:

```sh
node src/gallery/screenshots.mjs ui <output folder> [--theme rose] [--click "cds-button"] [--label menu] [--forced-colors]
```

It builds the gallery with only that section, serves it with the gateway's headers and fails on console errors, blocked requests, sideways scrolling and unknown attributes. Each option is part of the file name; give every click its own `--label`. `--site <folder>` keeps the build and makes a new one when your files have changed. `ng run openclaw-control-ui-angular:gallery` builds all sections.
