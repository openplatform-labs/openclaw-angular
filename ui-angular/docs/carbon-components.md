# Carbon v12 component map

Which Carbon element each shared component uses, and why. Search by original file name (`solid/menu.tsx`), by element (`cds-menu`) or by problem ID (`P-menu`).

- Installed: `@carbon/web-components` 3.0.0-beta.12, `@carbon/styles` 2.0.0-beta.10, `@carbon/icons` 12.0.0-beta.0. Checked 2026-12-25.
- Options 1, 2 and 3 are the ones in `ui-style-policy.md`. **1** = Carbon element. **2** = Carbon pieces in our layout. **3** = original structure and styles, coloured by Carbon tokens. **-** = no visible element.
- Paths are under `ui/src/components/` unless they start with `app/` or `lib/`.
- Evidence marks: **[B]** seen in headless Chromium with the installed package, plain HTML, no Angular. **[A]** seen there through our Angular directives, zoneless, with the gateway's security headers. **[C]** read from the installed code or manifest, not run. **[M]** Carbon MCP guidance, which describes v11.
- Import path: `@carbon/web-components/es/components/<folder>/index.js`. Folder names differ from tags at times: `toggle-tip`, `resizer`, `notification`.
- A `P-` ID points to "Known problems by element". A `B` number points to "Blockers".

## Rules for every Carbon control

| Topic | Rule | Evidence |
| --- | --- | --- |
| Refused changes | Controls change themselves before the owner answers. Write the owner's value back after a refusal. Works for `cds-toggle`, `cds-select`, `cds-radio-button-group`. | [B] |
| Cancelable events | `preventDefault()` keeps the old state: `cds-tabs-beingselected` [B], `cds-accordion-item-beingtoggled` [B], `cds-modal-beingclosed` [B], `cds-dialog-beingclosed` [B], `cds-content-switcher-beingselected`, `cds-dropdown-beingselected`, `cds-dropdown-beingtoggled`, `cds-popover-beingclosed`, `cds-notification-beingclosed`, `cds-tab-beingclosed`, `cds-dismissible-tag-beingclosed`, `cds-tag-beingclosed`, `cds-selectable-tag-beingselected` [C] | [B] [C] |
| Not cancelable | `cds-toggle-changed`, `cds-checkbox-changed`, `cds-radio-button-group-changed`, `cds-select-selected`, tile events. The manifest names `cds-selectable-tag-beforeselected`, but the code never sends it: the name is `-beingselected`. | [C] |
| Options that arrive later | Plain Carbon applies `value` when it changes, not when options arrive. The directives of select, dropdown, combo box, multi-select, radio group, tabs and content switcher correct that: options may come late, change, move or go, and late tabs can be reached with Tab. [A] Use `[(value)]` alone; do not bind `selected` or `checked` on the options as well. | [A] |
| Booleans that default to true | Bind the property, not the attribute: `[open]`, `[hasFocus]`, `[closeOnEscape]`, `[closeOnActivation]`. Exception: `autoalign="false"` as an attribute works. | [C] [B] |
| ARIA on the host | `aria-expanded`, `aria-haspopup`, `aria-pressed`, `aria-label` on `cds-button` and `aria-label` on `cds-icon-button` do not reach the inner button. `aria-describedby`, `spellcheck`, `autocapitalize`, `inputmode`, `data-1p-ignore` on `cds-text-input` do not reach the inner input. | [B] |
| ARIA ids | Ids do not cross a shadow root. A light-DOM id cannot label or describe something inside a Carbon element. | [B] |
| Forms | Clicking `cds-button type="submit"` and Enter inside `cds-text-input` do not submit a light-DOM `<form>`. Handle `(click)` and Enter in the owner. | [B] |
| IME | No Carbon element checks `isComposing`. Escape during composition clears `cds-search` and closes `cds-modal`. Stop the key in a capture listener on the host. | [B] |
| Escape and stacking | See B5. | [B] |
| English defaults | Pass translated text for every label attribute. The ones we know: see "English defaults to translate". | [C] [B] |
| Value accessors | There is none for Angular forms. Bind property and event. | [C] |
| Colours of slotted content | `cds-dropdown` clones the selected option into its shadow root, so component-scoped styles are lost on the clone. | [C] |

## v11 to v12 differences found

| Topic | v11 (MCP) | v12 beta.12 (installed) | Evidence |
| --- | --- | --- | --- |
| Feature flags | v12 behaviour is opt-in | `enable-v12-release` is on, and it turns on every `enable-v12-*` flag and `enable-focus-wrap-without-sentinels`. Still opt-in: `enable-dialog-element`, `enable-tile-contrast`, `enable-treeview-controllable`, `enable-enhanced-file-uploader`, `enable-presence`, `enable-css-grid`. | [B] for the release, overflow menu, autoalign, floating styles, tile, focus wrap, dialog and tile contrast flags, [C] for the rest; `es/packages/feature-flags/es/index.js` |
| Overflow menu | `cds-overflow-menu-body` and `cds-overflow-menu-item` | Needs a direct `cds-menu` child with `cds-menu-item`. The old children do not open. | [B] |
| Auto alignment | Off unless `autoalign` is set | On for popover, tooltip, toggletip, dropdown family, truncated text. Read once at connect. | [C] `globals/mixins/auto-align.js` |
| Carets | Popover and toggletip show one | None on popover, tooltip and toggletip | [C] |
| Tiles | Icons behind flags | Default icons and radio icons are on | [B] flags |
| Close button sizes | Modal `lg`, side panel `sm` | Both `md` | [C] |
| Progress bar | Fill uses `transform: scaleX` | Fill sets `inline-size` | [C] |
| Number input | Divider between steppers | No divider | [C] |
| Form controls | `formdata` event | `ElementInternals` through `globals/mixins/form-associated.js` | [C] |
| AI slot | `slug` | `ai-label`; `slug` still ships | [C] |
| Dialog | `cds-dialog` is a preview | `cds-dialog` ships beside `cds-modal`: native `<dialog>` in the top layer | [M] [B] |
| Page header | `c4p-page-header` from Carbon for IBM Products | `cds-page-header` in core. Side panel, tearsheet, options tile, user avatar, truncated text and edit in place are in core too; their v11 names were not looked up. | [M] [C] manifest |
| Read-only attribute names | not checked | `readonly` on `cds-radio-button-group` and `cds-select`, `read-only` on `cds-toggle` and `cds-edit-in-place`. `read-only` on the radio group did nothing and gave no warning. | [B] radio group and toggle, [C] the others |

