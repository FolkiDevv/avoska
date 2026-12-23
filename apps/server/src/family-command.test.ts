import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CommandError } from "./command-error";
import { openDatabase } from "./database";
import { familyCommand } from "./family-command";
import { Phone, testServer } from "./testing";

function run(...args: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), "avoska-"));
  const db = openDatabase(dir);
  try {
    familyCommand(db, "https://list.example", ["create", "Дом"]);
    return familyCommand(db, "https://list.example", args);
  } catch (error) {
    if (error instanceof CommandError) return error.message;
    throw error;
  } finally {
    db.close();
    rmSync(dir, { recursive: true });
  }
}

test("creates a family and shows a code with a link", () => {
  const output = run("create", " Дача ");
  expect(output).toMatch(/^Семья «Дача» создана, номер 2\.\nКод: {4}\d{3} \d{3}\n/);
  expect(output).toMatch(/Ссылка: https:\/\/list\.example\/#\d{6}\n/);
});

test("lists families and explains mistakes", () => {
  expect(run("list")).toBe("1  Дом: участников 0, устройств 0");
  expect(run("create")).toContain("Укажите название");
  expect(run("invite", "7")).toContain("Семьи с номером 7 нет");
  expect(run("head", "1", "Миша")).toContain("Участника «Миша» в этой семье нет");
  expect(run("что-то")).toContain("Команды:");
});

test("a code from the console opens the family on the running server", async () => {
  await using server = testServer();
  const family = server.families.create("Дом");
  const phone = new Phone(server);
  const { code } = server.families.invite("admin", family.id);
  await phone.call("POST", "/api/join", { code });
  const reply = await phone.call("POST", "/api/join/name", { name: "Аня" });
  expect(reply.body).toMatchObject({ state: "active", family: { name: "Дом" } });
});
