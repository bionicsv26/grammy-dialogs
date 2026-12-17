**English** | [Русский](./README.ru.md)

# grammy-dialogs

[![npm](https://img.shields.io/npm/v/@bionicsv/grammy-dialogs)](https://www.npmjs.com/package/@bionicsv/grammy-dialogs)
[![CI](https://github.com/bionicsv26/grammy-dialogs/actions/workflows/ci.yml/badge.svg)](https://github.com/bionicsv26/grammy-dialogs/actions/workflows/ci.yml)

Type-safe dialog manager for [grammY](https://grammy.dev), inspired by aiogram-dialog.

- **Dialog** — a group of windows with its own state and navigation stack
- **Nesting**: a sub-dialog runs on top, `done(result)` returns a value to the parent
- **Type safety**: window IDs are checked by the compiler, input value type is inferred from a Zod schema
- **i18n** with automatic escaping of interpolated params, HTML by default
- **Media**: photo, document, video, animation — with correct transitions to text and back
- Guards, depth limits, `callback_data` validation, logger injection

## Install

```bash
npm i @bionicsv/grammy-dialogs grammy zod
```

## Quickstart

A complete compilable example lives in [`examples/quickstart`](./examples/quickstart).

```ts
import { Bot, InlineKeyboard, session } from "grammy";
import { z } from "zod";
import {
  DialogManager,
  defineDialog,
  defineWindow,
  escapeHtml,
  type DialogContext,
  type DialogSession,
} from "@bionicsv/grammy-dialogs";

interface FormState {
  name?: string;
}
type FormId = "greet" | "ask_name" | "done";
type Ctx = DialogContext<FormState>;

const bot = new Bot<Ctx>(process.env.BOT_TOKEN!);
bot.use(session({ initial: (): DialogSession => ({ stack: [] }) }));

const manager = new DialogManager<FormState, FormId, string>({
  rootDialogId: "form",
});
const win = defineWindow<FormState, FormId, string>();

manager.registerDialog(
  defineDialog<FormState, FormId, string>({
    id: "form",
    windows: [
      {
        id: "greet",
        render: () => ({
          text: "<b>Hello!</b>",
          keyboard: new InlineKeyboard().text("Go", "to_name"),
        }),
        actions: { to_name: (ctx, m) => m.goTo(ctx, "ask_name") },
      },
      win({
        id: "ask_name",
        render: (ctx) => ({
          text: ctx.data.error
            ? `❌ ${escapeHtml(ctx.data.error)}\n\nWhat is your name?`
            : "What is your name?",
        }),
        inputSchema: z.string().min(2, "At least 2 characters"),
        onInput: async (ctx, m, _t, value) => {
          ctx.data.name = value; // value: string — inferred from the schema
          await m.goTo(ctx, "done");
        },
      }),
      {
        id: "done",
        render: (ctx) => ({
          text: `Hello, ${escapeHtml(ctx.data.name ?? "")}!`,
        }),
      },
    ],
  }),
);

bot.command("start", (ctx) => manager.restart(ctx, "form"));
bot.use(manager.middleware());
void bot.start();
```

## Examples

- [`examples/bot`](./examples/bot) — a form: text input, validation, nested interest picker, a media window, language switching.
- [`examples/quiz`](./examples/quiz) — a quiz: buttons and images only, state accumulated across steps, a result returned from a nested dialog, reset confirmation. A separate package that installs the library as an external consumer and is tested through `@bionicsv/grammy-dialogs/testing`.
- [realty-bot](https://github.com/bionicsv26/realty-bot) — a real lead-capture bot migrated from aiogram 3.19. Separate repository, installs the library from npm. Its [port notes](https://github.com/bionicsv26/realty-bot/blob/master/docs/port-notes.md) document what disappeared from the code and which API rough edges surfaced.

## Comparison with existing solutions

The grammY ecosystem already offers two ways to build multi-step flows. Below are honest differences, including where they are stronger.

|                   | `@grammyjs/conversations`                       | `grammy-scenes`                                      | grammY Dialogs                                     |
| ----------------- | ----------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------- |
| Model             | replay engine, linear code                      | imperative `step`/`wait`/`label`                     | declarative windows                                |
| Handler execution | function replays from the start on every update | once per step                                        | once per event                                     |
| Side effects      | must be wrapped in `conversation.external`      | ordinary                                             | ordinary                                           |
| State             | local variables survive `wait`                  | `ctx.scene.session`, discarded on completion         | `ctx.data`, `initialData` factory                  |
| Nesting           | function call, return value                     | `scene.call`, automatic resume                       | `startDialog` / `done(result)`                     |
| Transitions       | implicit, via control flow                      | `goto` by string label                               | `goTo` by literal union, checked by the compiler   |
| Going back        | written by hand                                 | written by hand                                      | window history + automatic button                  |
| Input validation  | by hand                                         | by hand                                              | Zod, value type inferred from the schema           |
| UI                | yours; docs suggest `menu`/`form`               | `ctx.reply` on every step                            | single message, edited in place, media transitions |
| i18n              | separate (`@grammyjs/i18n`)                     | none                                                 | built in, escaping matches parseMode               |
| Testing           | your own                                        | no harness                                           | public `@bionicsv/grammy-dialogs/testing`          |
| Maintenance       | official, active                                | last release September 2023 (at the time of writing) | active, 0.x                                        |

### When to pick conversations

If the flow is linear and short and the code reads like an ordinary function, conversations is more ergonomic. Local variables survive `wait`, so state needs no explicit description. It is an official plugin with a large user base.

The price is replay discipline: anything that behaves differently between replays must live inside `external`. Forget to wrap a database call and it runs again on every update.

### When to pick grammY Dialogs

When the flow branches and lives long: forms, settings, wizards, quizzes. Declarative windows with checked transitions keep the routing from sprawling, and the core takes care of single-message UI, "Back", validation and i18n.

No replay discipline required: a handler runs exactly once.

### Where we are weaker

- **No resumption from an external event.** `grammy-scenes` has `scenes.notify(token)` and pseudo-updates: a scene can be continued from a queue worker or an HTTP hook without chat context. We have nothing like it.
- **No `abort` or lazy scenes.** `grammy-scenes` can abort a scene on a command and assemble the scene set at runtime per user.
- **Parallel flows in one chat.** conversations supports `{ parallel: true }`; we keep a single dialog stack per chat.
- **A simple linear flow takes more code.** Three questions in a row is ten lines with conversations, no window declarations.
- **Version 0.x.** The API may change in minor releases.

Links: [@grammyjs/conversations](https://grammy.dev/plugins/conversations), [grammy-scenes](https://github.com/IlyaSemenov/grammy-scenes).

## Model

The session holds a **stack of frames**. A frame is a running dialog: its current window, window history and isolated state.

```ts
ctx.session; // internal: stack, lang, messageId, messageKind
ctx.frame; // active frame: dialog, window, history, data, startData
ctx.data; // state of the active dialog (a reference to frame.data)
```

State of different dialogs never overlaps: `questionnaire.name` and `admin.broadcastText` live in different frames.

## Navigation

| Method                                             | Effect                                                   |
| -------------------------------------------------- | -------------------------------------------------------- |
| `goTo(ctx, windowId)`                              | move within the active dialog, records history           |
| `goTo(ctx, id, { pushHistory: false })`            | move without recording history                           |
| `goBack(ctx)`                                      | go back through the dialog history                       |
| `show(ctx)`                                        | re-render the current window                             |
| `startDialog(ctx, dialogId, { startData, entry })` | run a sub-dialog **on top** of the current one           |
| `done(ctx, result?)`                               | finish the sub-dialog, return a result to the parent     |
| `resetDialog(ctx, dialogId)`                       | clear the stack and start over (same message)            |
| `restart(ctx, dialogId)`                           | same, plus strip the old keyboard and send a new message |
| `restart(ctx, id, { reuseMessage: true })`         | restart the dialog by **editing** the same message       |

### Restarting in the same message

By default `restart` finishes the dialog: it strips the keyboard from the previous message (which stays in the chat as a static record) and sends a new one. For flows the user repeats — leads, orders, quizzes on a loop — this piles up messages.

`reuseMessage` restarts the dialog by editing the existing message:

```ts
{
  id: 'done',
  disableBackButton: true,
  render: () => ({
    text: 'Thanks!\n\nBack to the main menu?',
    keyboard: new InlineKeyboard().text('Yes', 'menu'),
  }),
  actions: {
    menu: (ctx, m) => m.restart(ctx, 'lead', { reuseMessage: true }),
  },
}
```

State and window history are reset exactly as with a regular `restart` — the `initialData` factory runs again.

If the message kind changes (text ↔ media), replacement still happens with `reuseMessage`: the old message is deleted and a new one sent. With a matching kind the message is edited in place.

A sub-dialog result is received by the **parent window** through a static hook:

```ts
{
  id: 'main_menu',
  render: /* ... */,
  onDialogResult: async (ctx, m, _t, result) => {
    if (result === 'completed') await m.goTo(ctx, 'completed');
    else await m.show(ctx);
  },
}
```

The hook is declared in the window config, not in the session, so it survives serialization to Redis.

## Window

```ts
{
  id: 'ask_name',
  render: (ctx, t) => ({ text, keyboard }),      // required
  actions: { /* inline button handlers */ },
  onInput: (ctx, m, t, value) => {},             // text input
  onEnter: (ctx, m, t, startData) => {},         // entering the window: may mutate state
  inputSchema: z.string().min(2),                // validation
  formatter: (raw) => raw.trim(),                // normalization before validation
  guard: (ctx) => boolean | windowId,            // access / redirect
  onDialogResult: (ctx, m, t, result) => {},     // return from a sub-dialog
  disableBackButton: true,
}
```

Input pipeline: `raw → formatter → inputSchema → onInput(value)`. A formatter or schema error is shown to the user and does **not** reset the dialog. To emit your own message from a formatter, throw `InputValidationError`.

`guard` is a **pure predicate**: no callback answers, no mutations. It runs at two gates — before handling input/actions and before rendering.

`onEnter` runs on every entry into the window (`goTo`, `goBack`, `startDialog`) but not on a `show` re-render. Unlike `guard`, it may mutate state — for example, initialize fields from `startData`. Do not navigate from it: use `guard` for redirects.

Initial dialog state is set in `defineDialog`:

```ts
initialData: () => ({ answers: {} }); // factory called on every run
initialData: {
  answers: {
  }
} // object cloned on every run
```

### Typing the input value

Inside an array of windows TypeScript cannot infer the `value` type from `inputSchema`. For windows with input use the `defineWindow` helper — it fixes the dialog types and leaves `TValue` free:

```ts
const win = defineWindow<State, Id, Keys>();

win({
  id: "ask_age",
  render: (ctx, t) => ({ text: t("ask_age") }),
  inputSchema: z.coerce.number().int().min(18),
  onInput: (ctx, m, t, value) => {
    // value: number
    ctx.data.age = value;
    return m.goTo(ctx, "done");
  },
});
```

### Declare types once

`createDialogKit` binds the dialog types and returns both helpers so you don't write generics twice:

```ts
const { win, dialog } = createDialogKit<
  State,
  Id,
  Keys,
  {
    start: { step: number };
    result: { answer: string };
  }
>();

export const myDialog = dialog({
  id: "my",
  initialData: () => ({ answers: {} }),
  windows: [
    { id: "home", render: (ctx, t) => ({ text: t("home") }) },
    win({ id: "ask", render, inputSchema, onInput }),
  ],
});
```

The fourth parameter is an optional contract: `onEnter` receives a typed `startData`, `onDialogResult` a typed result. Without it both are `unknown`.

`defineDialog` and `defineWindow` keep working — the kit is sugar over them. If a dialog has no input windows, taking only `dialog` from the kit is enough.

## Media

```ts
render: () => ({
  kind: "photo",
  photo: fileIdOrUrl,
  caption: "Caption",
  keyboard,
});
```

`photo`, `document`, `video` and `animation` are supported. Transitions:

- text → text: `editMessageText`
- media → media: `editMessageMedia`
- text ↔ media: delete the old message and send a new one

`caption` is limited to 1024 characters (exceeding it logs a warning).

## i18n and escaping

On first contact the language is detected from `ctx.from.language_code` (`en-US` → `en`) if a dictionary exists for it; otherwise `defaultLang` is used. An explicit choice via the `coreCallbacks.lang(...)` button always wins. Disable with `negotiateLanguage: false`.

Do not set `lang` in `initial` — that breaks auto-detection. The core sets it: from `language_code`, then from the user's button, otherwise `defaultLang`.

```ts
new DialogManager({
  translations: {
    ru: { greeting: "Привет, {name}!" },
    en: { greeting: "Hi, {name}!" },
  },
  defaultLang: "ru",
});
```

`t('greeting', { name })` **escapes interpolated values itself** for the current `parseMode` (HTML by default). Write markup in templates as HTML: `<b>`, `<i>`, `<code>`.

If you build text manually, escape it yourself: `escapeHtml(userInput)`.

Built-in core labels (`btn_back`, `error_fallback` and others) ship in ru/en and can be overridden by your dictionary. Switch language with a `coreCallbacks.lang('en')` button.

## Built-in callbacks

```ts
coreCallbacks.back; // back through history
coreCallbacks.root; // to rootDialogId
coreCallbacks.lang("en"); // change language
```

The `__dm:` namespace is reserved: registration rejects your own actions with that prefix. The "Back" button is added automatically when history is non-empty and `disableBackButton` is not set. `callback_data` is validated against Telegram's limit (1–64 UTF-8 bytes) both at registration and at render time.

## Manager options

| Option                         | Default                       | Purpose                                   |
| ------------------------------ | ----------------------------- | ----------------------------------------- |
| `logger`                       | no-op                         | `{debug,info,warn,error}(message, meta?)` |
| `translations` / `defaultLang` | core ru/en / `'ru'`           | dictionaries and fallback language        |
| `rootDialogId`                 | —                             | target of `coreCallbacks.root`            |
| `parseMode`                    | `'HTML'`                      | `'HTML' \| 'MarkdownV2'`                  |
| `maxNavigationDepth`           | 10                            | protection against guard redirect loops   |
| `maxDialogDepth`               | 8                             | dialog nesting limit                      |
| `maxHistory`                   | 50                            | window stack depth                        |
| `onError`                      | replies with `error_fallback` | dialog error handler                      |

## Testing your dialogs

Dialogs are tested without network and without Telegram: every API call is intercepted.

```ts
import { describe, expect, it } from "vitest";
import { createDialogTest } from "@bionicsv/grammy-dialogs/testing";
import { myDialog } from "./my-dialog.js";

it("reaches the greeting screen", async () => {
  const t = await createDialogTest({
    dialogs: [myDialog],
    rootDialogId: "main",
  });

  await t.sendText("/start");
  expect(t.frame()?.window).toBe("greet");
  expect(t.lastText()).toContain("Hello");

  await t.click("to_name");
  await t.sendText("Anna");
  expect(t.data().name).toBe("Anna");
});
```

Available: `calls` / `methods()` / `lastPayload()` / `lastText()` / `lastKeyboard()`,
`session()` / `frame()` / `stack()` / `data()`, `logs`, `reset()`,
`failNextEditNotModified()` and `failNextEdit()` for error paths,
`languageCode` for language auto-detection, `setup` for your own command wiring.

## Requirements

The session must be initialized as `{ stack: [] }`. With concurrent update processing (runner, webhooks) put `sequentialize` **before** session with the same key.

## Development

The repository uses npm workspaces. The root is the library itself, `examples/quiz` is a separate consumer package, `examples/bot` belongs to the root project.

```bash
npm install
npm run build            # required after any core change
npm run typecheck        # types across the repository
npm run test:all         # core + quiz, including type tests
```

**Why `file:../..` instead of the package name.** The root package is not a member of `workspaces` and does not link to itself: declaring the dependency as `"@bionicsv/grammy-dialogs": "*"` makes npm silently install the registry copy, and the example would test the published version instead of the local one. Hence `file:../..` — a symlink to the root.

**Why workspaces then.** They hoist shared dependencies (grammy, zod) into the root `node_modules`, so there is exactly one copy of grammy. Without it the symlink produced two copies with different `Context` types and errors like "missing properties: widgetQuery". Check with `npm ls grammy` — everything should be `deduped`.

**Why `npm run build` is needed.** The example resolves the package through `exports → dist`; core sources are invisible to it. Editing `src/core` without rebuilding will not reach the example. After building, your IDE may need **TypeScript: Restart TS Server**.

**About tsconfig exclusions.** `examples/quiz` is excluded from the root `tsconfig.json` — it has its own dependencies and its own typecheck. Do not remove that exclusion: otherwise the example is compiled twice and picks up foreign type versions.

**Type tests** live in `tests/types.test-d.ts`. Vitest runs in `typecheck` mode (see `vitest.config.ts`), so `npm test` runs both runtime and type tests — they appear as a separate group in the report. Running `tsc` separately for them is unnecessary; `npm run typecheck` remains for `src` and `examples/bot`.

## License

ISC