## Blockers

| ID | What the original needs | Why Carbon cannot do it | Affects |
| --- | --- | --- | --- |
| B1 | Menu rows with form controls, search field, details, custom content, links | `cds-menu-item` renders only `label`, `shortcut`, `render-icon`, `submenu`. No default slot, no `href`. [C] The MCP says to use a popover for complex inputs. [M] | `solid/menu.tsx` and everything built on it |
| B2 | Menus and lists that become a phone sheet with swipe and grabber | No sheet presentation on `cds-menu`, `cds-dropdown`, `cds-combo-box`, `cds-multi-select`. [C] The MCP suggests a native select on phones, which has no search, groups with counts or artwork. [M] | `solid/phone-sheet.tsx`, `select-picker-*`, `agent-select.tsx` |
| B3 | Lists of up to 500 rows, windowed over 100, with groups, counts and artwork | Dropdown items must all be in the DOM, so windowing is impossible. [C] Speed alone is not the reason: 500 text-only items mounted in 22 ms and opened in 14 ms in one run. [B] The missing groups, artwork, typeahead, Home and End are. | `select-picker-window.tsx`, `solid/model-picker.tsx` |
| B4 | Overlays that escape a clipped or transformed parent | Dropdown and popover use fixed position, not the top layer. A parent with `overflow: hidden` plus `transform`, or with `contain: layout paint`, hides the list. A parent with only `overflow: hidden` is fine. [B] | Docks, panels, sidebar rows, and rows with `content-visibility: auto`, which implies paint containment |
| B5 | One Escape closes only the top layer | `cds-modal`, `cds-dialog` and `cds-side-panel` listen on `document` and ignore `defaultPrevented`. One Escape closed two stacked modals [B], a popover and its modal [B]. Escape while an icon button showed its tooltip left the modal open. [B] If a Carbon dialog is used, cancel its `-beingclosed` event unless the overlay registry says it is on top. | All dialogs and overlays |
| B6 | Menus whose items change while open | Any change of slotted items moves focus to the first item. [B] | `automation-row-menu.tsx`, session menus |
| B7 | Icon buttons with `aria-pressed`, `aria-expanded`, `aria-busy` | Not forwarded, see "ARIA on the host". [B] `cds-button` has no busy state. [C] | `solid/icon-button.tsx`, `solid/menu-trigger.tsx`, `solid/panel-icon-button.tsx` |
| B8 | Dialog variants: fullscreen, drawer, floating drawer, palette, mobile edge to edge, own width, own focus target on return | `cds-modal` has four widths (482, 602, 842, 962 px in a 1000 px window [B]) and no `inert` on the page behind [B]. `cds-dialog` has no size attribute (768 px [B]) and no accessible name from `cds-dialog-title` [B]. | `modal-dialog.tsx` and all dialogs |
| B9 | Buttons inside sanitised markdown | The sanitizer works on HTML strings with known tags, and the reused code finds its own buttons by class and `data-` attribute. Do not widen the allowed tags for `cds-*`. | `markdown-code-blocks.ts`, `markdown-tables.ts`, `markdown-mermaid.tsx` |
| B10 | Password manager opt-out, reveal owned by the page, masked text overlay | Attributes are not forwarded [B]; `cds-password-input` keeps the reveal state to itself and fires no event [C]; its field has no accessible name [B]. | `sensitive-input.tsx`, `config-form.secret-field.tsx`, `SettingsSecretInput` |

## Component map

### S05 shared/ui

