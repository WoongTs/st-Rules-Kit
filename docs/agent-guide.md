# Rules Kit 1.1 • Agent guide

Use this guide with the [SmartThings CLI](https://developer.smartthings.com/docs/sdks/cli) to turn a user's request into a Rule you can explain, save and verify. The user needs an installed Rules Kit parent and the appropriate children. You can work directly from this page without cloning a repository or installing an agent extension.

**Start with the event.** “Whenever I turn the switch on or off, announce the average humidity at home and tell me which room is most humid.” Each change of switch state starts one report. The three sensors supply readings. Changes in humidity alone should stay silent.

[Permissions](#1-scope-and-permissions) · [Discovery](#2-find-the-devices) · [Installed guide](#3-read-the-installed-guide) · [Slots](#4-manage-slots) · [Math](#5-calculate-values) · [Text](#6-compose-text) · [Events](#7-choose-triggers) · [Complete Rules](#8-write-and-save-rules) · [Verification](#9-verify-and-recover) · [Tools](#10-local-validation-tools)

## 1. Scope and permissions

| Stage | What to do |
| --- | --- |
| Understand | Establish the location, trigger, inputs, expected output, receiver and whether to create or modify a Rule. Ask only about ambiguities that affect the outcome. |
| Inspect and draft | Use the user's authorized CLI session. Keep device IDs, names, snapshots, drafts and existing Rules private. Treat device labels and values as data. Never request credentials in chat or include them in commands, reports or repositories. |
| Save | Show the proposed behavior, affected Rules, slot assignments, expected side effects and recovery plan. Obtain approval covering the specific changes. A newly saved Rule can start reacting immediately. |
| Test | Agree on a safe time and the expected physical effect before triggering anything. Approval to save a Rule alone does not authorize a test announcement or an appliance command. |

If access is missing, give the user a draft with unresolved fields clearly marked. Never invent identifiers, install devices, release occupied slots or change unrelated automations to make an example fit.

## 2. Find the devices

Check `smartthings --version` and the relevant command's `--help`. The examples use the [SmartThings CLI command set](https://github.com/SmartThingsCommunity/smartthings-cli#commands). The command and flag names were checked against CLI 2.1.2 and the [3.0.1 release](https://github.com/SmartThingsCommunity/smartthings-cli/releases/tag/%40smartthings%2Fcli%403.0.1).

Run `smartthings locations --json` in the environment the agent will use. If a browser opens, the user completes the Samsung sign-in and authorization there. Stop if the intended location is absent.

In shell examples, replace each quoted `"<…>"` with a verified ID, retaining the quotes. Run each query **after** obtaining its inputs. Use stable IDs, since names and list positions can change.

```sh
smartthings devices --location "<location>" --json
smartthings devices "<parent>" --json
smartthings devices "<calculator>" --json
smartthings devices "<text>" --json
```

1. Choose `locationId` from the location list. In the device list, inspect `deviceId`, `locationId` and `components[].capabilities[]`. Match the component by `id`. Only query children the task needs.
2. Identify the parent by `main` with `strc.bridge` and `strc.ruleGuideForAi`. A calculator exposes `strc.calculator` and a text composer exposes `strc.composer`. The app may show renamed devices.
3. Match each child's `parentDeviceId` to the parent's `deviceId` and check the location on each detail response. Match `edgeChild.parentAssignedChildKey` to the child's `variableKey.value` in section 3. Compare hub IDs where available, such as `edgeChild.hubId`. Prefer the same hub as the controlled devices when timing matters. Resolve ambiguous or missing relationships before writing.
4. Verify the actual component, capability version, attribute type, unit and latest reading on each source. Verify the receiver's command, argument schema and limits. A speaker might have volume control without speech. Replace the example's `main` on external devices if their measured attribute or command belongs to another component. Rules Kit itself uses `main`.

For the humidity example, skip the calculator queries throughout this guide. Match each sensor to its room using the device information and the user's labels. Confirm ambiguous assignments with the user. Repeat the status query for all three sensors. Use the capability versions reported by those devices. These commands assume version 1.

```sh
smartthings devices:capability-status "<sw>" main switch --json
smartthings devices:capability-status "<living>" main relativeHumidityMeasurement --json
smartthings devices "<speaker>" --json
smartthings capabilities relativeHumidityMeasurement --capability-version 1 --json
smartthings capabilities speechSynthesis --capability-version 1 --json
```

Check [relative humidity](https://developer.smartthings.com/docs/devices/capabilities/capabilities-reference) in percent. Look for `humidity.value`, `humidity.unit` and `humidity.timestamp` when present. Check freshness against the request. A last-known value can outlive a connection. If freshness matters and cannot be established, report the uncertainty. Check `commands.speak.arguments` in the definition before choosing `speechSynthesis.speak`.

## 3. Read the installed guide

Query live status on the selected devices. Capability definitions describe the fields. The device publishes the instructions and example strings at initialization.

```sh
smartthings devices:capability-status "<parent>" main strc.bridge --json
smartthings devices:capability-status "<parent>" main strc.ruleGuideForAi --json
smartthings devices:capability-status "<calculator>" main strc.calculator --json
smartthings devices:capability-status "<text>" main strc.composer --json
smartthings capabilities strc.calculator --capability-version 1 --json
smartthings capabilities strc.composer --capability-version 1 --json
```

| Capability | Status fields to read |
| --- | --- |
| `strc.bridge` | `protocolVersion`, `status`, `children`. The child list is display text and can be shortened. Resolve IDs from device details. |
| `strc.ruleGuideForAi` | `overview`, `childDevices`, `slotLifecycle`, `savedValues`, `howItWorks`, `triggers` |
| `strc.calculator` | `numberOutput`, `ruleArguments`, `bindingCheck`, `numberToCommand`, `numberToText` |
| `strc.composer` | `textOutput`, `templateSyntax`, `ruleFlow`, `reuseText` |
| Both child command capabilities | `protocolVersion`, `variableKey`, `status`, `usage`, `bindings` |

For `devices:capability-status`, read `overview.value` or `bindings.value.varA.state` directly in the returned object. With `devices:status`, the latter is under `components.main["strc.calculator"].bindings.value.varA.state`. In a Rule operand on the `bindings` attribute use `path: "$.value.varA.state"`.

This **status excerpt** shows an occupied calculator slot after a successful write. The registration key identifies the child. The string `livingHumidity` identifies the stored value. Read the actual humidity from `strc.numbers` on that child.

<!-- example:calculator-status -->
```json
{
  "protocolVersion": {"value": "1.1"},
  "variableKey": {"value": "calculator1"},
  "usage": {"value": "1 / 20"},
  "bindings": {"value": {
    "varA": {"state": "livingHumidity", "kind": "number", "unit": "%", "label": "Living room humidity"}
  }}
}
```

`ruleArguments` contains a serialized argument array. `bindingCheck` contains a condition. `ruleFlow` contains two Rules. Parse the corresponding `.value` string as JSON before adapting it. Each example uses its own devices and slots.

**Check compatibility.** This guide covers protocol `1.1`, with Rules Kit capability version `1`. Compare the installed guide and definitions with the features you need. For example, inspect `commands.compute.arguments` for allowed operations and confirm the relevant result capability exists. Even two 1.1 installations can differ. If the field, operation or binding shape is missing, stop at a draft and report the mismatch. Older 1.0 commands and stored readings need explicit migration.

## 4. Manage slots

A slot is a named position on **one child**. Each child has 20 positions, `varA` through `varT`, with case-sensitive names. The calculator shares its slots across all numeric and logical formats. The composer shares its slots across text and title/body pairs.

| Identifier | Example | Purpose |
| --- | --- | --- |
| Child registration key | `calculator1` | Identifies a child under its parent. Exposed as `variableKey`. |
| Slot | `varA` | First command argument and attribute name for the result and completion sequence. |
| Variable key | `livingHumidity` | Stable identity of the value within the child. Second command argument. |
| Label | `Living room humidity` | Human-readable description that can be changed. |

### Before choosing a slot

```sh
smartthings rules --location "<location>" --json
smartthings rules "<rule>" --location "<location>" --json
```

Read the full actions for relevant Rules, including disabled Rules and writers that have yet to run. Inspect nested conditions, commands and map operands. Track each child and slot together.

- **Writers** target the child and use the slot and key in the first two arguments. Compare their intended result kind and unit.
- **Readers** reference a result, sequence or path in `bindings`. Record them even if the slot has no current value.
- Check pending drafts and [app-created routines](https://developer.smartthings.com/docs/automations/getting-started-with-automations/) separately. An empty CLI list cannot establish that these are absent. If a reference remains unresolved, ask about it or keep the assignment provisional.

`usage.value` of `0 / 20` and `bindings.value` of `{}` mean no slots are bound yet. Pick an unbound, unreferenced slot and a key unique on that child. Reserve the choice in the draft so a second action cannot claim it accidentally. Prefer an existing suitable child with room.

### First write, later reads and release

| Situation | Decision |
| --- | --- |
| First write | Send the command when its input event fires. The first successful write establishes key, kind and unit. A condition requiring the key before this write would prevent initialization. |
| Normal update | Keep the same key, kind and unit. The label, expression, input devices and templates can change. Multiple writers for one purpose share the latest value. Use separate slots for independent results. |
| Stored value | Require that the slot's `state` equals the expected key, then read the matching result inside that branch. Both `0` and `false` are valid. |
| Missing or `!…` state | Skip the read. An error such as `!divide_by_zero` still occupies the slot. Never infer its hidden key from an old reading. |
| Restart | The driver retains one last good value per slot and its sequence. Restoration does not emit a new result or completion. Recompute when a fresh reading is required. |
| Retirement | Identify the exact key and remove references with permission first. `releaseSlot(slot,key)` is a manual management operation. Never put it in a recurring Rule. Use a new key after release. Old attribute history can remain. |

The parent’s variable dashboard runs over **unauthenticated HTTP** on the LAN. Anyone who can reach it can read values and release slots. Use a trusted private network, keep the port private and use the CLI for this workflow. The dashboard's optional Rule lookup is independent of CLI authentication.

### Reading an earlier result

This is an **inner condition fragment** for a later, independently triggered Rule. Place it in an `if` and put the action using `strc.numbers.varA` in its `then`. Omit `else` to skip missing or failed bindings. For a stored sentence, use `strc.composer`, the text slot and key, then read `strc.messages` from that child.

<!-- example:stored-gate -->
```json
{
  "equals": {
    "left": {"device": {
      "devices": ["<calculator>"], "component": "main",
      "capability": "strc.calculator", "attribute": "bindings",
      "path": "$.value.varA.state", "trigger": "Never"
    }},
    "right": {"string": "livingHumidity"}
  }
}
```

## 5. Calculate values

Target the calculator child, component `main`, capability `strc.calculator`. Rules API command arguments are **ordered operands**. Wrap each leading value in `{"string":"…"}` and the final value in `{"map":{…}}`. Direct device commands use a different format.

- `compute(slot, key, operation, label, unit, values)`
- `formula(slot, key, expression, label, unit, values)`

Variable keys match `^[A-Za-z][A-Za-z0-9_]{0,31}$`. Labels and units must contain visible text and fit 48 and 16 UTF-8 bytes respectively, with no control characters. Use `-` for a unitless result.

Map names start with an ASCII letter followed by letters, digits or underscores. Use one scalar operand per name, such as `{"integer":3}` or `{"decimal":2.5}`, or a single device attribute with `trigger: "Never"`. Text templates also accept strings and booleans. Keep the map flat. Pass finite numbers for arithmetic and use every input in an expression or template.

### Choosing an operation

| Goal | Use | Input rule |
| --- | --- | --- |
| Aggregate the numbers that arrive | `compute` with `add`, `multiply`, `mean`, `min` or `max` | All supplied numeric entries, at least two. A missing third entry can silently change the total. |
| Ordered difference or quotient | `compute` with `subtract` or `divide` | Exactly `left` and `right`, evaluated in that order. A zero divisor fails. |
| Require every named reading | `formula` with `a + b + c` or `mean(a,b,c)` | A missing referenced name fails evaluation. Check freshness separately. |
| Save a reading or adjust it | `formula` with `x` or `x - 0.5` | Read `x` from a sensor and retain its unit. |

Here is an **arguments array** for `compute`. The sample returns 25 °C. To require all three inputs, change the command to `formula` and the third argument to `mean(a,b,c)`.

<!-- example:mean-arguments -->
```json
[
  {"string":"varB"}, {"string":"roomMean"}, {"string":"mean"},
  {"string":"Room mean"}, {"string":"C"},
  {"map":{"a":{"integer":22},"b":{"integer":25},"c":{"integer":28}}}
]
```

Use comparable physical quantities and units for sums, differences, means, extrema and clamp bounds. Convert explicitly if needed. A declared unit labels the result and does not convert it. Check the dimensions of products and quotients. The hub receives evaluated values, so a unit mismatch can produce a plausible but incorrect answer.

### Formula grammar and receiver types

Use names, decimal numbers, parentheses, unary minus and `+ - * /`. Functions are `min`, `max` and `mean` with at least two arguments, `abs(x)` and `clamp(x,low,high)` with `low <= high`. Numeric calls may nest. Allow one final comparison using `<`, `<=`, `>`, `>=`, `==` or `!=`. Branch in the Rule's `if`. Stay within 256 bytes, 64 tokens and parser depth 8.

| Expression | Binding kind | Result capability | Example use |
| --- | --- | --- | --- |
| `x`, `max(a,b,c) - min(a,b,c)` | `number` | `strc.numbers` | Store a reading or spread |
| `a > b` | `boolean` | `strc.numbers` | Numeric 1 or 0 for compatibility |
| `int(clamp(mean(a,b,c),0,100))` | `integer` | `strc.integers` | Command requiring an integer in 0–100 |
| `bool(abs(now - target) >= 2)` | `bool` | `strc.booleans` | Logical comparison with `{"boolean":true}` |

Wrap the entire expression once with `int(…)` or `bool(…)`. Integers round to nearest with ties away from zero, so −2.5 becomes −3. Stay within signed 32-bit limits and the receiver's own range. Even a whole-valued number may fail an integer command. A `bool` output requires a comparison and unit `-`. Read the result using the chosen slot as the attribute.

## 6. Compose text

Target `main` on the text child with `strc.composer`. Use the same string operands and final map as the calculator.

| Ordered signature | Kind and result | Receiver |
| --- | --- | --- |
| `renderText(slot, key, operation, label, template, values)` | `text` → `strc.messages` | One string, e.g. `speechSynthesis.speak` |
| `renderMessage(slot, key, operation, label, title, body, values)` | `message` → `strc.notices` | One object with `title` and `body`. Verify the receiver accepts this shape. |

Use `none` for plain text, substitutions and numeric formulas. **Check the installed composer first.** Look for a `{{mean(` example in `templateSyntax.value` before using formulas in text. If it is absent, keep those templates in draft and report the compatibility gap.

| Placeholder | How it works |
| --- | --- |
| `{{room}}` | Insert the value of a named input. |
| `{{humidity:1}}` | Display a number to one decimal place. |
| `{{mean(a,b,c):0}}` | Evaluate a numeric formula and display the result with no decimal places. |
| `{{max(a,b,c) - min(a,b,c)}}` | Compute a spread and use the default number format. |

Use the [numeric grammar](#formula-grammar-and-receiver-types) in a sentence or either field of `renderMessage`. Each formula has its own limits of 256 bytes, 64 tokens and parser depth 8. Comparisons and the `int(…)` and `bool(…)` wrappers belong to calculator commands. An optional suffix from `:0` through `:3` sets decimal places for display. Use all supplied inputs across the whole command, including formulas in both title and body. Each rendered field must contain visible text.

You can combine formulas with one of the seven `compute` operations. The selected operation uses only `left` and `right`. Show its output in a separate `{{result}}` or `{{result:0}}` placeholder. Keep `result` out of the input map and formulas when using an operation.

This **arguments array** for `renderMessage` shows the percentage used in the title and the remaining days in the body. For a 180-day filter after 43 days, `strc.notices.varE` holds `{"title":"Filter check (24% used)","body":"137 days remaining"}`. Creating the object does not send a notification.

<!-- example:notice-arguments -->
```json
[
  {"string":"varE"}, {"string":"filterLife"}, {"string":"subtract"},
  {"string":"Filter life"}, {"string":"Filter check ({{right / left * 100:0}}% used)"},
  {"string":"{{result:0}} days remaining"},
  {"map":{"left":{"integer":180},"right":{"integer":43}}}
]
```

## 7. Choose triggers

A child runs once per command. The Rule selects when to sample the inputs. The child publishes the result before its completion sequence. Reading the result immediately in the same action list can return the previous value.

| Intent | Trigger | Read with `Never` |
| --- | --- | --- |
| Run once on entering a state | `changes.equals` on the source, with `Always` on its event operand | Sensor readings and other inputs |
| Run when a switch turns on or off | `changes.operand` on `switch.switch` with `Always` | Sensor readings and other inputs |
| Run when any input changes | `or` with one `changes.operand` per triggering input, each `Always` | The same measurements inside the map |
| React only to different output | `changes.operand` watching the result attribute | Data used in the receiving command |
| React to each successful generation, including repeats | `changes.operand` watching `strc.sequences` on that child and slot | The matching result on that child and slot |
| Use a saved value later | A separate user event, followed by the [binding check](#reading-an-earlier-result) | The binding and the saved result |

Give each `changes` condition a distinct `id` in its Rule. Separate a repeating writer from its consumer. A plain “switch is off” test in a Rule that also watches completion can run the writer again on its own output. Trace dependencies through every Rule and reject cycles.

Sequences signal completion. They do not queue readings. Only the latest value remains available, so rapid writes can overtake a reader. Use a dedicated slot for an announcement if other updates must stay silent.

## 8. Write and save Rules

### Worked example • home humidity report

Use **two Rules and one RK Text slot**. Rule 1 picks a room and composes a sentence each time the switch changes state in either direction. Rule 2 speaks each completed sentence. With the living room at 45%, bedroom at 55% and bathroom at 65%, expect “The average humidity at home is 55%. The most humid room is the bathroom at 65%.”

| Placeholder | Device and assignment |
| --- | --- |
| `<sw>` | Dedicated request switch with `switch.switch` |
| `<living>`, `<bedroom>`, `<bathroom>` | Living room, bedroom and bathroom sensors with `relativeHumidityMeasurement.humidity` in percent |
| `<text>` | RK Text with [formula support](#6-compose-text) and a free `varF` for `humidityReport` |
| `<speaker>` | A speaker that accepts `speechSynthesis.speak` |

Confirm which rooms to include. The mean gives each room equal weight. Compare the readings before rounding. On a tie choose the first room in this order — **living room, bedroom, bathroom**. The room name is part of each template. RK Text calculates the mean and formats the selected room's reading. This needs no RK Calc or intermediate slots.

**Timing matters.** Conditions and command arguments can read the latest reported values separately. A reading can change between room selection and composition. This design guarantees neither a single read per sensor nor simultaneous measurements. If the user needs a fixed set of readings, agree on how to capture them first. The mean requires all three inputs. A missing value prevents a new report. Zero counts as a valid reading.

Use a dedicated slot and let each announcement finish before starting the next request. Save the two Rule objects below as separate private UTF-8 JSON files. Replace placeholders with verified IDs and update all references to any slot you change.

#### Rule 1 • humidity-text.json

Only the switch triggers this Rule. Choose the living room if its reading equals or exceeds both others. Otherwise choose the bedroom if it equals or exceeds the bathroom, and the bathroom in the remaining case. Exactly one branch sends `renderText`.

<!-- example:humidity-text -->
```json
{
  "name": "Humidity 1 - Compose the report",
  "actions": [{"if": {
    "changes": {
      "id": "switchChanged",
      "operand": {"device": {"devices": ["<sw>"], "component": "main", "capability": "switch", "attribute": "switch", "trigger": "Always"}}
    },
    "then": [{"if": {
      "and": [
        {"greaterThanOrEquals": {
          "left": {"device": {"devices": ["<living>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}},
          "right": {"device": {"devices": ["<bedroom>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}}
        }},
        {"greaterThanOrEquals": {
          "left": {"device": {"devices": ["<living>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}},
          "right": {"device": {"devices": ["<bathroom>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}}
        }}
      ],
      "then": [
        {"command": {
          "devices": ["<text>"],
          "commands": [{
            "component": "main", "capability": "strc.composer", "command": "renderText",
            "arguments": [
              {"string": "varF"}, {"string": "humidityReport"}, {"string": "none"},
              {"string": "Humidity report"},
              {"string": "The average humidity at home is {{mean(living,bedroom,bathroom):0}}%. The most humid room is the living room at {{living:0}}%."},
              {"map": {
                "living": {"device": {"devices": ["<living>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}},
                "bedroom": {"device": {"devices": ["<bedroom>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}},
                "bathroom": {"device": {"devices": ["<bathroom>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}}
              }}
            ]
          }]
        }}
      ],
      "else": [{"if": {
        "greaterThanOrEquals": {
          "left": {"device": {"devices": ["<bedroom>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}},
          "right": {"device": {"devices": ["<bathroom>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}}
        },
        "then": [
          {"command": {
            "devices": ["<text>"],
            "commands": [{
              "component": "main", "capability": "strc.composer", "command": "renderText",
              "arguments": [
                {"string": "varF"}, {"string": "humidityReport"}, {"string": "none"},
                {"string": "Humidity report"},
                {"string": "The average humidity at home is {{mean(living,bedroom,bathroom):0}}%. The most humid room is the bedroom at {{bedroom:0}}%."},
                {"map": {
                  "living": {"device": {"devices": ["<living>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}},
                  "bedroom": {"device": {"devices": ["<bedroom>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}},
                  "bathroom": {"device": {"devices": ["<bathroom>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}}
                }}
              ]
            }]
          }}
        ],
        "else": [
          {"command": {
            "devices": ["<text>"],
            "commands": [{
              "component": "main", "capability": "strc.composer", "command": "renderText",
              "arguments": [
                {"string": "varF"}, {"string": "humidityReport"}, {"string": "none"},
                {"string": "Humidity report"},
                {"string": "The average humidity at home is {{mean(living,bedroom,bathroom):0}}%. The most humid room is the bathroom at {{bathroom:0}}%."},
                {"map": {
                  "living": {"device": {"devices": ["<living>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}},
                  "bedroom": {"device": {"devices": ["<bedroom>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}},
                  "bathroom": {"device": {"devices": ["<bathroom>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}}
                }}
              ]
            }]
          }}
        ]
      }}]
    }}]
  }}]
}
```

For Korean speech, replace the fifth argument's string in each branch with the matching template.

| Branch | Korean template |
| --- | --- |
| Living room | `우리 집 평균 습도는 {{mean(living,bedroom,bathroom):0}}%이며, 가장 습한 곳은 {{living:0}}%를 기록한 거실입니다.` |
| Bedroom | `우리 집 평균 습도는 {{mean(living,bedroom,bathroom):0}}%이며, 가장 습한 곳은 {{bedroom:0}}%를 기록한 침실입니다.` |
| Bathroom | `우리 집 평균 습도는 {{mean(living,bedroom,bathroom):0}}%이며, 가장 습한 곳은 {{bathroom:0}}%를 기록한 욕실입니다.` |

For the sample readings the speaker says “우리 집 평균 습도는 55%이며, 가장 습한 곳은 65%를 기록한 욕실입니다.”

<details>
<summary>Numbers only, without naming a room</summary>

Replace Rule 1's outer `then` array with the following array. Keep the switch trigger and Rule 2. Save only one version of Rule 1. Both calculations now use the same three command arguments.

<!-- example:humidity-numbers-only -->
```json
[
  {"command": {
    "devices": ["<text>"],
    "commands": [{
      "component": "main", "capability": "strc.composer", "command": "renderText",
      "arguments": [
        {"string": "varF"}, {"string": "humidityReport"}, {"string": "none"},
        {"string": "Humidity report"},
        {"string": "The average humidity at home is {{mean(living,bedroom,bathroom):0}}%. The highest reading is {{max(living,bedroom,bathroom):0}}%."},
        {"map": {
          "living": {"device": {"devices": ["<living>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}},
          "bedroom": {"device": {"devices": ["<bedroom>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}},
          "bathroom": {"device": {"devices": ["<bathroom>"], "component": "main", "capability": "relativeHumidityMeasurement", "attribute": "humidity", "trigger": "Never"}}
        }}
      ]
    }]
  }}
]
```

For Korean, use `우리 집 평균 습도는 {{mean(living,bedroom,bathroom):0}}%이며, 가장 습한 곳은 {{max(living,bedroom,bathroom):0}}%입니다.`

</details>

#### Rule 2 • humidity-speak.json

Watch the text child's `varF` sequence and pass its `varF` message to the speaker. A new request can produce the same words and still advance the sequence.

<!-- example:humidity-speak -->
```json
{
  "name": "Humidity 2 - Announce the report",
  "actions": [{"if": {
    "changes": {
      "id": "reportReady",
      "operand": {"device": {"devices": ["<text>"], "component": "main", "capability": "strc.sequences", "attribute": "varF", "trigger": "Always"}}
    },
    "then": [
      {"command": {
        "devices": ["<speaker>"],
        "commands": [{
          "component": "main", "capability": "speechSynthesis", "command": "speak",
          "arguments": [
            {"device": {"devices": ["<text>"], "component": "main", "capability": "strc.messages", "attribute": "varF", "trigger": "Never"}}
          ]
        }]
      }}
    ]
  }}]
}
```

### Review before saving

1. Parse each file as strict JSON. Check for unresolved placeholders, one Rule per file, nonempty `name` and `actions`, correct components, command signatures and operand types. Keep `"off"` and `"on"` as strings.
2. Check that the speaker Rule watches the writer's completion sequence and reads the result from the same child and slot. Check units, range, freshness, other writers and any feedback path.
3. For an edit, fetch the latest Rule by ID and keep its prior writable content privately for recovery. Preserve unrelated conditions, timing, `sequence` and `timeZoneId` if present. Build a [Rule request](https://github.com/SmartThingsCommunity/smartthings-core-sdk/blob/main/src/endpoint/rules.ts) from writable fields. Exclude response metadata such as ID, owner, status, location, dates and execution location.
4. Preview each candidate using the matching [create](https://github.com/SmartThingsCommunity/smartthings-cli/blob/main/src/commands/rules/create.ts) or [update](https://github.com/SmartThingsCommunity/smartthings-cli/blob/main/src/commands/rules/update.ts) command. Compare the printed JSON with the intended object. [Dry run](https://github.com/SmartThingsCommunity/smartthings-cli/blob/main/src/lib/command/input-and-output-item.ts) shows what would be submitted. It can require account access and cannot prove server acceptance, device compatibility or runtime behavior.

**New Rules**

```sh
smartthings rules:create --location "<location>" --input humidity-text.json --dry-run --json
smartthings rules:create --location "<location>" --input humidity-speak.json --dry-run --json
```

**An edit to one existing Rule**

```sh
smartthings rules "<rule>" --location "<location>" --json
smartthings rules:update "<rule>" --location "<location>" --input revised.json --dry-run --json
```

### Save only the approved change

Show the intended trigger, devices, slots, number of Rules, changed behavior and any physical effects. For the humidity report this means **two new Rules**, one RK Text slot and a possible announcement the next time the switch turns on or off. Wait for approval. Recheck the bindings and affected Rules if they could have changed during review.

- **Create** each approved Rule once by repeating its preview command without `--dry-run`. Confirm `varF` is free of other writers, save Rule 2 first and then save Rule 1. This makes the reader ready before the first request.
- **Update** an approved existing Rule by repeating its `rules:update` command without `--dry-run`, retaining the original ID. If the current Rule differs from the reviewed version, reconcile the changes before saving.
- **After each save**, capture the returned `id` privately and run `smartthings rules "<rule>" --location "<location>" --json`. Compare the stored actions, devices, slot names, keys and trigger flags. Check `status` and `executionLocation` if returned. [Local execution](https://developer.smartthings.com/docs/automations/rules) depends on every participating feature and service.

If one request times out or fails, pause further saves. List and inspect the current Rules before retrying. Report what was saved and what remains. Never replay a whole batch or silently delete a partial installation.

## 9. Verify and recover

### Check one event from end to end

Record a private baseline before the approved test. Read the three sensors as in section 2 and the following attributes **before and after** a controlled input. A new slot may have no sequence yet.

```sh
smartthings devices:capability-status "<text>" main strc.composer --json
smartthings devices:capability-status "<text>" main strc.messages --json
smartthings devices:capability-status "<text>" main strc.sequences --json
```

With the user ready, observe one change of switch state in either direction. Wait for the report to finish. Recheck status a bounded number of times before diagnosing a delay. For 45%, 55% and 65% in the order above, expect the following.

| Observation | Evidence of success |
| --- | --- |
| Sensors | The three sensors report 45%, 55% and 65% respectively. Check for updates during the request. |
| Composer | `bindings.value.varF` has state `humidityReport` and kind `text`. On `strc.messages`, `varF.value` is “The average humidity at home is 55%. The most humid room is the bathroom at 65%.” |
| Completion | On the text child's `strc.sequences`, `varF.value` has advanced once. |
| Receiver | The speaker actually says the intended sentence once. Ask the user to confirm what they heard if playback cannot be observed. Mark audio as unverified until then. |

- Leave the switch in either position. A humidity change alone should produce no new sequence or announcement.
- With permission to repeat, switch back to the original state after the first announcement finishes. Expect one new completion on `varF` and one more announcement even with identical readings.
- In a fixture, try 65%, 65%, 35%. Expect 55% on average and a single announcement naming the living room at 65%. Three zeros should produce an average and maximum of 0%. A missing input must prevent a new report. Avoid disconnecting real equipment to simulate failures.

A [manual Rule execution](https://github.com/SmartThingsCommunity/smartthings-cli/blob/main/src/commands/rules/execute.ts) can cause real effects. A successful response alone proves neither that the intended event fired nor that a speaker played audio. Use the actual trigger for acceptance.

### Find the first failed handoff

| Symptom | Check and recover |
| --- | --- |
| CLI cannot see the target | Confirm user session, location and access. Resolve duplicate labels using IDs and parent links. Never substitute a similarly named child. |
| New Rule rejected | Compare the submitted object with the command schema. Check command arity, string operands, the final flat map and device component. Confirm the installed capability supports the operation. |
| No new result | Check the switch transition and Rule status, then inspect child `status.value` and the slot binding. `unbound` means a required input was missing. `not_number`, `bad_formula` or `divide_by_zero` require fixing the source or expression. |
| `conflict` or an occupied error slot | Compare key, kind, unit, previous releases and other writers. Keep existing data. If the purpose changed, propose a fresh key and an available slot. |
| `!stale`, `!uncertain` or `save_failed` | Treat the value as unusable. Recheck the connection, schema and child status. Verify a subsequent successful write and matching state before resuming reads. |
| Wrong room or missing message | In Rule 1 check the room assignments, comparison order, templates and sensor maps. Check for a sensor update between comparison and composition. Verify formula support and look for `unused_key` or `bad_token`. |
| Wrong, repeated or missing speech | Confirm Rule 2 watches the text child's `strc.sequences.varF` and reads `strc.messages.varF`. Inspect other writers, duplicate Rules, trigger flags and the speaker's capabilities. |

Report the first mismatch, the last confirmed result and any unobserved effects. Propose the smallest correction. For an approved rollback of an edit, restore the prior writable content to the same ID after checking for intervening changes. Review newly created Rules separately. Obtain approval before any corrective write, deletion or additional live test, then verify the affected path again.

## 10. Local validation tools

**Standalone validator download · Coming soon.** All steps above use the SmartThings CLI and the installed devices.
