[English](./README.md) | **Русский**

# grammy-dialogs

[![npm](https://img.shields.io/npm/v/@bionicsv/grammy-dialogs)](https://www.npmjs.com/package/@bionicsv/grammy-dialogs)
[![CI](https://github.com/bionicsv26/grammy-dialogs/actions/workflows/ci.yml/badge.svg)](https://github.com/bionicsv26/grammy-dialogs/actions/workflows/ci.yml)

Типобезопасный менеджер диалогов для [grammY](https://grammy.dev), вдохновлённый aiogram-dialog.

- **Диалог** — группа окон со своим состоянием и своим стеком навигации
- **Вложенность**: поддиалог запускается поверх, `done(result)` возвращает результат родителю
- **Типобезопасность**: ID окон проверяются компилятором, тип значения ввода выводится из Zod-схемы
- **i18n** с автоэкранированием подставляемых параметров, HTML по умолчанию
- **Медиа**: фото, документы, видео, анимация — с корректными переходами к тексту и обратно
- Guard'ы, лимиты глубины, валидация `callback_data`, инъекция логгера

## Установка

```bash
npm i @bionicsv/grammy-dialogs grammy zod
```

## Quickstart

Полный компилируемый пример — в [`examples/quickstart`](./examples/quickstart).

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
          text: "<b>Привет!</b>",
          keyboard: new InlineKeyboard().text("Поехали", "to_name"),
        }),
        actions: { to_name: (ctx, m) => m.goTo(ctx, "ask_name") },
      },
      win({
        id: "ask_name",
        render: (ctx) => ({
          text: ctx.data.error
            ? `❌ ${escapeHtml(ctx.data.error)}\n\nКак тебя зовут?`
            : "Как тебя зовут?",
        }),
        inputSchema: z.string().min(2, "Минимум 2 символа"),
        onInput: async (ctx, m, _t, value) => {
          ctx.data.name = value; // value: string — выведен из схемы
          await m.goTo(ctx, "done");
        },
      }),
      {
        id: "done",
        render: (ctx) => ({
          text: `Привет, ${escapeHtml(ctx.data.name ?? "")}!`,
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

- [`examples/bot`](./examples/bot) — анкета: текстовый ввод, валидация, вложенный выбор интересов, медиа-окно, переключение языка.
- [`examples/quiz`](./examples/quiz) — квиз: только кнопки и картинки, накопление состояния по шагам, возврат результата из вложенного диалога, подтверждение сброса. Отдельный пакет, ставит библиотеку как внешний потребитель и тестируется через `@bionicsv/grammy-dialogs/testing`.
- [realty-bot](https://github.com/bionicsv26/realty-bot) — бот приёма заявок на недвижимость, перенесённый с aiogram 3.19. Отдельный репозиторий, ставит библиотеку из npm как обычный потребитель. В [docs/port-notes.md](https://github.com/bionicsv26/realty-bot/blob/master/docs/port-notes.md) — разбор миграции: что исчезло из кода и какие шероховатости API нашлись.

## Сравнение с существующими решениями

В экосистеме grammY уже есть два способа строить многошаговые сценарии. Ниже —
честные отличия, включая то, в чём они сильнее.

|                        | `@grammyjs/conversations`                         | `grammy-scenes`                                   | grammY Dialogs                                          |
| ---------------------- | ------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------- |
| Модель                 | replay-движок, линейный код                       | императивные `step`/`wait`/`label`                | декларативные окна                                      |
| Исполнение обработчика | функция переигрывается с начала на каждом апдейте | один раз на шаг                                   | один раз на событие                                     |
| Побочные эффекты       | требуют `conversation.external`                   | обычные                                           | обычные                                                 |
| Состояние              | локальные переменные переживают `wait`            | `ctx.scene.session`, выбрасывается при завершении | `ctx.data`, фабрика `initialData`                       |
| Вложенность            | вызов функцией, возврат значения                  | `scene.call`, автовозврат                         | `startDialog` / `done(result)`                          |
| Переходы               | неявные, потоком кода                             | `goto` по метке-строке                            | `goTo` по литеральному юниону, проверяется компилятором |
| Возврат «Назад»        | пишется руками                                    | пишется руками                                    | история окон + авто-кнопка                              |
| Валидация ввода        | руками                                            | руками                                            | Zod, тип значения выводится из схемы                    |
| UI                     | своё; docs предлагают `menu`/`form`               | `ctx.reply` на каждый шаг                         | одно сообщение, редактирование, медиа-переходы          |
| i18n                   | отдельно (`@grammyjs/i18n`)                       | нет                                               | встроен, с экранированием под parseMode                 |
| Тестирование           | своё                                              | нет харнесса                                      | публичный `@bionicsv/grammy-dialogs/testing`            |
| Поддержка              | официальная, активная                             | последний релиз — сентябрь 2023                   | активная, 0.x                                           |

### Когда брать conversations

Если сценарий линейный и короткий, а код читается как обычная функция —
conversations эргономичнее. Локальные переменные переживают `wait`, состояние
не нужно описывать явно. Это официальный плагин с большой аудиторией.

Цена — дисциплина replay: всё, что ведёт себя по-разному между переигрываниями,
обязано быть в `external`. Забыл обернуть обращение к базе — получил повторный
запрос при каждом апдейте.

### Когда брать grammY Dialogs

Когда сценарий ветвится и живёт долго: анкеты, настройки, мастера, квизы.
Декларативные окна с проверяемыми переходами не дают маршруту расползтись,
а ядро берёт на себя UI одного сообщения, «Назад», валидацию и i18n.

Replay-дисциплина не нужна: обработчик выполняется один раз.

### В чём мы слабее

- **Нет возобновления по внешнему событию.** У `grammy-scenes` есть
  `scenes.notify(token)` и псевдо-апдейты: сцену можно продолжить из обработчика
  очереди или HTTP-хука без chat-контекста. У нас такого нет.
- **Нет `abort` и ленивых сцен.** У `grammy-scenes` сцену можно прервать командой
  и собирать набор сцен в рантайме под пользователя.
- **Параллельные сценарии в одном чате.** conversations умеет `{ parallel: true }`;
  у нас на чат один стек диалогов.
- **Простой линейный сценарий писать дольше.** Три вопроса подряд на
  conversations — это десять строк без объявления окон.
- **Версия 0.x.** API может меняться в минорных релизах.

Ссылки: [@grammyjs/conversations](https://grammy.dev/plugins/conversations),
[grammy-scenes](https://github.com/IlyaSemenov/grammy-scenes).

## Модель

Сессия хранит **стек фреймов**. Фрейм — это запущенный диалог: его текущее окно, история окон и изолированное состояние.

```ts
ctx.session; // служебное: stack, lang, messageId, messageKind
ctx.frame; // активный фрейм: dialog, window, history, data, startData
ctx.data; // состояние активного диалога (ссылка на frame.data)
```

Состояние разных диалогов не пересекается: `questionnaire.name` и `admin.broadcastText` живут в разных фреймах.

## Навигация

| Метод                                              | Что делает                                                  |
| -------------------------------------------------- | ----------------------------------------------------------- |
| `goTo(ctx, windowId)`                              | переход внутри активного диалога, пишет историю             |
| `goTo(ctx, id, { pushHistory: false })`            | переход без записи в историю                                |
| `goBack(ctx)`                                      | возврат по истории диалога                                  |
| `show(ctx)`                                        | перерисовать текущее окно                                   |
| `startDialog(ctx, dialogId, { startData, entry })` | запустить поддиалог **поверх** текущего                     |
| `done(ctx, result?)`                               | завершить поддиалог, вернуть результат родителю             |
| `resetDialog(ctx, dialogId)`                       | очистить стек и начать заново (то же сообщение)             |
| `restart(ctx, dialogId)`                           | то же + снять старую клавиатуру и отправить новое сообщение |

### Перезапуск в том же сообщении

По умолчанию `restart` завершает диалог: снимает клавиатуру с прежнего сообщения
(оно остаётся в чате статичной записью) и отправляет новое. Для сценариев, которые
пользователь проходит многократно — заявки, заказы, квизы по кругу — это копит
сообщения в чате.

`reuseMessage` перезапускает диалог, редактируя существующее сообщение:

```ts
{
  id: 'done',
  disableBackButton: true,
  render: () => ({
    text: 'Спасибо за обращение!\n\nВернуться в главное меню?',
    keyboard: new InlineKeyboard().text('Да', 'menu'),
  }),
  actions: {
    menu: (ctx, m) => m.restart(ctx, 'lead', { reuseMessage: true }),
  },
}
```

Состояние и история окон сбрасываются так же, как при обычном `restart` —
фабрика `initialData` вызывается заново.

Если тип сообщения меняется (текст ↔ медиа), замена происходит и с
`reuseMessage`: прежнее сообщение удаляется, отправляется новое. При совпадающем
типе сообщение редактируется на месте.

Результат поддиалога получает **родительское окно** через статичный хук:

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

Хук объявлен в конфиге окна, а не в сессии, поэтому переживает сериализацию в Redis.

## Окно

```ts
{
  id: 'ask_name',
  render: (ctx, t) => ({ text, keyboard }),      // обязателен
  actions: { /* обработчики inline-кнопок */ },
  onInput: (ctx, m, t, value) => {},             // приём текста
  onEnter: (ctx, m, t, startData) => {},         // вход в окно: можно менять состояние
  inputSchema: z.string().min(2),                // валидация
  formatter: (raw) => raw.trim(),                // нормализация до валидации
  guard: (ctx) => boolean | windowId,            // доступ / редирект
  onDialogResult: (ctx, m, t, result) => {},     // возврат из поддиалога
  disableBackButton: true,
}
```

Конвейер ввода: `raw → formatter → inputSchema → onInput(value)`. Ошибка форматтера или схемы показывается пользователю и **не сбрасывает** диалог. Чтобы отдать своё сообщение из форматтера, брось `InputValidationError`.

`guard` — **чистый предикат**: без ответов на callback и мутаций. Он вызывается на двух гейтах — перед обработкой ввода/экшена и перед рендером.

`onEnter` вызывается при каждом входе в окно (`goTo`, `goBack`, `startDialog`),
но не при перерисовке через `show`. В отличие от `guard`, ему разрешено менять
состояние — например, инициализировать поля из `startData`. Навигацию из него
делать не следует: для редиректов есть `guard`.

Начальное состояние диалога задаётся в `defineDialog`:

```ts
initialData: () => ({ answers: {} }); // фабрика вызывается на каждый запуск
initialData: {
  answers: {
  }
} // объект клонируется на каждый запуск
```

### Типизация значения ввода

Внутри массива окон TypeScript не выводит тип `value` из `inputSchema`. Для окон
с вводом используй хелпер `defineWindow` — он фиксирует типы диалога и оставляет
вывод `TValue` свободным:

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

### Объявить типы один раз

`createDialogKit` связывает типы диалога и отдаёт оба хелпера, чтобы не писать
дженерики дважды:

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

Четвёртый параметр — необязательный контракт: `onEnter` получит `startData`
типизированным, `onDialogResult` — результат. Без него оба значения `unknown`.

`defineDialog` и `defineWindow` остаются рабочими — kit это сахар над ними.
Если в диалоге нет окон с вводом, достаточно взять из kit только `dialog`.

## Медиа

```ts
render: () => ({
  kind: "photo",
  photo: fileIdOrUrl,
  caption: "Подпись",
  keyboard,
});
```

Поддержаны `photo`, `document`, `video`, `animation`. Переходы:

- текст → текст: `editMessageText`
- медиа → медиа: `editMessageMedia`
- текст ↔ медиа: удаление старого сообщения и отправка нового

`caption` ограничен 1024 символами (о превышении пишется предупреждение в лог).

## i18n и экранирование

При первом контакте язык определяется из `ctx.from.language_code` (`en-US` → `en`),
если для него есть словарь; иначе используется `defaultLang`. Явный выбор пользователя
кнопкой `coreCallbacks.lang(...)` всегда имеет приоритет. Отключается опцией
`negotiateLanguage: false`.
Не задавай `lang` в `initial` — иначе автоопределение не сработает.
Язык проставит ядро: из `language_code`, затем кнопкой пользователя, иначе `defaultLang`.

```ts
new DialogManager({
  translations: {
    ru: { greeting: "Привет, {name}!" },
    en: { greeting: "Hi, {name}!" },
  },
  defaultLang: "ru",
});
```

`t('greeting', { name })` **сам экранирует** подставляемые значения под текущий `parseMode` (по умолчанию HTML). Разметку в шаблонах пиши HTML: `<b>`, `<i>`, `<code>`.

Если собираешь текст вручную — экранируй сам: `escapeHtml(userInput)`.

Встроенные подписи ядра (`btn_back`, `error_fallback` и др.) уже переведены на ru/en и перекрываются твоим словарём. Смена языка — кнопкой с `coreCallbacks.lang('en')`.

## Встроенные callback'и

```ts
coreCallbacks.back; // назад по истории
coreCallbacks.root; // в rootDialogId
coreCallbacks.lang("en"); // сменить язык
```

Namespace `__dm:` зарезервирован: свои экшены с таким префиксом registration отклонит. Кнопка «Назад» добавляется автоматически, если история непуста и не стоит `disableBackButton`. `callback_data` валидируется на лимит Telegram (1–64 байта UTF-8) и при регистрации, и при рендере.

## Опции менеджера

| Опция                          | По умолчанию           | Назначение                                |
| ------------------------------ | ---------------------- | ----------------------------------------- |
| `logger`                       | no-op                  | `{debug,info,warn,error}(message, meta?)` |
| `translations` / `defaultLang` | core ru/en / `'ru'`    | словари и запасной язык                   |
| `rootDialogId`                 | —                      | куда ведёт `coreCallbacks.root`           |
| `parseMode`                    | `'HTML'`               | `'HTML' \| 'MarkdownV2'`                  |
| `maxNavigationDepth`           | 10                     | защита от циклов guard-редиректов         |
| `maxDialogDepth`               | 8                      | предел вложенности диалогов               |
| `maxHistory`                   | 50                     | глубина стека окон                        |
| `onError`                      | ответ `error_fallback` | обработчик ошибок диалога                 |

## Testing your dialogs

Диалоги тестируются без сети и без Telegram: все вызовы API перехватываются.

```ts
import { describe, expect, it } from "vitest";
import { createDialogTest } from "@bionicsv/grammy-dialogs/testing";
import { myDialog } from "./my-dialog.js";

it("приводит к экрану приветствия", async () => {
  const t = await createDialogTest({
    dialogs: [myDialog],
    rootDialogId: "main",
  });

  await t.sendText("/start");
  expect(t.frame()?.window).toBe("greet");
  expect(t.lastText()).toContain("Привет");

  await t.click("to_name");
  await t.sendText("Анна");
  expect(t.data().name).toBe("Анна");
});
```

Доступно: `calls` / `methods()` / `lastPayload()` / `lastText()` / `lastKeyboard()`,
`session()` / `frame()` / `stack()` / `data()`, `logs`, `reset()`,
`failNextEditNotModified()` и `failNextEdit()` для проверки путей ошибок,
`languageCode` для проверки автоопределения языка, `setup` для своей проводки команд.

## Требования

Сессия должна инициализироваться как `{ stack: [] }`. При конкурентной обработке апдейтов (runner, вебхуки) ставь `sequentialize` **до** session с тем же ключом.

## Development

Репозиторий — npm workspaces. Корень это сама библиотека, `examples/quiz` —
отдельный пакет-потребитель, `examples/bot` входит в корневой проект.

```bash
npm install
npm run build            # обязателен после любой правки ядра
npm run typecheck        # типы по всему репозиторию
npm run test:all         # ядро + квиз, включая типовые тесты
```

**Почему `file:../..`, а не имя пакета.** Корневой пакет не является членом
`workspaces` и сам на себя не линкуется: если объявить зависимость как
`"@bionicsv/grammy-dialogs": "*"`, npm молча поставит копию из реестра, и пример
будет проверять опубликованную версию вместо локальной. Поэтому зависимость
объявлена через `file:../..` — это симлинк на корень.

**Зачем тогда workspaces.** Они поднимают общие зависимости (grammy, zod) в
корневой `node_modules`, так что копия grammy ровно одна. Без этого симлинк
давал бы две копии с разными версиями типов `Context` — и ошибки вида
«missing properties: widgetQuery». Проверить: `npm ls grammy`, всё должно быть
`deduped`.

**Почему нужен `npm run build`.** Пример резолвит пакет через `exports → dist`,
исходники ядра для него невидимы. Правка `src/core` без пересборки не доедет до
примера. После сборки в IDE может понадобиться **TypeScript: Restart TS Server**.

**Про исключения в tsconfig.** `examples/quiz` исключён из корневого
`tsconfig.json` — у него свои зависимости и свой typecheck. Не убирай это
исключение: иначе пример компилируется дважды и получает чужие версии типов.

**Типовые тесты** лежат в `tests/types.test-d.ts`. Vitest запущен в режиме
`typecheck` (см. `vitest.config.ts`), поэтому `npm test` прогоняет и рантайм-тесты,
и типовые — в отчёте они видны отдельной группой. Отдельно запускать `tsc` ради
них не нужно; `npm run typecheck` остаётся для проверки `src` и `examples/bot`.

## Лицензия

ISC