| Original | Features and states that matter | Carbon element or composition | Option and reason | v11 to v12 |
| --- | --- | --- | --- | --- |
| `solid/icon.tsx` | Own glyph data, `filled`, gradient ids, mask variant, `role=img` when labelled | Original SVG renderer. Inside Carbon controls put it in `slot="icon"`. | 3: glyph names are product data; `@carbon/icons` has no equal set. Icons that Carbon elements draw themselves stay. | - |
| `solid/icon-button.tsx` | 28/32/36 px, `pressed`, `busy`, tooltip or none, `aria-expanded`, `data-*` | One Angular component. Plain command: `cds-icon-button kind="ghost"` with `slot="tooltip-content"`. With `pressed`, `expanded`, `haspopup`, `controls` or `busy`: native `<button>` with Carbon ghost-button tokens. | 2: B7 for the stateful form. P-icon-button for the name. Carbon has 24, 32 and 40 px, not 28 and 36. | - |
| `solid/refresh-button.tsx` | Icon button with busy | `solid/icon-button` replacement with `busy` | 2: B7, no busy state on `cds-button` | - |
| `solid/copy-button.tsx` | idle, copied, failed; status region; text or bare | Icon button replacement with own icon and live region | 2: P-copy, Carbon always reports success | - |
| `copy-button-state.ts` | State only | Import | - | - |
| `solid/switch.tsx` | `pending`, `saving` (focusable, refuses), refused change, Enter, Space, left and right arrows in RTL | `cds-toggle`: `saving` = `read-only` plus `aria-busy` on the row, `pending` = skeleton, arrows in a host `keydown` listener. `hidelabel` keeps the name. [B] Decorative `SwitchIndicator`: original CSS. | 1 | - |
| `solid/checkbox.tsx` | Checked, indeterminate, disabled | `cds-checkbox` with label in the default slot or `label-text` | 1. `invalid` sets no `aria-invalid`; show the error with `role=alert`. | - |
| `solid/radio.tsx` | Native radio, decorative `RadioMark` | `cds-radio-button-group` and `cds-radio-button`. `RadioMark`: original CSS. | 1. `[(value)]` on the group is enough. | `readonly` is the attribute |
| `solid/inline-alert.tsx` | danger, warning, info, success; title, action, dismiss, compact, role override, rich children | No action: `cds-inline-notification` with `slot="subtitle"`; a host `role` is kept. [B] With action or no live role: `cds-callout-notification` with `slot="action"` and body in the default slot; it takes no focus and removes any `role`. [B] | 2: two elements behind one component. Not `cds-actionable-notification`, see P-notification. | - |
| `solid/loading-state.tsx` | `role=status`, route, messages-only and composer shapes | Original layout, blocks styled with Carbon skeleton tokens or `cds-skeleton-text` and `cds-skeleton-placeholder` | 2 | - |
| `solid/loading-skeleton.tsx` | Custom shapes, boot composer adoption, connecting splash | Same as above; splash: `cds-loading` with `[active]="true"` and `description` | 2: boot markup exists before the elements are defined | - |
| `solid/tabs.tsx` | Roving focus, manual or auto activation, JSX labels, disabled, panel ids | `cds-tabs`, `cds-tab target="panelId"` (toggles `hidden` on the panel [B]), `selection-mode="manual"` works [B] | 1. Add `aria-label` to the panel yourself. Translate the assistive texts. | - |
| `solid/header-search.tsx` | Clear, Escape only when owned, IME guard, type anywhere to focus, combobox roles, own popover | Plain filter: `cds-search` in a wrapper that stops Escape in capture while composing or empty. Combobox form: native input with Carbon tokens. | 2: P-search | - |
| `solid/lazy-view-error.tsx` | Inline, stale, retry, details, modal form | `inline-alert` replacement, `cds-button`, native `<details>` for the error text | 2. `cds-full-page-error` only knows 403, 404 and custom artwork. | - |
| `config-error.tsx` | Raw error text in `<details>`, optional action | Same as above | 2 | - |
| `sensitive-input.tsx` | `*` mask per grapheme, reveal with `aria-pressed`, page owns the state | Native input and overlay with Carbon text-input tokens | 3: B10 | - |
| `solid/kbd.tsx` | Key hints, shown only when a keyboard is used | Original | 3: no Carbon element | - |
| `solid/middle-truncated.tsx` | Cut in the middle, RTL, graphemes | Original. Not `cds-truncated-text`, which cuts the end by lines. | 3: drops a feature | - |
| `solid/qr-code.tsx` | SVG QR code | Original. Needs `qrcode` 1.5.4, which ui-angular does not have yet. | 3: no Carbon element | - |
| `solid/stroke-icon.tsx` | Stroke SVG | Original | 3: see `solid/icon.tsx` | - |
| `theme-brand-icon.tsx`, `plugin-theme-artwork.tsx` | Brand and theme artwork | Original | 3: artwork | - |
| `solid/channel-icon.tsx`, `solid/channel-avatar.tsx` | Monogram gradient; authenticated image with fallback | Original | 3: P-user-avatar | - |
| `sparkline-tile.tsx` | SVG line, read-out on hover | Original SVG inside `cds-tile` or a plain box | 3 for the chart: Carbon Charts is not installed | - |
| `relative-time.tsx`, `elapsed-time.tsx` | Text that updates | Plain `<time>` or text | - | - |
| `solid/scroll-state.ts` | Sets `data-scrollable`, `data-at-start`, `data-at-end` | Directive | - | - |
| `app/shell-layout-owner.ts`, `app/shell-layout-traits-solid.tsx` | Layout traits as classes on the content area | Service and directive | - | - |

### S06 shared/dialogs

| Original | Features and states that matter | Carbon element or composition | Option and reason | v11 to v12 |
| --- | --- | --- | --- | --- |
| `modal-dialog.tsx`, `solid/modal-dialog.tsx` | Top layer, refused close, initial and return focus, guards, scroll lock, stacking, six variants, toasts move into it | Original native `<dialog>` shell on `core/dialogs`, Carbon tokens for surface, layer and type. Footer: `cds-button`. | 3: B5, B8 | `cds-dialog` is no longer a preview; still B5, B8 |
| `solid/dialog-header.tsx` | Title, description, actions, close with disabled state | Own heading with Carbon type tokens, icon button replacement for close | 2: the Carbon headers and close buttons belong to `cds-modal` and `cds-dialog`, which B5 and B8 rule out | Close button `md` |
| `confirm-dialog-view.tsx` | Text or function details, required check, skip check, third choice, danger, Cancel gets focus | Shell, `cds-checkbox`, `cds-button kind="danger"` and others | 2. The MCP allows three buttons and asks for danger on destructive actions. [M] | - |
| `confirm-dialog-loading.tsx` | Placeholder while the view loads | Shell, `cds-inline-loading status="active"` | 2: P-inline-loading | - |
| `input-dialog.tsx` | Submit, IME-safe Enter, saving, inline error, required or changed value | Shell, `cds-text-input`, `cds-button`. The owner handles Enter and click. | 2: see "Forms" and "IME" | - |
| `secret-reveal-dialog.tsx` | Close refused until acknowledged, copy, focus on acknowledge | Shell, copy button replacement, `cds-button` | 2 | - |
| `promise-modal-host.ts`, `confirm-dialog.ts`, `overlay-registry.ts` | Logic only | Angular dialog service; import the registry | - | - |
| `lib/toast-host.tsx` | Three lanes, stack of three, moves into an open dialog | Original host | 3: Carbon has no toast host or queue. [C] | - |
| `lib/toast-notice.tsx`, `lib/toast-view.tsx` | success, info, warning, error, progress, neutral; avatar; link or button; hold on hover, focus and touch; swipe; exit animation | Original structure with Carbon notification tokens | 3: P-notification: no progress or neutral kind, no action in `cds-toast-notification`, timeout does not pause | - |

### S07 shared/floating

