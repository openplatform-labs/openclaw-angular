# Porting index

Schedule for all six specs in this folder. Reviewed against `ui/src` on 2026-12-24. Where a spec suggests its own waves, this file wins.

- **First release (proposed):** 176 units in 22 waves, 359,183 lines to rewrite.
- **Later (proposed):** 27 units in 3 waves, 46,731 lines. See [Not in the first release](#not-in-the-first-release-proposal). The user has not confirmed this split.
- **At most 10 units run at once.** The theoretical minimum for 176 units is 18 waves; the dependencies cost 4 more.
- **Longest chain (17 units), so a delay here delays the release:** SH-S01, SH-S05, SH-S06, SH-S07, SH-S09, SH-S11, SH-S12, CP-C01a, CP-C03a, CP-C03b, CP-C04b, CP-C09c, CP-C09b, CC-U09, CC-U08, CC-U07, CC-U10.

## How to use it

1. Pick a unit from the first wave that still has open units. A unit may also start earlier, once everything under "Needs" is done.
2. Read its section in the spec, then the "who rewrites which file" table there. Those files are the unit's checklist.
3. Write only in the target folder. Paths are relative to `ui-angular/src/app/`.
4. The last column lists units it also uses through a few imports. If that unit is done, import it. If not, agree on a contract first: an input, a callback, a token or an outlet that the later unit fills.
5. Check each import with `pnpm check:imports --explain <module>`. Import neutral modules; never copy them.

**Carbon.** Component choices wait for the official Carbon MCP. Until it is connected, only the logic lines can be done: state, stores, types, contracts and tests. `../ui-style-policy.md` says when a view uses Carbon and when it keeps the original styles.

## Unit ids

The specs reuse the same short ids for different things, so this file adds a prefix.

| Prefix | Spec                 | Units                                |   In the first release |                  Later |
| ------ | -------------------- | ------------------------------------ | ---------------------: | ---------------------: |
| SH-    | `shell.md`           | S01-S48                              | 38 units, 95,493 lines | 10 units, 29,628 lines |
| CC-    | `chat-core.md`       | U01-U10                              | 10 units, 40,432 lines |       0 units, 0 lines |
| CP-    | `chat-components.md` | C01a-C12b                            | 27 units, 96,816 lines |   2 units, 1,073 lines |
| CM-    | `config-models.md`   | U06-U36 (U01-U05 are merged into SH) | 28 units, 35,540 lines |   3 units, 4,282 lines |
| APnn   | `agents-plugins.md`  | AP01-AP37                            | 33 units, 45,383 lines |   4 units, 2,797 lines |
| Onn    | `ops.md`             | O01-O46                              | 39 units, 43,580 lines |   7 units, 4,639 lines |
| X-     | new, from review     | X-PLUGIN, X-GITHUB                   |    1 unit, 1,939 lines |    1 unit, 4,312 lines |

The local ids S1 to S19 in `ops.md` are not shell units; that file has the mapping.

New units from the review, because no spec owned these files:

- **X-GITHUB**, `features/github-connections`: `ui/src/features/github-connections/`. Used by the agents tools panel and the profile page.
- **X-PLUGIN**, `shared/plugin-host`: `ui/src/plugins/control-ui-*`. Blocked by the decision on native plugin views.

## Total size

|                                 | Files |   Lines |
| ------------------------------- | ----: | ------: |
| To rewrite, all units           | 1,673 | 405,914 |
| of which logic (`.ts`)          |       | 128,015 |
| of which views (`.tsx`)         |       | 277,899 |
| CSS in `ui/src`, reference only |       | 105,301 |

"To rewrite" means every non-test `.tsx` file and every `.ts` file that still reaches Solid. It is source size, not a time estimate. Logic lines shrink as substitutes land: many of these files have no Solid of their own and become importable (see [Substitutes](#substitutes-with-the-most-effect)). Tests are not counted. Size letters come from the specs; they are relative.

O32 has 0 lines because its modules are all importable. It still has to build the Angular facade over them.

## Start before the Carbon MCP is connected

- **Logic only, no view at all:** SH-S03 (wave 2), SH-S04 (wave 3), CC-U01 (wave 3), O28 (wave 3), O17 (wave 3), CC-U02 (wave 4), O09 (wave 4), O19 (wave 4), CC-U05 (wave 8), AP35 (wave 10), O35 (wave 14), and O32.
- **Logic half of any other unit** whose needs are done. The larger ones: CC-U07 (11,710), SH-S26 (8,749), CC-U08 (5,635), CC-U03 (5,111), SH-S12 (3,928), SH-S27 (3,916), CP-C01a (3,249), CC-U09 (3,227), SH-S07 (2,851), SH-S01 (2,833).
- **Substitutes** in the table below. They touch no view and reduce the total.

## First release waves

"Needs" lists only direct needs; what those need is implied. Lines are logic / view.

### Wave 1 - 1 unit, 2,936 lines

| Unit   | Target folder   | Size | Logic / view lines | Needs | Also uses                        |
| ------ | --------------- | ---- | -----------------: | ----- | -------------------------------- |
| SH-S01 | `core/adapters` | M    |        2,833 / 103 | -     | SH-S05, SH-S06, SH-S15, X-GITHUB |

### Wave 2 - 3 units, 5,044 lines

| Unit   | Target folder       | Size | Logic / view lines | Needs  | Also uses    |
| ------ | ------------------- | ---- | -----------------: | ------ | ------------ |
| SH-S05 | `shared/ui`         | M    |        780 / 2,069 | SH-S01 | AP36, SH-S07 |
| SH-S03 | `core/capabilities` | M    |          1,442 / 0 | SH-S01 | SH-S06       |
| SH-S02 | `core/routing`      | L    |           725 / 28 | SH-S01 | SH-S20       |

### Wave 3 - 7 units, 8,814 lines

| Unit   | Target folder         | Size | Logic / view lines | Needs          | Also uses                |
| ------ | --------------------- | ---- | -----------------: | -------------- | ------------------------ |
| SH-S06 | `shared/dialogs`      | L    |      1,247 / 1,616 | SH-S05         | SH-S14                   |
| SH-S04 | `core/bootstrap`      | L    |          1,990 / 0 | SH-S02, SH-S03 | SH-S21, SH-S24, X-PLUGIN |
| SH-S20 | `shell/outlet`        | L    |          251 / 976 | SH-S02, SH-S05 | -                        |
| CC-U01 | `pages/chat/platform` | L    |          1,013 / 0 | SH-S03         | -                        |
| SH-S22 | `shell/login`         | L    |            0 / 880 | SH-S03, SH-S05 | SH-S06, SH-S07           |
| O28    | `pages/usage/state`   | L    |            784 / 0 | SH-S03         | -                        |
| O17    | `pages/systems/state` | M    |             57 / 0 | SH-S03         | O18                      |

### Wave 4 - 9 units, 12,644 lines

| Unit    | Target folder           | Size | Logic / view lines | Needs                  | Also uses                |
| ------- | ----------------------- | ---- | -----------------: | ---------------------- | ------------------------ |
| SH-S07  | `shared/floating`       | XL   |      2,851 / 1,156 | SH-S06                 | SH-S42                   |
| CP-C06b | `chat/composer/editor`  | L    |      1,008 / 1,098 | SH-S06                 | CC-U04, CP-C05a, CP-C06a |
| SH-S33  | `shell/updates`         | M    |            0 / 927 | SH-S03, SH-S06         | SH-S24                   |
| CC-U02  | `pages/chat/run-engine` | L    |            595 / 0 | CC-U01                 | CC-U03, CC-U07, CP-C09b  |
| O09     | `pages/sessions/state`  | L    |          1,837 / 0 | SH-S03, SH-S06         | O10, SH-S27              |
| O19     | `pages/cron/state`      | L    |          1,426 / 0 | SH-S02, SH-S03, SH-S06 | -                        |
| SH-S21  | `shell/root`            | L    |          0 / 1,354 | SH-S04, SH-S06, SH-S20 | CC-U06, SH-S07, SH-S42   |
| SH-S38  | `shell/shortcuts`       | S    |            0 / 245 | SH-S06                 | -                        |
| SH-S36  | `shell/pairing`         | M    |            0 / 147 | SH-S03, SH-S06         | -                        |

### Wave 5 - 2 units, 3,112 lines

| Unit   | Target folder   | Size | Logic / view lines | Needs  | Also uses |
| ------ | --------------- | ---- | -----------------: | ------ | --------- |
| SH-S08 | `shared/select` | L    |         69 / 2,125 | SH-S07 | -         |
| SH-S09 | `shared/panel`  | M    |          248 / 670 | SH-S07 | -         |

### Wave 6 - 3 units, 5,305 lines

| Unit   | Target folder         | Size | Logic / view lines | Needs  | Also uses |
| ------ | --------------------- | ---- | -----------------: | ------ | --------- |
| SH-S13 | `shared/brand`        | M    |        115 / 2,306 | SH-S08 | -         |
| SH-S11 | `shared/lightbox`     | M    |        280 / 1,145 | SH-S09 | -         |
| SH-S10 | `shared/settings-kit` | L    |          0 / 1,459 | SH-S08 | -         |

### Wave 7 - 10 units, 24,899 lines

| Unit   | Target folder                      | Size | Logic / view lines | Needs                          | Also uses                                              |
| ------ | ---------------------------------- | ---- | -----------------: | ------------------------------ | ------------------------------------------------------ |
| SH-S12 | `shared/content`                   | L    |      3,928 / 1,004 | SH-S11                         | SH-S42                                                 |
| SH-S14 | `shared/identity`                  | L    |        353 / 2,259 | SH-S13                         | AP06                                                   |
| SH-S15 | `shared/model`                     | M    |          0 / 1,098 | SH-S10                         | -                                                      |
| SH-S23 | `shell/frame`                      | XL   |      2,340 / 2,528 | SH-S04, SH-S09, SH-S10, SH-S20 | AP31, CM-U22, SH-S25, SH-S36, SH-S37, SH-S43, X-PLUGIN |
| SH-S17 | `shared/config-form`               | XL   |          0 / 3,849 | SH-S10                         | -                                                      |
| CM-U07 | `pages/config/shell`               | L    |        1,250 / 815 | SH-S03, SH-S10                 | CM-U08, CM-U18                                         |
| CM-U33 | `pages/devices/core`               | L    |        601 / 1,450 | SH-S02, SH-S03, SH-S10         | CM-U34, CM-U36                                         |
| AP12   | `pages/skills/state`               | L    |          376 / 889 | SH-S03, SH-S10                 | AP07, AP13, AP14, AP15, AP36                           |
| O33    | `pages/new-session/places/browser` | S    |          135 / 456 | SH-S03, SH-S10                 | -                                                      |
| AP05   | `pages/agents/shell`               | L    |          869 / 699 | SH-S02, SH-S03, SH-S10         | AP06, AP08, AP09                                       |

### Wave 8 - 10 units, 24,823 lines

| Unit    | Target folder              | Size | Logic / view lines | Needs          | Also uses                                  |
| ------- | -------------------------- | ---- | -----------------: | -------------- | ------------------------------------------ |
| SH-S19  | `shared/session-view`      | XL   |      1,328 / 3,669 | SH-S12, SH-S14 | SH-S28                                     |
| CP-C01a | `chat/transcript/engine`   | XL   |        3,249 / 641 | SH-S12         | CC-U01, CP-C01b, CP-C02a, CP-C04b, CP-C12b |
| SH-S18  | `shared/cards`             | M    |          0 / 1,599 | SH-S12, SH-S14 | AP21, CP-C03a                              |
| SH-S16  | `shared/step-dialog`       | M    |          0 / 1,670 | SH-S15         | CM-U26                                     |
| SH-S32  | `shell/approvals`          | M    |         37 / 1,602 | SH-S03, SH-S14 | -                                          |
| CM-U06  | `shared/credential-editor` | L    |           33 / 839 | SH-S03, SH-S17 | AP07                                       |
| CC-U03  | `pages/chat/send-engine`   | L    |        5,111 / 641 | CC-U02, SH-S12 | CC-U04, CC-U07, CP-C01a                    |
| CM-U08  | `pages/config/editor`      | L    |          186 / 868 | CM-U07, SH-S17 | CM-U09                                     |
| CC-U05  | `pages/chat/thread-model`  | M    |            149 / 0 | CC-U01, SH-S12 | CP-C01b                                    |
| SH-S39  | `docks/terminal`           | L    |      2,186 / 1,015 | SH-S23         | -                                          |

### Wave 9 - 10 units, 32,984 lines

| Unit    | Target folder                       | Size | Logic / view lines | Needs                          | Also uses                                   |
| ------- | ----------------------------------- | ---- | -----------------: | ------------------------------ | ------------------------------------------- |
| SH-S26  | `shell/sidebar/session-data`        | L    |         8,749 / 74 | SH-S03, SH-S19                 | SH-S20                                      |
| CP-C03a | `chat/media/attachments`            | L    |        188 / 2,831 | CP-C01a                        | CP-C02c, CP-C03b, CP-C03c, CP-C05b, CP-C09c |
| CP-C07b | `chat/model-controls/context`       | M    |        276 / 2,943 | CP-C01a, SH-S15                | CP-C07a                                     |
| AP07    | `pages/plugins/state`               | L    |        832 / 1,812 | SH-S03, SH-S16, SH-S18         | AP33, AP34, AP35, AP36, AP37, CM-U06        |
| SH-S34  | `shell/attention`                   | L    |        101 / 2,330 | SH-S23, SH-S32, SH-S33         | SH-S24                                      |
| CP-C02b | `chat/messages/notices`             | M    |          0 / 1,701 | CP-C01a, SH-S19                | CC-U08, CP-C01b, CP-C02a, X-PLUGIN          |
| CP-C08b | `chat/questions-approvals/delivery` | L    |        146 / 3,982 | CP-C01a, SH-S19                | -                                           |
| O29     | `pages/usage/charts`                | L    |          0 / 2,430 | O28, SH-S15, SH-S19            | -                                           |
| CC-U04  | `pages/chat/composer-state`         | L    |        1,776 / 650 | CC-U03                         | CC-U07, CC-U09, CP-C01a, CP-C06b            |
| AP25    | `pages/channels/hub`                | L    |        166 / 1,997 | SH-S02, SH-S03, SH-S13, SH-S16 | AP27, AP29, AP30, AP32                      |

### Wave 10 - 10 units, 26,428 lines

| Unit     | Target folder                     | Size | Logic / view lines | Needs                  | Also uses                           |
| -------- | --------------------------------- | ---- | -----------------: | ---------------------- | ----------------------------------- |
| SH-S27   | `shared/session-actions`          | XL   |      3,916 / 2,810 | SH-S15, SH-S18, SH-S26 | O33                                 |
| CP-C04a  | `chat/tools/cards`                | L    |          0 / 3,992 | CP-C03a, SH-S15        | CP-C01b, CP-C02b, CP-C04b, X-PLUGIN |
| CP-C03c  | `chat/media/previews`             | M    |        583 / 1,743 | CP-C03a                | CP-C09c, SH-S45                     |
| CP-C03b  | `chat/media/players`              | M    |          0 / 1,448 | CP-C03a                | CC-U08, CP-C02a                     |
| CP-C05b  | `chat/composer-menus/attachments` | M    |         78 / 1,290 | CP-C03a                | CP-C02c                             |
| CP-C07a  | `chat/model-controls/model`       | L    |        994 / 3,601 | CP-C07b                | -                                   |
| AP33     | `pages/plugins/lifecycle`         | L    |          903 / 997 | AP07                   | AP36                                |
| AP35     | `pages/plugins/credentials`       | S    |            202 / 0 | AP07, CM-U06           | -                                   |
| X-GITHUB | `features/github-connections`     | L    |        697 / 1,242 | SH-S16                 | -                                   |
| CP-C09a  | `chat/side-panel/region`          | L    |          0 / 1,932 | SH-S18                 | CC-U09, CP-C11a                     |

### Wave 11 - 10 units, 32,042 lines

| Unit    | Target folder                        | Size | Logic / view lines | Needs                                     | Also uses                                       |
| ------- | ------------------------------------ | ---- | -----------------: | ----------------------------------------- | ----------------------------------------------- |
| CP-C04b | `chat/tools/rich-cards`              | L    |        342 / 4,312 | CP-C03b, CP-C03c, CP-C04a, SH-S16, SH-S18 | AP35, AP36, CC-U08, CP-C02a, SH-S44, X-PLUGIN   |
| SH-S28  | `shell/sidebar/frame`                | XL   |        187 / 2,835 | SH-S23, SH-S27                            | SH-S29, SH-S31, SH-S34, SH-S35, X-PLUGIN        |
| CP-C05a | `chat/composer-menus/menus`          | L    |      2,645 / 4,124 | CP-C05b, CP-C06b, CP-C07b, SH-S18         | AP36, CM-U14, CP-C02a, CP-C06a, CP-C12b, SH-S47 |
| CP-C08a | `chat/questions-approvals/questions` | L    |        262 / 3,119 | CP-C04a, CP-C06b, SH-S19                  | CC-U04, CP-C01b, SH-S27                         |
| CP-C02c | `chat/messages/comments`             | M    |        309 / 1,437 | CP-C05b                                   | -                                               |
| AP36    | `pages/plugins/detail`               | L    |        676 / 1,847 | AP33, AP35                                | AP34                                            |
| CP-C10b | `chat/details/agents-processes`      | L    |        199 / 2,954 | CP-C04a, CP-C09a                          | CC-U09, CP-C10a                                 |
| CM-U22  | `pages/model-providers/core`         | L    |      1,417 / 1,392 | SH-S02, SH-S03, SH-S15                    | CM-U23, CM-U24, CM-U25, CM-U26                  |
| AP34    | `pages/plugins/discovery`            | L    |        476 / 1,747 | AP33                                      | AP36                                            |
| AP18    | `pages/access/people`                | L    |        178 / 1,584 | SH-S03, SH-S10, SH-S14                    | AP19, AP20                                      |

### Wave 12 - 10 units, 28,956 lines

| Unit    | Target folder             | Size | Logic / view lines | Needs                     | Also uses                                        |
| ------- | ------------------------- | ---- | -----------------: | ------------------------- | ------------------------------------------------ |
| CP-C09c | `chat/side-panel/viewers` | L    |      1,053 / 3,989 | CP-C04b                   | CC-U01, CP-C09b, CP-C09d, SH-S44                 |
| SH-S29  | `shell/sidebar/sessions`  | XL   |        265 / 3,001 | SH-S28                    | CP-C11a                                          |
| CP-C06a | `chat/composer/shell`     | L    |        990 / 3,216 | CP-C05a, CP-C08a          | CC-U04, CC-U08, CP-C02a, CP-C12b, SH-S44, SH-S46 |
| CP-C02a | `chat/messages/bubble`    | L    |      1,093 / 4,188 | CP-C02b, CP-C04b, CP-C08a | CC-U07, CC-U08, CC-U09, CP-C01b, CP-C10c, SH-S27 |
| CP-C11b | `chat/header/sharing`     | M    |        555 / 2,064 | CP-C08a                   | -                                                |
| AP21    | `pages/templates/catalog` | L    |         51 / 2,625 | AP36, SH-S02              | AP22, AP34, O19                                  |
| CM-U18  | `pages/config/updates`    | L    |         56 / 1,496 | CM-U07                    | CM-U19                                           |
| CM-U34  | `pages/devices/inventory` | L    |          0 / 1,530 | CM-U33, SH-S18            | -                                                |
| AP13    | `pages/skills/installed`  | L    |          0 / 1,525 | AP12, SH-S12              | AP14, AP36                                       |
| O20     | `pages/cron/schedule`     | L    |          0 / 1,259 | O19, SH-S10               | -                                                |

### Wave 13 - 10 units, 23,480 lines

| Unit    | Target folder                    | Size | Logic / view lines | Needs                                     | Also uses                                       |
| ------- | -------------------------------- | ---- | -----------------: | ----------------------------------------- | ----------------------------------------------- |
| CP-C09b | `chat/side-panel/files`          | XL   |      2,714 / 3,555 | CP-C09c                                   | -                                               |
| SH-S31  | `shell/sidebar/views`            | L    |         43 / 1,920 | SH-S29                                    | AP05, AP36, O13                                 |
| SH-S30  | `shell/sidebar/catalogs`         | L    |        227 / 1,136 | SH-S29                                    | -                                               |
| O32     | `pages/new-session/places/state` | L    |              0 / 0 | CP-C06a, CP-C07a, SH-S03                  | -                                               |
| CP-C11a | `chat/header/menu`               | L    |          1 / 5,161 | CP-C04b, CP-C08b, CP-C11b, SH-S22, SH-S23 | CC-U07, CC-U08, CC-U09, CP-C10a, SH-S27, SH-S45 |
| CP-C01b | `chat/transcript/view`           | L    |      2,201 / 1,929 | CP-C02a, CP-C02c, CP-C07b                 | AP23, CC-U05, CC-U07, CP-C11a, CP-C12b          |
| AP24    | `pages/custodian/surface`        | L    |        1,164 / 645 | CP-C02a, SH-S03                           | AP26, CM-U26, CP-C01b                           |
| O30     | `pages/usage/sessions`           | M    |            0 / 969 | O29                                       | -                                               |
| O40     | `pages/cloud-workers/profiles`   | M    |          153 / 794 | SH-S03, SH-S10                            | O41                                             |
| O10     | `pages/sessions/list`            | L    |            0 / 868 | O09, SH-S10, SH-S19                       | CP-C04a, O11, SH-S27                            |

### Wave 14 - 10 units, 20,218 lines

| Unit    | Target folder                      | Size | Logic / view lines | Needs                  | Also uses                                                                                                |
| ------- | ---------------------------------- | ---- | -----------------: | ---------------------- | -------------------------------------------------------------------------------------------------------- |
| CC-U09  | `pages/chat/panels`                | XL   |      3,227 / 2,399 | CC-U01, CP-C09b        | CC-U07, CC-U08, CP-C01b, CP-C02a, CP-C06b, CP-C09a, CP-C10a, CP-C10b, CP-C10c, CP-C11b, SH-S39, X-PLUGIN |
| SH-S35  | `shell/sidebar/menus`              | XL   |          0 / 3,158 | SH-S30, SH-S31, SH-S34 | -                                                                                                        |
| O35     | `pages/new-session/submission`     | L    |          1,497 / 0 | O32                    | CC-U04                                                                                                   |
| O34     | `pages/new-session/places/pickers` | L    |          0 / 3,270 | O32, O33, SH-S22       | SH-S27                                                                                                   |
| CP-C10c | `chat/details/environment`         | M    |         65 / 2,649 | CP-C11a                | CC-U04, CP-C10a, O19                                                                                     |
| O42     | `pages/profile/model-accounts`     | L    |          132 / 704 | SH-S03, X-GITHUB       | -                                                                                                        |
| O26     | `pages/activity/run-inspector`     | M    |            0 / 807 | SH-S03, SH-S10         | -                                                                                                        |
| O22     | `pages/cron/runs`                  | M    |            0 / 787 | O19, SH-S10, SH-S12    | -                                                                                                        |
| O21     | `pages/cron/delivery`              | L    |            0 / 774 | CP-C06a, CP-C07a, O19  | O20                                                                                                      |
| O25     | `pages/activity/person`            | M    |            0 / 749 | SH-S03, SH-S10, SH-S14 | SH-S41                                                                                                   |

### Wave 15 - 10 units, 11,068 lines

| Unit   | Target folder                   | Size | Logic / view lines | Needs                          | Also uses                                                                                      |
| ------ | ------------------------------- | ---- | -----------------: | ------------------------------ | ---------------------------------------------------------------------------------------------- |
| CC-U08 | `pages/chat/session-features`   | XL   |      5,635 / 1,136 | CC-U09                         | CC-U07, CP-C02a, CP-C05a, CP-C06b, CP-C07a, CP-C07b, CP-C10c, CP-C11a, CP-C11b, SH-S32, SH-S35 |
| O36    | `pages/new-session/composer`    | L    |         69 / 1,354 | O35                            | SH-S28                                                                                         |
| O03    | `pages/debug/page`              | M    |            5 / 650 | SH-S02, SH-S03, SH-S10, SH-S12 | -                                                                                              |
| O44    | `pages/profile/linked-accounts` | M    |            0 / 581 | SH-S03, SH-S10                 | SH-S46                                                                                         |
| AP27   | `pages/channels/pairing`        | M    |            0 / 433 | AP25                           | -                                                                                              |
| O43    | `pages/profile/instructions`    | S    |            0 / 380 | SH-S03, SH-S10                 | -                                                                                              |
| O23    | `pages/cron/scratch`            | S    |            0 / 351 | O19, SH-S10                    | -                                                                                              |
| AP30   | `pages/channels/config`         | M    |           42 / 270 | AP25, SH-S17                   | -                                                                                              |
| O14    | `pages/meetings/reader`         | M    |            0 / 107 | SH-S03, SH-S10, SH-S12         | -                                                                                              |
| O08    | `pages/sessions/hub-tabs`       | S    |             0 / 55 | SH-S03, SH-S10                 | -                                                                                              |

### Wave 16 - 10 units, 39,151 lines

| Unit    | Target folder                     | Size | Logic / view lines | Needs                                  | Also uses                                                             |
| ------- | --------------------------------- | ---- | -----------------: | -------------------------------------- | --------------------------------------------------------------------- |
| CC-U07  | `pages/chat/pane`                 | XL   |       11,710 / 880 | CC-U04, CC-U05, CC-U08, CP-C01b        | CC-U10, CP-C10a, CP-C11a                                              |
| CP-C10a | `chat/details/shell`              | L    |         56 / 4,439 | CP-C02a, CP-C09b, CP-C10b, CP-C10c     | CC-U04, CC-U07, O19                                                   |
| CP-C09d | `chat/side-panel/diff`            | L    |          0 / 3,471 | CP-C09c                                | -                                                                     |
| AP16    | `pages/skill-workshop`            | L    |         90 / 2,920 | SH-S02, SH-S03, SH-S10, SH-S12, SH-S14 | AP07, AP36                                                            |
| CM-U26  | `pages/model-setup`               | XL   |      1,597 / 1,377 | CM-U22, SH-S16                         | SH-S24                                                                |
| CC-U06  | `pages/chat/route-page`           | L    |      1,588 / 1,216 | CC-U01, SH-S11                         | CC-U07, CP-C01a, CP-C02b, CP-C06a, CP-C08a, CP-C11a, O36, O37, SH-S43 |
| CM-U23  | `pages/model-providers/providers` | XL   |        681 / 2,026 | CM-U22                                 | -                                                                     |
| SH-S37  | `shell/command-palette`           | XL   |      1,431 / 1,267 | SH-S15, SH-S19, SH-S23                 | AP36, CP-C05a, O38                                                    |
| AP17    | `pages/roles`                     | L    |        193 / 2,063 | SH-S03, SH-S10, SH-S14                 | -                                                                     |
| O27     | `pages/activity/feed`             | L    |        454 / 1,692 | O25, O26, SH-S19                       | O08, O10, SH-S42                                                      |

### Wave 17 - 10 units, 18,341 lines

| Unit   | Target folder                      | Size | Logic / view lines | Needs                          | Also uses                                          |
| ------ | ---------------------------------- | ---- | -----------------: | ------------------------------ | -------------------------------------------------- |
| CC-U10 | `pages/chat/view`                  | L    |        463 / 2,243 | CC-U07, CP-C06a                | CC-U06, CP-C10c, SH-S27, X-PLUGIN                  |
| O37    | `pages/new-session/shell`          | L    |        578 / 1,395 | O34, O36                       | CC-U04, CP-C01b, CP-C02a, CP-C02b, CP-C11a, SH-S46 |
| O18    | `pages/systems/views`              | L    |         16 / 1,940 | O17, SH-S10                    | SH-S41                                             |
| AP15   | `pages/skills/library`             | L    |        694 / 1,060 | AP12, SH-S12                   | -                                                  |
| O15    | `pages/meetings/library`           | M    |          0 / 1,709 | O14                            | -                                                  |
| O13    | `pages/portals`                    | L    |          711 / 975 | SH-S02, SH-S03, SH-S09, SH-S10 | -                                                  |
| AP04   | `pages/memory-import`              | M    |         68 / 1,604 | SH-S02, SH-S03, SH-S10, SH-S14 | -                                                  |
| CM-U24 | `pages/model-providers/login`      | L    |        1,082 / 572 | CM-U22, SH-S16                 | AP34, CM-U23                                       |
| O31    | `pages/usage/shell`                | L    |          0 / 1,629 | O30                            | -                                                  |
| O41    | `pages/cloud-workers/environments` | L    |          0 / 1,602 | O40                            | -                                                  |

### Wave 18 - 10 units, 13,682 lines

| Unit   | Target folder                 | Size | Logic / view lines | Needs                        | Also uses |
| ------ | ----------------------------- | ---- | -----------------: | ---------------------------- | --------- |
| SH-S25 | `shell/settings-sidebar`      | M    |         51 / 1,490 | SH-S18, SH-S23               | -         |
| O24    | `pages/cron/shell`            | L    |          0 / 1,503 | O20, O21, O22, O23, SH-S31   | -         |
| O11    | `pages/sessions/filters`      | M    |         43 / 1,448 | O08, O10, SH-S23             | -         |
| AP09   | `pages/agents/tools`          | L    |        421 / 1,009 | AP05                         | X-GITHUB  |
| CM-U25 | `pages/model-providers/local` | L    |        316 / 1,057 | CM-U22, SH-S16               | -         |
| CM-U12 | `pages/config/notifications`  | L    |          0 / 1,342 | CM-U07                       | -         |
| CM-U15 | `pages/config/memory`         | L    |          0 / 1,259 | CM-U08                       | X-PLUGIN  |
| CM-U14 | `pages/config/mcp`            | L    |          0 / 1,252 | CM-U07, SH-S16, SH-S17       | -         |
| AP06   | `pages/agents/overview`       | L    |        144 / 1,102 | AP05, SH-S09, SH-S14, SH-S15 | -         |
| O02    | `pages/logs`                  | M    |         10 / 1,235 | SH-S03, SH-S09, SH-S10       | -         |

### Wave 19 - 10 units, 11,243 lines

| Unit   | Target folder                         | Size | Logic / view lines | Needs                  | Also uses      |
| ------ | ------------------------------------- | ---- | -----------------: | ---------------------- | -------------- |
| AP11   | `pages/agents/memory`                 | M    |          490 / 715 | AP05, SH-S12           | -              |
| AP02   | `pages/approval`                      | L    |          0 / 1,155 | SH-S23                 | -              |
| CM-U27 | `pages/search`                        | M    |          5 / 1,144 | CM-U06, SH-S02, SH-S15 | -              |
| CM-U31 | `pages/connection`                    | M    |          435 / 693 | SH-S23                 | -              |
| CM-U11 | `pages/config/appearance-preferences` | L    |          0 / 1,124 | CM-U07, SH-S15         | -              |
| O12    | `pages/worktrees`                     | M    |          440 / 662 | O08                    | -              |
| CM-U09 | `pages/config/appearance-theme`       | L    |          0 / 1,100 | CM-U07, SH-S14         | CM-U10, CM-U11 |
| O39    | `pages/projects`                      | M    |          492 / 608 | O08, O33, SH-S14       | -              |
| CM-U28 | `pages/secrets`                       | M    |          417 / 682 | SH-S02, SH-S03, SH-S10 | -              |
| AP22   | `pages/templates/import`              | L    |          418 / 663 | AP21                   | AP23           |

### Wave 20 - 10 units, 8,760 lines

| Unit   | Target folder                | Size | Logic / view lines | Needs                         | Also uses       |
| ------ | ---------------------------- | ---- | -----------------: | ----------------------------- | --------------- |
| AP14   | `pages/skills/discovery`     | M    |          122 / 949 | AP13, AP34                    | AP36            |
| CM-U32 | `pages/device`               | M    |            9 / 996 | SH-S02, SH-S03, SH-S10        | SH-S24          |
| AP26   | `pages/custodian/page`       | L    |            0 / 979 | AP24                          | SH-S24          |
| O45    | `pages/profile/identity`     | L    |           15 / 872 | O42, O43, O44, SH-S02, SH-S14 | SH-S36          |
| CM-U21 | `pages/config/storage`       | M    |            0 / 886 | CM-U07                        | -               |
| AP10   | `pages/agents/status-panels` | M    |            0 / 869 | AP05, SH-S18                  | AP06, AP13, O19 |
| AP08   | `pages/agents/files`         | M    |            0 / 806 | AP05, SH-S12                  | -               |
| AP01   | `pages/approvals`            | M    |            5 / 774 | SH-S02, SH-S03, SH-S10        | -               |
| AP20   | `pages/access/nodes`         | M    |            0 / 775 | AP18                          | SH-S32          |
| AP37   | `pages/plugins/settings`     | M    |            0 / 703 | AP33, AP35                    | AP36, X-PLUGIN  |

### Wave 21 - 10 units, 5,142 lines

| Unit   | Target folder                  | Size | Logic / view lines | Needs                          | Also uses |
| ------ | ------------------------------ | ---- | -----------------: | ------------------------------ | --------- |
| CM-U36 | `pages/devices/policy`         | L    |            0 / 701 | CM-U33                         | -         |
| AP19   | `pages/access/membership`      | M    |            0 / 680 | AP18                           | AP20      |
| CM-U19 | `pages/config/updates-history` | M    |            0 / 639 | CM-U18                         | -         |
| CM-U20 | `pages/config/meeting-capture` | M    |            0 / 638 | CM-U07                         | -         |
| CM-U35 | `pages/devices/pairing`        | M    |            0 / 622 | CM-U34                         | -         |
| AP29   | `pages/channels/setup`         | L    |          167 / 334 | AP27                           | -         |
| AP03   | `pages/question`               | M    |            0 / 406 | CP-C02a, SH-S03                | -         |
| CM-U29 | `pages/labs`                   | S    |            8 / 333 | SH-S02, SH-S03, SH-S10         | -         |
| CM-U30 | `pages/about`                  | S    |            5 / 307 | SH-S02, SH-S03, SH-S10, SH-S13 | -         |
| CM-U13 | `pages/config/security`        | M    |            0 / 302 | CM-U08                         | -         |

### Wave 22 - 1 unit, 111 lines

| Unit | Target folder    | Size | Logic / view lines | Needs  | Also uses |
| ---- | ---------------- | ---- | -----------------: | ------ | --------- |
| O05  | `pages/terminal` | S    |            0 / 111 | SH-S39 | -         |

## Not in the first release (proposal)

**Waiting for the user's decision.** The rule used: chat, sessions, agents, models, channels, settings, cron and usage must work without the unit, or the unit depends on something undecided. The routes stay registered and keep the placeholder page. Hide their navigation entries, or the user reaches an empty page.

| Group                     | Units                              |  Lines | Why later                                                                      | What is missing until then                                                                               |
| ------------------------- | ---------------------------------- | -----: | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Plugin-provided UI        | X-PLUGIN, AP28, AP31, AP32         |  6,064 | Native plugin views are Solid components. How Angular hosts them is undecided. | Plugin tabs including Logbook, plugin channel settings, plugin parts in chat and in memory settings      |
| Apps and boards           | SH-S44, SH-S45, O07, O46, O16, O06 | 11,256 | Large sandbox and board renderers; the workboard needs the plugin host.        | MCP app views, dashboards, boards, workboard                                                             |
| Voice                     | CP-C12a, CP-C12b, CM-U16, CM-U17   |  4,304 | Separate audio stack; needs `@google/genai`.                                   | Realtime talk, dictation controls, talk settings                                                         |
| OpenClaw ID               | SH-S46, SH-S47, SH-S48             |  8,721 | Self-contained account flows.                                                  | Account linking, people and owner approval, ID setup                                                     |
| Docks except the terminal | SH-S40, SH-S41, SH-S42, SH-S43     | 11,229 | Optional panels next to the page.                                              | Browser, remote desktop, link reader and assistant panels; the desktop part of the systems page          |
| Native app shell          | SH-S24                             |    761 | Only used inside the native apps.                                              | Native bridges. The browser UI needs only the `native-link-menu.runtime.ts` stub                         |
| Extras                    | O01, O04, O38, CM-U10, AP23        |  4,396 | Optional features.                                                             | Lobsterdex, debug overlay, session draft in the command palette, appearance background, template creator |

Also outside the first release: telemetry. `../../ARCHITECTURE.md` lists it with the other parts of the original start that are not ported ("Not ported from the original start"). Some views of the start belong to first-release units: update prompts (SH-S33), the prompt for `pendingGatewayConnection` (SH-S21, SH-S22), web push (CM-U12) and the setup page that the first run opens (CM-U26).

Never ported: `ui/src/solid-smoke/` and `ui/src/pages/solid-page-elements.d.ts` (Solid tooling).

### Later waves

They start after the first release. L1 to L3 use the same rules.

### Wave L1 - 10 units, 24,705 lines

| Unit     | Target folder                  | Size | Logic / view lines | Needs                  | Also uses       |
| -------- | ------------------------------ | ---- | -----------------: | ---------------------- | --------------- |
| SH-S44   | `shared/mcp-app`               | XL   |      1,218 / 1,979 | SH-S16                 | O35             |
| SH-S46   | `features/openclaw-id/account` | L    |      1,684 / 1,483 | SH-S35                 | SH-S47          |
| AP28     | `pages/plugin/logbook`         | M    |          467 / 482 | SH-S03, SH-S10, SH-S12 | -               |
| X-PLUGIN | `shared/plugin-host`           | L    |      1,924 / 2,388 | SH-S10, SH-S18, SH-S19 | CP-C02a, SH-S45 |
| CM-U16   | `pages/config/talk`            | L    |          0 / 1,896 | CM-U08, SH-S15         | CM-U17          |
| O07      | `pages/apps/gallery`           | S    |            0 / 542 | SH-S03, SH-S10         | SH-S24, SH-S44  |
| CP-C12a  | `chat/voice/session`           | M    |            207 / 0 | SH-S01                 | -               |
| SH-S42   | `docks/link-reader`            | L    |      1,385 / 2,499 | SH-S12, SH-S23         | -               |
| SH-S40   | `docks/browser`                | L    |      2,048 / 1,335 | SH-S23                 | SH-S24          |
| SH-S41   | `docks/desktop`                | L    |        837 / 2,331 | SH-S23                 | -               |

### Wave L2 - 10 units, 15,478 lines

| Unit    | Target folder                        | Size | Logic / view lines | Needs                     | Also uses                        |
| ------- | ------------------------------------ | ---- | -----------------: | ------------------------- | -------------------------------- |
| SH-S45  | `shared/board`                       | XL   |      1,622 / 4,098 | SH-S12, SH-S44            | SH-S19, SH-S24, SH-S40, X-PLUGIN |
| SH-S47  | `features/openclaw-id/people`        | L    |        184 / 2,077 | SH-S46                    | AP18                             |
| AP31    | `pages/plugin/host`                  | L    |            0 / 304 | AP28                      | X-PLUGIN                         |
| CM-U17  | `pages/config/talk-device`           | L    |          0 / 1,335 | CM-U16                    | -                                |
| O38     | `pages/new-session/palette`          | M    |          557 / 553 | O34, O36                  | -                                |
| CM-U10  | `pages/config/appearance-background` | L    |          655 / 396 | CM-U07, SH-S19            | -                                |
| AP23    | `pages/templates/creator`            | L    |          0 / 1,045 | AP21, CP-C02a             | O19                              |
| O04     | `pages/debug/overlay`                | M    |            4 / 988 | O03, SH-S23               | -                                |
| CP-C12b | `chat/voice/controls`                | M    |          213 / 653 | CP-C01a, CP-C06b, CP-C12a | CC-U08, CP-C05a, CP-C06a         |
| SH-S43  | `docks/assistant`                    | L    |            0 / 794 | SH-S14, SH-S23            | AP24, CC-U07, CP-C06a            |

### Wave L3 - 7 units, 6,548 lines

| Unit   | Target folder                | Size | Logic / view lines | Needs                          | Also uses      |
| ------ | ---------------------------- | ---- | -----------------: | ------------------------------ | -------------- |
| SH-S48 | `features/openclaw-id/setup` | XL   |         36 / 3,257 | SH-S47                         | -              |
| O16    | `pages/dashboards`           | L    |         47 / 1,665 | SH-S02, SH-S03, SH-S19, SH-S45 | -              |
| SH-S24 | `shell/native`               | M    |          279 / 482 | SH-S23                         | -              |
| AP32   | `pages/plugin/contributions` | L    |            0 / 499 | AP30, AP31, X-PLUGIN           | -              |
| O01    | `pages/lobsterdex`           | S    |            5 / 193 | SH-S02, SH-S03, SH-S10, SH-S13 | -              |
| O46    | `pages/apps/conversation`    | M    |             0 / 45 | CP-C06a, CP-C07a, O07, SH-S44  | CC-U06, CC-U07 |
| O06    | `pages/workboard`            | S    |             0 / 40 | AP31, X-PLUGIN                 | -              |

## Files with one owner

Several units need to change these files. Only the owner edits them; everyone else sends the change to the owner.

| File                                                             | Owner                                                                                                         |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `src/app/app.routes.ts`, `core/routing/`                         | SH-S02                                                                                                        |
| `scripts/substitutes.json`                                       | SH-S01. The unit that writes a replacement file keeps it in its own folder                                    |
| `package.json` and the lockfile                                  | SH-S01. Every package of the original UI is installed since 2026-12-25, 08:56, in the version of the original |
| `src/app/chat/contracts/`                                        | CP-C01a creates it; then one file per unit, owned by that unit                                                |
| Bridge file for original CSS variables (`../ui-style-policy.md`) | SH-S05                                                                                                        |

Two folders have similar names on purpose: `chat/` (CP) holds components that new-session, custodian and the docks also use, and `pages/chat/` (CC) holds the chat page.

## Substitutes with the most effect

A substitute is an Angular version of one module, listed in `scripts/substitutes.json`. 74 exist on 2026-12-25, the four in this table included. The counts below are from the review, when ten existed: 527 of 2,414 `.ts` modules (128,410 lines) could not be imported. Lines freed are counted in this order, each after the ones above it.

| Module in `ui/src`                                | Owner                             | Lines freed |
| ------------------------------------------------- | --------------------------------- | ----------: |
| `components/confirm-dialog.ts`                    | SH-S06                            |       7,330 |
| `lib/reactive/observers.ts`                       | SH-S01                            |       4,570 |
| `components/markdown-live-loader.ts`              | SH-S12                            |       4,529 |
| `components/native-link-menu.runtime.ts` (1 line) | SH-S01; SH-S24 registers the view |       4,171 |

The review counted 379 modules (77,969 lines) that stay blocked with 22 substitutes. Nobody has counted again since. `pnpm check:imports --list` shows what can be imported now.

## Decisions still open

1. **First-release scope:** the table above. The user decides.
2. **Native plugin views:** settled on 2026-12-25. A native view is a function that draws into an element it receives, and each bundle brings its own framework. The Angular host keeps that contract and loads the built bundles unchanged; no package is needed.
3. **Packages:** decided on 2026-12-25. The user had all of them installed: `qrcode`, `@panzoom/panzoom`, `@codemirror/*`, `@lezer/highlight`, `ghostty-web`, `@openclaw/libterminal`, `@google/genai` and `pele`; at 21:00 also `@novnc/novnc`, `@modelcontextprotocol/client`, `@modelcontextprotocol/ext-apps`, `@1password/save-button` and `@resvg/resvg-js`. See "Packages installed on 2026-12-25" below.
4. **Accent colour:** Carbon blue, which is the default now, or the original red.
5. **Default typeface:** Instrument Sans, which is the default now, or IBM Plex.

## Requests between the workflows, 2026-12-25, 10:55

**Since 15:50 a second workflow (`wf_3fc6de8a-101`) works beside the chat workflow.** It builds `docks/link-reader`, `docks/browser`, `docks/desktop`, `features/openclaw-id`, `shell/native` and `pages/new-session/palette`, settles the shell, dialog and label points listed below, and owns `builders/`, `angular.json`, `src/index.html`, `src/main.ts`, `core/bootstrap` and `mock/` for the service worker, the build id, the boot frame, the favicon and more mock answers. Reviewers and the integrator of the chat: leave those points to it, and re-read a file in `shell/` or `core/` right before an edit.

Settle what is addressed to you, then delete the line. The full texts are in the journals.

- **Chat pane:** call `registerChatCommentViews(inject(EnvironmentInjector))` once and undo it on destroy; mount `ChatCommentController` in `.chat` and `ChatCommentPins` in `.chat-thread` (class `chat-thread--comment-pins`); provide `CHAT_NOTICE_NEIGHBOURS` (plugin notice, skill card, plugin surface `run-failure-feedback`); `prepare` in `pages/chat/pane/pane-retry-timer.ts` must track what it reads, as the source does; provide `provideTranscriptViews` and use `app-realtime-talk-conversation` for rows of the kind `realtime`. Above the panes provide `provideDetailPanel()` and `provideSessionFilesPanel(detailFileViewer)` (`chat/side-panel/viewers/registration.ts`, `chat/side-panel/files/registration.ts`; the second one brings the file editor) and `provideChatTerminalPanel()`, imported from `docks/terminal/pane-terminal.ts` and not from its `index.ts`, which would load the panel with the page. Put `provideChatTranscript()` into the component in which `createTranscript()` runs. Afterwards check a diagram, the QR code of the sharing panel, the file editor, dictation and Talk in the running page.
- **Message bubble, composer, command palette:** message attachments take the templates `sentComments` (`openclaw-chat-sent-comments`) and `comments` (`app-chat-selection-annotations`). The bubble brings the styles of `.chat-group`, `.chat-bubble`, `.chat-group-footer__meta` and the avatar variables. The transcript brings the containers `chat-conversation` and `chat-transcript`.
- **Composer and session menus:** use `app-mcp-server-dialog` of `pages/config/mcp` and `LibraryPinRead` of `pages/skills/library/library-pin-read.ts` instead of second versions.
- **New session page:** mount `app-direct-dictation-controls` and `app-composer-dictation-status` of `chat/voice`, and bring the `.new-session-page` rules of the welcome view.
- **Shell and terminal:** `cds-button` with a plain text label and `slot="icon"` collapses; wrap the label in a `<span>`. The pages are done. Left: `docks/terminal/terminal-session-menu.html`, `shell/login/login-start.ts` and `shell/login/login-status.html`.
- **Shell:** `page-slot.ts` clears `style.display` of the page it shows, so a page sets its own display with a CSS rule and never with a host binding. `connectControlUiFavicon` has no caller. `app.routes.spec.ts` ("loads a component for every route group") loads more than 60 chunks in one test. It takes 2 seconds on an idle computer and passed the limit of 5 seconds twice while other builds ran: give it a longer limit.
- **Dialogs:** `ConfirmDialogOptions.details` takes text or a template. `pages/sessions/state/operations/bound-automations.ts` needs a component with inputs there to show `BoundAutomationCards`; it lists the automations as text now.
- **Integrator of the chat and the shell:** with forced colours the top bar on phones has no background, so page text shows through; at 400 px the "Reconnecting" pill touches the page; settings pages have 8 px more margin on the right than on the left on phones. Dictation and Talk need a check in the running chat page, and `@google/genai` must stay out of the first load.
- **Integrator of the chat and the shell:** add the `originalStyles` of those reports to the Record table of `docs/ui-style-policy.md`. The rows of the pages are in, and `src/gallery/sections.ts` lists every section.

Added at 19:50, from the reports of the docks, the start and the mock (`wf_3fc6de8a-101`):

- **Reviewers of the chat:** `isIcon()` in `chat/side-panel/region/panel-icons.ts` accepts a DOM element, and one such icon takes down the whole chat page: check `Array.isArray(value.children)`, with a test. `chat/details/environment/styles/activity-pills.css` loads its picture from `./chat-activity-pills-atlas.png`, which breaks below `/chat/...`. The count of loader calls in `session-snapshot-prewarm.spec.ts` can be the one of the source again.
- **Integrator of the chat:** four cases of `src/app/app.spec.ts` still expect the former placeholder of the chat page, and their gateway needs an answer for `sessions.messages.subscribe`. `ARCHITECTURE.md`: the service worker, the boot frame and the favicon are ported now; `registerChatBrowserPanelView()` is settled by `provideChatBrowserPanel()`; the build ends with `builders/control-ui-output.mjs`; the outlet hides pages with the `hidden` attribute; `docks/{browser,desktop,link-reader}`, `shell/native`, `features/openclaw-id` and `pages/new-session/palette` exist.
- **A third workflow (`angular-plugins-and-boards`)** builds `shared/plugin-host`, `pages/plugin`, `pages/workboard`, `shared/mcp-app`, `shared/board`, `pages/dashboards` and `pages/apps/conversation`, and opens the gateway connection before the app has loaded (`core/runtime`, `src/main.ts`). Leave those to it.

Settled at 15:00: the terminal dock (`app-shell-terminal`) is part of the shell and of its spec, the review of edited files is mounted in `openclaw-shell-hosts`, the terminal window reports to `ReadinessService`, a session start that fails keeps the chips of its draft, `qrcode` and `p-retry` are allowed CommonJS dependencies, and `schedulePairingQrExpiryRefresh` has its spec beside the message bubble. Still without a dialog: the reset of an OpenClaw ID, which shows `app-qr-code`.

First load, measured at 15:00 on a production build of the whole app: 1.27 MB, after 1.46 MB. One number that `ui/src` reads from the schemas of the protocol had brought all of typebox (225 kB); `core/substitutes/sessions-patch.ts` has that number now. The build fails at 1.50 MB, so keep the views of the chat page out of the first load.

Settled at 10:55: the pairing dialog (`DEVICE_PAIRING_VIEW`), `ROLE_MAKE_PERMANENT_DIALOG`, the scripts `test:source:access` and `test:source:talk`, the back arrow of the top bar, and `testing/` folders in the application build (excluded in `tsconfig.app.json`).

## Units interrupted on 2026-12-25, 08:48

A usage limit stopped 14 agents in the middle of their unit, and the ones that ran beside them in the chat workflow were started again at 09:10. If your unit's folder already holds files newer than its logic, an earlier agent with the same task wrote them: read them first, keep what is right, and continue from there instead of starting over. Nobody reviewed or finished them.

Chat and shell: `notices-comments`, `side-region`, `side-files`, `chat-header`, `terminal-view`, `rich-cards`, `composer-shell`. Pages: `config-appearance`, `systems-cloud`, `profile-portals`. The other interrupted units had not written anything.

### Interrupted again at 17:45

The computer's Claude Code process ended and cut off two agents; both start again with the same task. Most of their work is on disk, so do not start over. First read what is there, then the end of the earlier agent's log (its last texts and commands say what was open), then finish, test and report.

- `chat-pane`: `pages/chat/{chat.page.ts,conversation,page-view,pane-view,panels,view,testing}`. The pane works in Chromium; it was checking the phone sheet, the hand-over from `/new` and the menus of the footer. Log: `agent-a4d824494fca651a3.jsonl` of the workflow `wf_0426976c-4dd`; scripts and pictures: `chat-pane` in the scratch folder.
- `openclaw-id-people`: `features/openclaw-id/{people,setup}` and the connection to Access, which was just written. The setup flow (S48) is written too, with specs. It was about to format, type-check and test all of it and to look at it in the browser. Log: `agent-a120348cd8f55a1d3.jsonl` of the workflow `wf_3fc6de8a-101`; scratch folder `openclaw-id-people`.

Check that no file they were formatting was left half written.

## Packages installed on 2026-12-25

Instructions that call one of these packages missing, or a feature unavailable because of it, are out of date. The user asked for all of them, in the versions of the original, connected to their features. The modules of `ui/src` that import them can be used through `@ui/*`.

| Feature                                                        | Package                                                                   | Connected by                                                                                                                                         |
| -------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Terminal                                                       | `ghostty-web` (with the patch of the repository), `@openclaw/libterminal` | `TERMINAL_RENDERER` in `docks/terminal/renderer.ts` is the real emulator now                                                                         |
| Image viewer                                                   | `@panzoom/panzoom`                                                        | `shared/lightbox`                                                                                                                                    |
| File editor, colours of diffs, people as chips in the composer | `@codemirror/*`, `@lezer/highlight`                                       | the workflow "connect-packages" (`FILE_EDITOR`, `DIFF_SYNTAX_RUNTIME`, `chat/composer/editor`; `composer-editor.css` brings the styles of the chips) |
| QR codes                                                       | `qrcode`                                                                  | the same workflow (`shared/ui/qr-code.ts`; public link of a session)                                                                                 |
| Diagrams                                                       | `pele`, through `packages/mermaid-renderer`                               | the same workflow (`provideContentViews()`; `builders/diagram-scripts.mjs` writes the scripts of the frame, their hashes and `diagram-NOTICE.txt`)   |
| Voice, Gemini included                                         | `@google/genai`                                                           | the same workflow (`chat/voice`, `pages/config/talk`); CP-C12a, CP-C12b, CM-U16 and CM-U17 are therefore part of the first release                   |

**Five more since 21:00**, each in the version of the original. The workflow `angular-connect-five-packages` connects them; leave these connections to its agents (`connect-novnc`, `connect-mcp-apps`, `connect-1password`, `connect-preview-picture`) and build on the real modules:

- `@novnc/novnc` (with the patch of the repository): the screen in `docks/desktop`.
- `@modelcontextprotocol/client` and `@modelcontextprotocol/ext-apps`: the running app in `shared/mcp-app`. Boards and the Apps page use `LazyMcpAppView`, which now shows the app instead of the module error.
- `@1password/save-button`: the recovery kit in `features/openclaw-id/setup/kit`.
- `@resvg/resvg-js`, for the build only: `social-card.png` in `builders/control-ui-output.mjs`.

Added at 21:00, from the reports of `early-start` and `openclaw-id-people`:

- **`src/main.ts` may import neutral modules only.** Angular and the app belong in `src/main.runtime.ts`. `builders/control-ui-output.mjs` checks the limit of 1.50 MB, because the budget in `angular.json` sees only the entry now; a moved or renamed file of its list `BOOT_ENTRIES` must be changed there.
- **Integrator of the chat, `ARCHITECTURE.md`:** the early gateway connection, the opening page, the service worker and the boot frame are ported. Describe `features/openclaw-id/{people,setup}`, which are finished.
- **Chat pane:** keep `boot.selection` and `boot.scroll` together with `focusPending` in `pages/chat/pane/pane-handoff.ts` and apply them when the message box is connected. `/new` needs `ChatDialogs`, or "invite someone new" in its mention menu fails.
- **Plugin host:** `core/runtime/application-context.spec.ts` still expects that native plugins are refused.
- Take `AUTOMATION_RESULT_READER` from `pages/cron/state/result-reader.token`, not from `cron-context`, or the automations return to the first load.

## State of the code on 2026-12-25, 15:30

The login page, the shell with its sidebars, and every page of the settings and of the operator work against the mock gateway. Not built yet:

| Address                                    | Shows now                                                | Missing                                                                          |
| ------------------------------------------ | -------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `/chat`, `/dashboard`                      | a plain placeholder                                      | the pane component in `pages/chat`; its parts exist in `chat/` and `pages/chat/` |
| `/dashboards`, `/workboard`                | "Not available in this version", with the way to Chat    | the units themselves; the sidebar still links to them                            |
| `/plugin`                                  | the state of the plugin and why its panel is unavailable | a host for the native views of plugins (decision 2)                              |
| `/focus/dashboard`, `/desktop`, `/browser` | a message                                                | their docks; `/focus/terminal` works                                             |
| `/systems`, "View screen"                  | says that it cannot load                                 | `SYSTEMS_DESKTOP_VIEW` (`docks/desktop`)                                         |
| `/settings/profile`, OpenClaw ID           | hidden                                                   | `OPENCLAW_ID_LINKER` (`features/openclaw-id`)                                    |

"Logic done" means that the state, its actions and its tests exist, as reported by the agent that wrote them. The chat and shell units of 2026-12-25 were also read against the original by a second agent. The rows of the pages (O, CM, AP) were brought up to date at 15:30, the rows of CC and CP and most of SH are from 06:26. For the others nobody compared the folders line by line with the unit's file list. Do that before closing a unit.

| Unit                   | Folder                                                                        | Logic            | Still missing                                                                                                         |
| ---------------------- | ----------------------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------- |
| SH-S01                 | `core/adapters`, `core/state`, `core/substitutes`                             | done             |                                                                                                                       |
| SH-S02                 | `core/routing`, `core/navigation`                                             | done             |                                                                                                                       |
| SH-S03                 | `core/gateway`, `core/settings`, `core/i18n`, `core/runtime`                  | done             |                                                                                                                       |
| SH-S04                 | `core/runtime`, `core/bootstrap`                                              | done             | service worker, boot frame and the other points under "Not ported from the original start" in `../../ARCHITECTURE.md` |
| SH-S06                 | `core/dialogs`, `core/toasts`, `shell/hosts`                                  | done             | dialogs for group defaults and mention invitations                                                                    |
| SH-S12                 | `shared/content`                                                              | partly           | link reader, views                                                                                                    |
| SH-S19                 | `shared/session-view`                                                         | partly           | started for the sidebar: presentation and viewers; the rest and the views                                             |
| SH-S20                 | `shell/outlet`                                                                | done, with views |                                                                                                                       |
| SH-S21                 | `shell/root`                                                                  | done             | views of approval, question and focus documents                                                                       |
| SH-S22                 | `shell/login`                                                                 | done, with view  |                                                                                                                       |
| SH-S23                 | `shell/frame`                                                                 | done, with views |                                                                                                                       |
| SH-S26                 | `shell/sidebar/session-data`                                                  | done             |                                                                                                                       |
| SH-S27                 | `shared/session-actions`                                                      | done, with views |                                                                                                                       |
| SH-S30                 | `shell/sidebar/catalogs`                                                      | done, with views |                                                                                                                       |
| SH-S33                 | `shell/updates`                                                               | done, with view  | nothing opens the dialog before the updates page or the sidebar card                                                  |
| SH-S36                 | `shell/pairing`, `pages/devices/pairing`                                      | done, with view  |                                                                                                                       |
| SH-S38                 | `shell/shortcuts`                                                             | done, with view  |                                                                                                                       |
| SH-S39                 | `docks/terminal`                                                              | done, with views |                                                                                                                       |
| CC-U01                 | `pages/chat/platform`                                                         | done             |                                                                                                                       |
| CC-U02                 | `pages/chat/run-engine`, `pages/chat/live-events`                             | done             |                                                                                                                       |
| CC-U03                 | `pages/chat/send-engine`                                                      | done             | failed-reply view                                                                                                     |
| CC-U04                 | `pages/chat/composer-state`                                                   | done             | views; Gemini voice needs a package                                                                                   |
| CC-U05                 | `pages/chat/thread-model`                                                     | done             |                                                                                                                       |
| CC-U06                 | `pages/chat/route-page`                                                       | done             | pane layout in the page, views of its states                                                                          |
| CC-U07                 | `pages/chat/pane`                                                             | done             | pane component, composer view                                                                                         |
| CC-U08                 | `pages/chat/session-features`                                                 | done             | views; dialogs for project, worker stop and placement                                                                 |
| CC-U09                 | `pages/chat/panels`                                                           | done             | side region view and the views of the panels                                                                          |
| CC-U10                 | `pages/chat/view`                                                             | done             | views                                                                                                                 |
| CP-C01a, CP-C01b       | `chat/transcript/engine`, `chat/transcript/view`                              | done             | message views, menus, popovers; scrolling in a real browser is untested                                               |
| CP-C03c                | `chat/media/previews`                                                         | done             | views                                                                                                                 |
| CP-C05a, CP-C05b       | `chat/composer-menus`                                                         | done             | views                                                                                                                 |
| CP-C06b                | `chat/composer/editor`                                                        | done, with view  | nothing in the chat page mounts it                                                                                    |
| CP-C07a, CP-C07b       | `chat/model-controls`                                                         | done             | views                                                                                                                 |
| CP-C08a, CP-C08b       | `chat/questions-approvals`                                                    | done             | views                                                                                                                 |
| CP-C09b, CP-C09c       | `chat/side-panel/files`, `chat/side-panel/viewers`                            | done             | nothing in the chat page mounts them                                                                                  |
| O01 to O03, O05        | `pages/lobsterdex`, `logs`, `debug`, `terminal`                               | done, with views |                                                                                                                       |
| O04                    | `pages/debug/overlay`                                                         | done, with view  | `DebugOverlayMount` is mounted only by the debug page; the shell has to mount it                                      |
| O07, O46               | `pages/apps`                                                                  | gallery done     | the conversation with an MCP app (O46)                                                                                |
| O08 to O11             | `pages/sessions`                                                              | done, with views | cards of the bound automations in the archive question                                                                |
| O12, O13, O39          | `pages/worktrees`, `portals`, `projects`                                      | done, with views |                                                                                                                       |
| O14, O15               | `pages/meetings`                                                              | done, with views |                                                                                                                       |
| O17, O18               | `pages/systems`                                                               | done, with views | the remote desktop, `SYSTEMS_DESKTOP_VIEW`                                                                            |
| O19 to O31             | `pages/cron`, `activity`, `usage`                                             | done, with views |                                                                                                                       |
| O32 to O37             | `pages/new-session`                                                           | done, with views | another workflow owns it                                                                                              |
| O40 to O45             | `pages/cloud-workers`, `profile`                                              | done, with views | `OPENCLAW_ID_LINKER`                                                                                                  |
| O06, O16               | `pages/workboard`, `dashboards`                                               | no               | everything; the pages say that they are not available                                                                 |
| CM-U06 to CM-U21       | `pages/config`, `pages/plugins/credentials`                                   | done, with views | Talk (CM-U16, CM-U17) belongs to another workflow                                                                     |
| CM-U22 to CM-U26       | `pages/model-providers`, `model-setup`                                        | done, with views |                                                                                                                       |
| CM-U27 to CM-U36       | `pages/search`, `secrets`, `labs`, `about`, `connection`, `device`, `devices` | done, with views |                                                                                                                       |
| AP01, AP04             | `pages/approvals`, `memory-import`                                            | done, with views |                                                                                                                       |
| AP05 to AP11           | `pages/agents`                                                                | done, with views |                                                                                                                       |
| AP07, AP33 to AP37     | `pages/plugins`                                                               | done, with views |                                                                                                                       |
| AP12 to AP15           | `pages/skills`                                                                | done, with views | the hovercard of the link reader                                                                                      |
| AP16 to AP20           | `pages/skill-workshop`, `roles`, `access`                                     | done, with views |                                                                                                                       |
| AP21 to AP23           | `pages/templates`                                                             | done, with views |                                                                                                                       |
| AP25, AP27, AP29, AP30 | `pages/channels`                                                              | done, with views | the native settings views of plugins (AP32)                                                                           |
| AP24, AP26             | `pages/custodian`                                                             | done, with views | another workflow owns it                                                                                              |
| AP28, AP31, AP32       | `pages/plugin`                                                                | no               | the host for native views of plugins and Logbook                                                                      |
| X-GITHUB               | `features/github-connections`                                                 | done, with views |                                                                                                                       |

The shared views on Carbon (`shared/carbon`, `ui`, `dialogs`, `floating`, `brand`, `select`, `panel`, `settings-kit`, `lightbox`, `content-views`, `identity`, `model`, `step-dialog`, `config-form`, `cards`) and `src/gallery` are written. Another workflow was still reviewing and changing them at this time. Read `../carbon-usage.md` before writing a view.

**First in line:**

1. **The chat page**, whose pane also draws `/dashboard`. The settings start there too: `/settings` leads to `/chat`.
2. The missing units in the first table.
3. `sw.js` and `OPENCLAW_CONTROL_UI_BUILD_INFO`, without which the pages About and Updates cannot tell the version of the web app.
4. More methods in the mock gateway. By itself it does not offer what the pages Agents, Access, Portals, Secrets, Memory, Templates and Updates read, so they show their message about missing access.

`../../ARCHITECTURE.md` says under "Root and shell" and "Chat" what each of these views has to call.

Checked together on this date, on the whole tree:

- `pnpm check:imports` (4,162 files), `pnpm check:types` (app, specs, gallery) and `pnpm build` pass.
- `pnpm test`: 14,202 tests in 1,012 files pass.
- `pnpm test:source`: 3,667 tests in 216 files pass and 90 are skipped, 69 of them in `new-session` because they work a Solid view.
- `pnpm test:build`: 49 tests pass.
- The production build in headless Chromium against the mock gateway: 68 addresses at 400 and 1280 px in light and dark. No sideways scrolling, no untranslated keys. The only failed request is a picture that the mock does not have.
- A task on each of 28 pages, worked by keyboard alone at 400 and 1280 px in the development build, with answers of the gateway prepared by a script.

The build warns about size:

- The first load is 1.27 MB, 271 kB over the budget of 1.00 MB and close to the limit of 1.50 MB. The largest parts were Angular core (191 kB), the session stores of `ui/src` (176 kB), typebox (165 kB) and the router (92 kB) when they were last measured.
- Eight component stylesheets exceed 8 kB, at most by 9 kB: `markdown-code.css`, `markdown-text.css`, `select-picker.css`, `composer-chips.css`, `activity-pills.css`, `rail-items.css`, `meetings.css` and `processes-panel.css`. `angular.json` warns at 8 kB and fails at 20 kB.

The mock gateway answers with prepared data, so this does not prove the pages against a real gateway. Nothing was tried in Safari or Firefox, or with a screen reader.

## What this review did not check

- The unit sizes and waves above are from 2026-12-24 and were not counted again.
- Dependencies come from static imports plus the specs. Behaviour that runs through events or shared storage can add more.
- Files with three or fewer imports into a unit outside the shell foundation are listed under "Also uses", not under "Needs". If one turns out to be large, treat it as a need.
- CSS was counted, not read. 80 of the 168 files in `ui/src/styles/` are named in no spec; the unit that ports a screen must look for its styles there.
- Test files were matched by name, not read.
