import { describe, expect, it } from "vitest";
import { InlineKeyboard } from "grammy";
import { createDialogKit, defineDialog } from "../src/core/index.js";
import { createDialogTest } from "../src/core/testing.js";
import z from "zod";

interface S {
  name?: string;
}

const dialog = defineDialog<S, "home" | "pic", string>({
  id: "main",
  windows: [
    {
      id: "home",
      render: () => ({
        text: "Home",
        keyboard: new InlineKeyboard().text("Go", "go"),
      }),
      actions: {
        go: (ctx, m) => m.goTo(ctx, "pic"),
        refresh: (ctx, m) => m.goTo(ctx, "home"),
      },
    },
    {
      id: "pic",
      render: () => ({
        kind: "photo" as const,
        photo: "file-id",
        caption: "Pic",
      }),
    },
  ],
});

describe("testing API", () => {
  it("базовый сценарий без сети", async () => {
    const t = await createDialogTest<S>({
      dialogs: [dialog],
      rootDialogId: "main",
    });
    await t.sendText("/start");

    expect(t.frame()?.window).toBe("home");
    expect(t.lastText()).toBe("Home");
    expect(t.methods()).toContain("sendMessage");
  });

  it("lastKeyboard отдаёт ряды кнопок", async () => {
    const t = await createDialogTest<S>({
      dialogs: [dialog],
      rootDialogId: "main",
    });
    await t.sendText("/start");

    const flat = (t.lastKeyboard() ?? []).flat();
    expect(flat.some((b: any) => b.callback_data === "go")).toBe(true);
  });

  it("lastText берёт caption у медиа", async () => {
    const t = await createDialogTest<S>({
      dialogs: [dialog],
      rootDialogId: "main",
    });
    await t.sendText("/start");
    await t.click("go");

    expect(t.lastText()).toBe("Pic");
    expect(t.session()?.messageKind).toBe("photo");
  });

  it("failNextEdit: обычная ошибка редактирования приводит к отправке нового", async () => {
    const t = await createDialogTest<S>({
      dialogs: [dialog],
      rootDialogId: "main",
    });
    await t.sendText("/start");
    t.reset();

    t.failNextEdit();
    await t.click("refresh");

    expect(t.methods()).toContain("editMessageText");
    expect(t.methods()).toContain("sendMessage");
  });

  it("setup позволяет задать свою проводку команд", async () => {
    const t = await createDialogTest<S>({
      dialogs: [dialog],
      setup: (bot, manager) => {
        bot.command("go", (ctx) => manager.restart(ctx, "main"));
      },
    });
    await t.sendText("/go");

    expect(t.frame()?.window).toBe("home");
  });

  it("диалог, собранный через createDialogKit, работает в рантайме", async () => {
    const { win, dialog } = createDialogKit<
      { n?: number },
      "home" | "ask",
      string
    >();

    const d = dialog({
      id: "kit",
      initialData: () => ({ n: 0 }),
      windows: [
        {
          id: "home",
          render: () => ({ text: "Home" }),
          actions: { ask: (ctx, m) => m.goTo(ctx, "ask") },
        },
        win({
          id: "ask",
          render: () => ({ text: "Ask" }),
          inputSchema: z.coerce.number(),
          onInput: async (ctx, m, _t, value) => {
            ctx.data.n = value;
            await m.goTo(ctx, "home");
          },
        }),
      ],
    });

    const t = await createDialogTest({ dialogs: [d], rootDialogId: "kit" });
    await t.sendText("/start");
    await t.click("ask");
    await t.sendText("42");

    expect(t.frame()?.window).toBe("home");
    expect(t.data().n).toBe(42);
  });
});