| Original | Features and states that matter | Carbon element or composition | Option and reason | v11 to v12 |
| --- | --- | --- | --- | --- |
| `solid/menu.tsx` | Items, links, groups, checkbox, radio, details, custom rows, search, form controls, nested lazy menus, danger, focusable disabled items, refused select, RTL | Original menu runtime and markup, Carbon menu tokens | 3: B1, B2, B4, B6, P-menu | `cds-overflow-menu` now needs `cds-menu` |
| `app-sidebar-dropdown.tsx` | Menu at a point or beside a row, hover open, no focus on open | Same menu | 3: same | - |
| `solid/menu-heading.tsx` | Label with trailing slot | Same menu | 3: no heading slot in `cds-menu-item-group` | - |
| `solid/menu-navigation-error.tsx` | Alert with retry as a menu item | Same menu | 3: B1 | - |
| `menu-shortcut.tsx` | Key hint in a row | `kbd` replacement | 3: `shortcut` takes a plain string | - |
| `solid/menu-trigger.tsx`, `solid/menu-machine.ts`, `solid/overlay-control.ts` | Logic and attributes | Import or directive | - | - |
| `solid/popover.tsx` | Top layer, lazy body, own or external anchor, refused show and hide, parent chain | Original `popover="manual"` element, Carbon popover tokens, Carbon controls inside | 3: B4, B5; `cds-popover` takes no external anchor and gives no dialog role or name | No caret |
| `solid/tooltip.tsx`, `tooltip.ts` | 150 ms group delay, pinned by click, links inside, external anchor, `describe`, placement from data attribute | Original tooltip runtime, Carbon tooltip tokens. Icon buttons keep the tooltip of `cds-icon-button`. | 3: P-tooltip: text only, closes before focus reaches a link [B] | No caret, `autoalign` on |
| `portaled-hovercard.ts`, `portaled-hovercard-focus.ts` | Hover card in the top layer, safe triangle, Tab into card, Escape restores focus | Original | 3: Carbon has no hover card. The MCP separates tooltip (hover, text) from toggletip (click, controls). [M] | - |

### S08 shared/select

| Original | Features and states that matter | Carbon element or composition | Option and reason | v11 to v12 |
| --- | --- | --- | --- | --- |
| `select-picker-view.tsx`, `solid/select-picker.tsx`, `select-picker.ts` | Trigger with label, description, badge and art; groups with counts; search; typeahead; unknown value; submenu and sheet forms | Original picker, Carbon dropdown tokens | 3: B2, B3, P-dropdown | `autoalign` on |
| `select-picker-window.tsx` | Rows windowed over 100 with `@tanstack/virtual-core` | Original | 3: B3 | - |
| `select-picker-presentation.tsx` | Option layout, badge, split label | Original | 3: B3 | - |
| `select-picker-phone-sheet.tsx`, `solid/phone-sheet.tsx` | Bottom sheet, grabber, swipe, focus wrap | Original | 3: B2 | - |
| `solid/channel-picker.tsx` | Picker with channel icons | Picker | 3: B3 | - |
| `multi-select.tsx` | Chips, custom values, comma, Enter, Backspace, IME, excluded values | Original combobox. Chips: native, with Carbon tag tokens. | 3: P-multi-select; chips P-tag | - |
| `emoji-search-panel.tsx` | Search plus grid with arrow keys | Header-search replacement plus original grid | 3: no Carbon grid picker | - |
| `session-icon-picker-solid.tsx` | Colour swatches, emoji and glyph grids, custom entry, disabled reasons | Original grids; `cds-textarea` and `cds-button` in the custom entry page | 3: same | - |
| `session-icon-glyph-solid.tsx` | Mask or SVG glyph | Original | 3: see `solid/icon.tsx` | - |

### S09 shared/panel

| Original | Features and states that matter | Carbon element or composition | Option and reason | v11 to v12 |
| --- | --- | --- | --- | --- |
| `panel-tab-strip-solid.tsx` | Close, middle click, drag reorder, audio button, badge, groups, new tab, overflow fades | Original strip, Carbon tab tokens | 3: P-tabs: no reorder, no extra buttons in a tab | - |
| `resizable-divider.ts` | Ratio limits, pointer capture, Shift step, RTL, page owns the ratio | Original | 3: P-resizer | `cds-resizer-handle` |
| `dock-layout-solid.tsx` | Dock with divider | Original layout | 3: uses the divider | - |
| `solid/panel-empty-state.tsx` | Icon, heading, text, details, action | Own markup in the order of the MCP empty-state pattern, `cds-button` | 2: core has a pattern [M], no element [C] | - |
| `solid/panel-icon-button.tsx` | 28 px, pressed, busy | Icon button replacement | 2: B7 | - |
| `solid/panel-loading-skeleton.tsx` | Eleven shapes, compact, overlay | Original shapes with skeleton tokens | 2. The MCP: skeletons for containers and data, not for buttons or menus. [M] | - |
| `solid/panel-refresh-status.tsx` | Danger or stale warning | `inline-alert` replacement | 2 | - |
| `panel-refresh-status-state.ts`, `panel-toggle-contract.ts` | Logic only | Import | - | - |

### S10 shared/settings-kit

| Original | Features and states that matter | Carbon element or composition | Option and reason | v11 to v12 |
| --- | --- | --- | --- | --- |
| `solid/settings-ui.tsx` page, header, section, group, row, value, empty, unavailable | Anchors, stacked and nested rows, pending controls | Own layout with Carbon spacing, layer and type tokens | 2: `cds-contained-list-item` has no title, description and control columns | - |
| `solid/settings-ui.tsx` `ToggleRow` | Whole row toggles | Own row with `cds-toggle` | 2 | - |
| `solid/settings-ui.tsx` `Segmented` (radio form) | Refused change, saving, choose the same value again, disabled option, title | `cds-radio-button-group` horizontal, `readonly` in a read-only row (see P-radio), write back on refusal [B]. Choosing the same value fires `click`, not the change event. [B] | 2. Not `cds-content-switcher`: it uses `role=tab` [B] and is for views, not values [M]. | `readonly` attribute |
| `solid/settings-ui.tsx` `Segmented` (button form) | `aria-pressed` | Native buttons with Carbon tokens | 3: B7 | - |
| `solid/settings-ui.tsx` `NavRow` | Link or button row, modified clicks | Native `<a>` or `<button>` row | 3: `cds-contained-list-item clickable` renders a button only [B] | - |
| `solid/settings-ui.tsx` `Status` | Dot with six tones | Original dot | 3: `cds-icon-indicator` has no accent or muted kind | - |
| `solid/settings-ui.tsx` `SecretInput` | Page owns the reveal | `sensitive-input` replacement | 3: B10 | - |
| `solid/settings-ui.tsx` `DocsLink`, `LearnMoreLink`, `RetryAction` | Links and button | `cds-link`, `cds-button` | 1 | - |
| `solid/settings-select.tsx` | Native select, disabled options | `cds-select`, `cds-select-item`. Bind `value` and `selected`. | 1. The MCP prefers select in forms and on phones. [M] | - |
| `solid/settings-disclosure.tsx` sections | Title, description, anchors, page owns open | Native `<details>` with Carbon accordion tokens | 3: `lib/settings-target-arrival.ts` opens an `HTMLDetailsElement` and focuses its row, and the browser's own search opens it too | - |
| `solid/settings-disclosure.tsx` `SettingsDetailsRow` | Row plus chevron with `aria-expanded` | Own row, native button | 2: B7 | - |
| `solid/settings-section-help.tsx` | Question mark opens rich content | Popover replacement with a native trigger | 3: P-toggletip drops `aria-expanded` | No caret |
| `solid/settings-workspace.tsx` | Layout | Own layout | - | - |
| `solid/hub-page-header.tsx` | `h1`, subtitle, link, tabs, actions, wide | Own header with Carbon type tokens, `cds-link`, `cds-button` | 2: `cds-page-header` tracks scroll and collapse for its own layout; ours sits in the shell header | Core has `cds-page-header` |
| `solid/hub-tabs.tsx` | Page owns the tab, count, segmented, active tab shown on phones, focus kept across routes | `cds-tabs selection-mode="manual"`, cancel `cds-tabs-beingselected`. Segmented views: `cds-content-switcher`. | 2: focus and reveal stay in our code | - |
| `solid/floating-header-actions.tsx` | Portal into the shell header | Angular portal | - | - |
| `solid/catalog-discovery.tsx` | Search, filter chips, sections with View all | `cds-search` wrapper, `cds-link`. Chips: native buttons with Carbon tag tokens. | 2; chips 3: P-tag, pressed state is not exposed | - |
| `option-card.tsx` | Up to four cards, preselected, arrows only move, click submits, Skip | Original radio cards with Carbon tile tokens, `cds-button` for Skip | 3: P-tile | Radio icons on |

### S11 shared/lightbox

| Original | Features and states that matter | Carbon element or composition | Option and reason | v11 to v12 |
| --- | --- | --- | --- | --- |
| `image-lightbox.tsx`, `image-lightbox-view.tsx`, `image-lightbox-content.tsx` | Full screen, gallery, swipe, zoom, video, document, caption, download | Original viewer in the dialog shell, icon button replacements. Needs `@panzoom/panzoom` 4.6.2, which ui-angular does not have yet. | 3: no Carbon viewer, B8 | - |
| `image-lightbox-context.ts`, `image-lightbox-gallery.ts` | Logic only | Service | - | - |

### S12 shared/content

| Original | Features and states that matter | Carbon element or composition | Option and reason | v11 to v12 |
| --- | --- | --- | --- | --- |
| `file-preview-modal.tsx` | 1100 px dialog, file list or folder tree, search keeps focus while arrows move, chips, retry | Dialog shell, header-search replacement, original list and tree, `cds-button` | 3: B8, and a list driven from the search field | - |
| `file-preview-document.tsx` | Highlighted code or markdown | Original | 3: `cds-code-snippet` folds text after 15 rows behind Show more and brings the copy fault of P-copy | - |
| `markdown-code-blocks.ts`, `markdown-tables.ts`, `markdown-mermaid.tsx` | Copy, wrap, expand, JSON view, table dialog, diagram zoom | Original HTML-string buttons with Carbon tokens. Mermaid drawing already comes from `@openclaw/mermaid-renderer`. | 3: B9 | - |
| `solid/markdown-html.tsx`, `solid/sanitized-html.tsx`, `solid/highlighted-json.tsx` | Sanitised HTML hosts | Original | 3: B9 | - |
| `markdown.ts`, `markdown-dom-ref.ts`, `markdown-element-refs-solid.ts`, `markdown-live-loader.ts` | Logic only | Import | - | - |

### S13 shared/brand

| Original | Features and states that matter | Carbon element or composition | Option and reason | v11 to v12 |
| --- | --- | --- | --- | --- |
| `appearance-picker.tsx` | Icon and colour picker custom element used by plugins | Session icon picker replacement; keep the tag names | 3: see `session-icon-picker-solid.tsx` | - |
| `lobster-pet.tsx`, `lobster-pet-artwork.tsx`, `lobster-pet-look.tsx`, `lobster-pet-scene-view.tsx`, `lobster-pet-sprite.tsx`, `lobster-pet-sprites.tsx`, `lobster-pet-sprites-wild.tsx`, `lobster-hat-sprites.tsx` | SVG art and animation | Original | 3: artwork | - |
| `openclaw-mascot.tsx`, `theme-flair-artwork.tsx` | Canvas mascot, theme art | Original | 3: artwork | - |
| `lobster-pet-dismiss-menu.tsx` | Two actions at a point, focus restored | Shared menu | 3: `cds-menu x y` could show it, but P-menu fires every event twice | - |
| `working-phrase-solid.tsx` | Rotating text | Original text | - | - |
| `lobster-pet-identity.ts`, `lobster-pet-palettes.ts`, `lobster-pet-lore.ts` | Data | Import | - | - |

### S14 shared/identity

| Original | Features and states that matter | Carbon element or composition | Option and reason | v11 to v12 |
| --- | --- | --- | --- | --- |
| `agent-avatar-face.tsx`, `solid/agent-avatar.tsx` | Generated face, brand, hat | Original | 3: artwork | - |
| `solid/identity-avatar.tsx`, `solid/identity-avatar-image.tsx`, `solid/identity-avatar-view.ts` | Authenticated image states, text, face, hat, `role=img` | Original | 3: P-user-avatar | - |
| `solid/viewer-facepile.tsx` | Overlap, "+N" tooltip, profile links, live viewers | Original | 3: no Carbon facepile | - |
| `agent-row-chip.tsx` | Avatar and name, `role=img` | Original | 3: `cds-tag` takes a small icon and text, no avatar | - |
| `agent-select.tsx`, `agent-scope-control.tsx`, `agent-select-registration.ts` | Avatars, badge, description, phone sheet, "All agents" | Picker replacement | 3: B2, B3 | - |
| `agent-create-dialog.tsx` | Name with limit 64, avatar picker, inline error, reset | Dialog shell, `cds-text-input max-count="64"`, `cds-button` | 2 | - |
| `agent-emoji-picker.tsx` | Popover with 24 favourites | Popover and emoji panel replacements | 3: B4 | - |
| `person-activity-card.tsx`, `person-activity-link-solid.tsx`, `solid/person-reference.tsx`, `solid/person-reference-label.tsx` | Link with hover card, sessions, local time | Hover card replacement, `cds-link` inside the card | 3: see `portaled-hovercard.ts` | - |

### S15 shared/model

| Original | Features and states that matter | Carbon element or composition | Option and reason | v11 to v12 |
| --- | --- | --- | --- | --- |
| `solid/model-picker.tsx`, `solid/decision-model-picker.tsx` | Provider icons, groups, custom model, windowed | Picker replacement | 3: B3 | - |
| `solid/model-settings-rows.tsx` | Model, thinking, speed, fallback chain, more | Settings rows, `cds-select`, segmented replacement, `cds-button` | 2 | - |
| `solid/provider-usage.tsx` | Meter with warning at 25 % and error at 10 %, billing rows, sparkline | Original meter and sparkline in settings rows | 3: P-progress | - |
| `solid/provider-icon.tsx`, `solid/configured-provider-icon.tsx`, `provider-icon-data.ts` | Provider SVG | Original | 3: artwork | - |

### S16 shared/step-dialog

| Original | Features and states that matter | Carbon element or composition | Option and reason | v11 to v12 |
| --- | --- | --- | --- | --- |
| `wizard-step-controls.tsx` text, secret, confirm | Label, validation error, busy button | `cds-text-input`, `sensitive-input` replacement, `cds-button`, `inline-alert` and own busy text | 2: no busy state on `cds-button` | - |
| `wizard-step-controls.tsx` choices | Picker, channel picker, cards, buttons, multiple | `cds-checkbox` for multiple; picker; option-card markup; native `aria-pressed` buttons | 2; cards and pressed buttons 3: P-tile, B7 | - |
| `wizard-sign-in.tsx` | Device code, copy, open link, slow, expired, countdown | Own layout, `inline-alert` and copy replacements, `cds-link` | 2 | - |
| `wizard-login-controller.tsx` | Logic | Service | - | - |

### S17 shared/config-form

| Original | Features and states that matter | Carbon element or composition | Option and reason | v11 to v12 |
| --- | --- | --- | --- | --- |
| `config-form.node.scalar.tsx` | Native validity, masked values, password manager opt-out, steppers outside, draft kept while focused, arrows from default | Native `<input>` and `<textarea>` with Carbon text-input tokens | 3: B10; `cds-text-input` also reports `invalid` as false [B] | - |
| `config-form.secret-field.tsx` | Held secret, Save, Cancel, reveal | `sensitive-input` replacement, `cds-button` | 3 for the field: B10 | - |
| `config-form.node.tsx` | Chooses segmented, select, switch, object, array, JSON | `cds-select`, `cds-toggle`, segmented replacement | 2 | - |
| `config-form.node.shared.tsx` | Field row, help, sensitive toggle, remove with focus target | Settings row, popover, icon button replacements | 2 | - |
| `config-form.node.collection.tsx`, `config-form.node.collection-map.tsx` | Nested objects, arrays, editable keys, progressive list | Native `<details>` with Carbon accordion tokens, `cds-button` | 2: P-accordion breaks when nested; the MCP says not to nest disclosures [M] | - |
| `config-form-collection-draft.tsx`, `config-form-structured-draft.tsx` | Key and value inputs, null check, focus on error | Scalar field, `cds-checkbox`, `cds-button` | 2 | - |
| `config-form.render.tsx` | Sections, common and advanced tiers, search | Settings sections, disclosure and header-search replacements | 2 | - |
| `config-form.analyze.ts`, `config-form.shared.ts` | Logic only | Import | - | - |

### S18 shared/cards

| Original | Features and states that matter | Carbon element or composition | Option and reason | v11 to v12 |
| --- | --- | --- | --- | --- |
| `automation-card.tsx` | Card group | `cds-tile` or settings group | 2 | Static tiles only, P-tile |
| `automation-reset-review.tsx` | Alerts with lists, retry, restore | `inline-alert` replacement, `cds-button` | 2 | - |
| `automation-row-menu.tsx` | Items change while open, danger | Shared menu | 3: B6, P-menu | - |
| `cron-jobs-pagination.tsx` | "Shown of total", Load more | Text and `cds-button kind="tertiary"` | 1. Not `cds-pagination`, which pages. | - |
| `plugin-artwork.tsx`, `workspace-icon.tsx`, `solid/plugin-svg-icon.tsx` | Authenticated or masked image with fallback | Original | 3: P-user-avatar, same fault | - |
| `solid/registry-category-icon.tsx`, `solid/template-category-icon.tsx` | Icons | Original | 3: see `solid/icon.tsx` | - |
| `solid/capacity-meter.tsx`, `solid/worker-capacity.tsx` | Bar or up to 12 pips, five tones | Original | 3: P-progress | - |
| `solid/catalog-page-sentinel.tsx` | Loads the next page near the end | Directive | - | - |
| `sidebar-build-chip.tsx` | Link with rich card, copy | Tooltip or hover card replacement | 3: P-tooltip | - |
| `skill-file-hovercard.tsx`, `skill-file-hovercard-content.tsx` | Highlighted source, copy, open | Hover card replacement | 3: see `portaled-hovercard.ts` | - |
| `template-reference-view.tsx`, `template-reference-surface.tsx`, `template-reference-artwork.tsx` | Hover card, click opens a preview | Hover card replacement, original image | 3: same | - |

### S19 shared/session-view, only the shared table entry

| Original | Features and states that matter | Carbon element or composition | Option and reason | v11 to v12 |
| --- | --- | --- | --- | --- |
| `solid/session-owner-chip.tsx` | Avatar or initials with own hue, viewing or away, stack with count | Original | 3: P-user-avatar | - |

## Known problems by element

Paths are under `node_modules/@carbon/web-components/es/components/`. Look here again when the package is updated.

| ID | Element | Problem | Evidence | What to do |
| --- | --- | --- | --- | --- |
| P-menu | `cds-menu` | `cds-menu-opened` and `cds-menu-closed` fire twice; `open` stays true after Escape | [B] `menu/menu.js` | Use the shared menu |
| P-menu | `cds-menu-item kind="danger"` | The danger class is toggled on every update, so it is lost on each second one | [B] `menu/menu-item.js` `updated()` | Use the shared menu |
| P-menu | `cds-menu-item-selectable` | One Enter sent `cds-item-changed` six times | [B] | Use the shared menu |
| P-menu | `cds-menu` | Home and End do nothing; disabled items are skipped; changed items move focus to the first one | [B] | Use the shared menu |
| P-menu | `cds-overflow-menu` | The name comes from `label`; default is "Options" | [B] [C] `overflow-menu/overflow-menu.js` | Set `label` |
| P-dropdown | `cds-dropdown` | End and typing a letter do not move the highlight; five full rows are visible; no groups | [B] keys and rows, [C] groups; `dropdown/dropdown.js` | Short lists only |
| P-dropdown | `cds-dropdown` | `cds-dropdown-toggled` fires on every blur | [C] | Compare with the last state |
| P-multi-select | `cds-multi-select filterable` | Focus jumps from the input to the first item after each typed letter; letters still arrive. The effect on IME input was not tested. | [B] `multi-select/multi-select.js` | Use the original multi-select |
| P-multi-select | `cds-multi-select` | Shows a count, not chips; Escape on the closed control clears everything; value is joined with commas | [C] | Same |
| P-multi-select | `cds-multi-select` | `selectionFeedback="top"` moves the options itself. When they change afterwards, Angular loses them and the list is empty. The default is fine. | [A] `multi-select/multi-select.js` | Keep the default |
| P-search | `cds-search` | `cds-search-input` fires before `value` changes: read `event.detail.value` | [B] `search/search.js` | Read the detail |
| P-search | `cds-search` | Escape clears the text during composition and never leaves the element, even when empty | [B] | Capture listener on the host |
| P-icon-button | `cds-icon-button` | Without `slot="tooltip-content"` the name is "undefined", also with a host `aria-label` | [B] `icon-button/icon-button.js` | Always fill the slot |
| P-icon-button | `cds-icon-button` | A changed tooltip text leaves the old name until `requestUpdate()` | [B] | Call it in the wrapper |
| P-copy | `cds-copy-button`, `cds-copy` | Shows "Copied!" when the clipboard refuses; no event for the result | [B] `copy/copy.js` | Own copy button |
| P-password | `cds-password-input` | The field has no accessible name, because its label has no `for`. `autocomplete` has no effect, no reveal event. | [B] name, [C] rest; `password-input/password-input.js` | Do not use; see B10 |
| P-text-input | `cds-text-input` | `invalid` is not exposed (`aria-invalid` missing). The error text is linked by `aria-describedby`. `cds-select` sets both. | [B] `text-input/text-input.js` | Add a `role=alert` message where the error matters |
| P-accordion | `cds-accordion` | Removes `disabled` from its items at the first update | [B] `accordion/accordion.js` `updated()` | Do not use `disabled` |
| P-accordion | `cds-accordion` | Items added later miss `size`; settings reach nested accordions through `querySelectorAll` | [B] size, [C] nesting | Set `size` per item, do not nest |
| P-toggletip | `cds-toggletip` | With automatic alignment the page scrolls to the button on load (1666 px in the test) | [B] `toggle-tip/toggletip.js` | `autoalign="false"` stopped it [B] |
| P-toggletip | `cds-toggletip` | No `aria-expanded`; `aria-controls` points to an id outside its shadow root | [B] | Use the popover replacement |
| P-tooltip | `cds-tooltip` | Closes when Tab leaves the trigger, so a link inside cannot be reached; needs `cds-tooltip-content` | [B] `tooltip/tooltip.js` | Text only |
| P-tile | `cds-tile-group`, `cds-radio-tile` | A group without a selection is skipped by Tab; role is `group`; tiles added later ignore the arrows | [B] `tile/` | Use option-card markup |
| P-tile | `cds-selectable-tile` | A key press changes `selected` without `cds-selectable-tile-changed`, so `[(selected)]` follows the mouse only | [B] [A] `tile/selectable-tile.js` | Do not use |
| P-tile | `cds-expandable-tile` | Without `withInteractive`, each click on the chevron throws "handleEvent is not a function" to the page. The tile still opens. With it there is no error, and only the chevron opens the tile. | [A] `tile/expandable-tile.js` | Set `withInteractive`, or use `cds-accordion` |
| P-tag | `cds-selectable-tag` | Selected state is `aria-pressed=""`, unselected has none, so it is no toggle button to a screen reader | [B] `tag/selectable-tag.js` | Native buttons |
| P-tag | `cds-dismissible-tag` | Hides itself and focuses the next tag only. Its close button is written with two `class` attributes, so `cds--tag__close-icon` should be lost. No icon slot at `sm`. | [C] `tag/dismissible-tag.js` | Native chip |
| P-tabs | `cds-tabs` | Announces "Selected an item." assertively, in English | [B] `tabs/tabs.js` | Set `selected-item-assistive-text` and `selecting-items-assistive-text` |
| P-tabs | `cds-tab` | Close button text "Remove X tab" is fixed English; no `aria-controls` | [B] `tabs/tab.js` | Do not use `dismissable` |
| P-tabs | `cds-tabs` | On a narrow page the selected tab can stay out of sight: Carbon scrolls an element that does not overflow | [A] `tabs/tabs.js` | `app-hub-tabs` scrolls the strip itself |
| P-radio | `cds-radio-button-group readonly` | Cancels every key, so Tab cannot leave the group | [C] `radio-button/radio-button.js` `_handleKeydown` | `app-settings-segmented` keeps Tab from it |
| P-radio | `cds-radio-button-group` | The arrow keys do not follow right-to-left text | [C] same | Same component |
| P-link | `cds-link` | Leaves a space after its text, which its template has | [A] `link/link.js` `_renderInner()` | `app-docs-link` is `inline-flex` |
| P-link | `cds-link`, `cds-button` and others with `href` | Angular sanitizes the address of an `<a>`, not the input of a directive | [A] `javascript:` in a test | The base class of our directives does it |
| P-notification | `cds-actionable-notification` | `role=alertdialog` and takes focus; `[hasFocus]="false"` stops the focus | [B] `notification/actionable-notification.js` | Use callout |
| P-notification | `cds-toast-notification` | Kinds are success, info, info-square, warning, warning-alt, error; no action; `timeout` cannot pause | [C] | Original toast |
| P-notification | `cds-callout-notification` | Removes any `role` from the host | [B] | Put the live region around it |
| P-modal | `cds-modal` | One Escape closes all open modals, also after `preventDefault()` and during composition | [B] `modal/modal.js:45` | B5 |
| P-dialog | `cds-dialog` | No name from `cds-dialog-title`; no handler for the native `cancel` event | [B] name, [C] cancel; `dialog/dialog.js` | `aria-label` is passed on [C]; set it if the element is ever used |
| P-side-panel | `cds-side-panel` | `role=complementary`, not a dialog; fixed English resize text | [B] role, [C] text; `side-panel/side-panel.js` | Not for modal drawers |
| P-inline-loading | `cds-inline-loading` | Live region is `assertive`; each update while finished sends another success event | [B] `inline-loading/inline-loading.js` | Handle the event once |
| P-progress | `cds-progress-bar` | No accessible name; `role=progressbar`, not meter; no warning tone; `status="error"` empties the bar | [B] name, [C] rest; `progress-bar/progress-bar.js` | Original meter |
| P-user-avatar | `cds-user-avatar` | A broken image stays broken; no initials instead | [B] `user-avatar/user-avatar.js` | Original avatar |
| P-resizer | `cds-resizer-handle` | No pointer capture, no limits, Home and End close a pane, no RTL, English help text, `aria-live="assertive"` | [B] last two, [C] rest; `resizer/` | Original divider |
| P-number | `cds-number-input` | English stepper names; `locale` default is `en-US` in text mode | [B] names, [C] locale; `number-input/number-input.js` | Set both |
| P-number | `cds-number-input type="text"` | Reports a typed value when the field is left, not on each letter. `type="number"` reports each one. | [A] | Bind as usual, save on blur |
| P-date-picker | `cds-date-picker` | The event comes before `value` changes | [A] `date-picker/date-picker.js` | `[(value)]` reads the event |
| P-date-picker | `cds-date-picker` with a range | A removed one stays in memory, with its two inputs: one more for each time the page is opened. A single date does not. | [A] 15 rounds, after garbage collection | Do not create it in a list that changes often |
| P-date-picker | `cds-date-picker` | Text changes count when the field is left. Whoever empties it and presses Tab at once (under about 0.3 s) keeps the old value behind an empty field. | [A] | Read the field once more on `(focusout)` where it matters, or add a clear button |
| P-pagination | `cds-pagination` | A new page size also sets the page to 1, without the event of the page | [A] `pagination/pagination.js` | `[(page)]` handles it |
| P-select | `cds-select` | An option with the value `""` is never shown as selected | [A] `select/select.js` `updated()` | The directive corrects it |
| P-popover | `cds-popover` | Escape closes it only while the focus is inside the content, not on the trigger | [A] | Own key handler, or the popover replacement |
| P-content-switcher | `cds-content-switcher` | In a high contrast mode the selected item shows no focus | [A] forced colours in Chromium | None with tokens |
| P-loading | `cds-loading` | `active` defaults to false | [C] `loading/loading.js` | `[active]="true"` |

## English defaults to translate

| Element | Attributes |
| --- | --- |
| `cds-toggle` | `label-a` (On), `label-b` (Off) |
| `cds-search` | `placeholder`, `close-button-label-text` |
| `cds-tabs` | `selecting-items-assistive-text`, `selected-item-assistive-text` |
| `cds-number-input` | `increment-button-assistive-text`, `decrement-button-assistive-text` |
| `cds-dismissible-tag` | `dismiss-tooltip-label` |
| `cds-inline-loading` | `icon-description` |
| `cds-loading` | `description` |
| `cds-overflow-menu` | `label` |
| `cds-toggletip` | `button-label` |
| `cds-select` | `required-validity-message` |
| `cds-code-snippet` | `feedback`, `tooltip-content`, `show-more-text`, `show-less-text` |

## MCP guidance used (v11)

| Topic | Guidance | Page under carbondesignsystem.com |
| --- | --- | --- |
| Menu | At most 12 items, under 5 for menu buttons. For form choices use a dropdown, for complex inputs a popover. | `building-blocks/core/components/menu/guidelines/` |
| Dropdown and select | Two options: radio buttons. Select for forms and phones. Combo box for long lists or custom values. | `.../dropdown/guidelines/`, `.../select/guidelines/` |
| Content switcher | For views of related content, not for on/off or yes/no input | `.../content-switcher/guidelines/` |
| Tooltip and toggletip | Tooltip: hover or focus, text only. Toggletip: click, may hold controls. | `.../tooltip/guidelines/`, `.../toggletip/guidelines/` |
| Notification | Inline and toast hold no controls and take no focus. Actionable traps focus. Callout loads with the page and cannot be dismissed. | `.../notification/guidelines/`, `.../notification/accessibility/` |
| Modal | Focus starts on a button, or on the first field when there are fields. Danger variant for destructive or irreversible actions. Two, three or one button. | `.../modal/guidelines/`, `.../modal/accessibility/` |
| Disclosure | Do not nest. For nested content consider a tree view. | `building-blocks/core/patterns/disclosures/`, `.../accordion/guidelines/` |
| Skeleton | For containers and data. Not for buttons, inputs, toasts, menus or the modal itself. | `building-blocks/core/patterns/loading/` |
| Toggle | Keep the label the same in both states. Without on/off text use the small form with the tick. | `.../toggle/accessibility/` |

## Not checked

- Only rows marked [A] were run inside Angular with Carbon's global styles. Nothing was run in Safari or Firefox.
- No screen reader was used. Names, roles and states come from Chromium's accessibility tree and the DOM.
- `cds-tree-view`, `cds-tearsheet`, `cds-file-uploader`, the `cds-table` family, `cds-edit-in-place`, `cds-options-tile` and the `cds-fluid-*` family were not judged. Page units that want them must check them first.
- Real IME input was not tested, only key events with `isComposing`.
