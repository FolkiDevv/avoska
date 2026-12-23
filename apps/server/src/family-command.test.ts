import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setPerson } from "@avoska/domain";
import { CommandError } from "./command-error";
import { openDatabase } from "./database";
import { Families } from "./families";
import { familyCommand } from "./family-command";
import { Phone, testServer, until } from "./testing";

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
  expect(run("head", "1", "Миша")).toContain("В семье пока никого нет");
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

test("nobody becomes the head under the name of another person", async () => {
  await using server = testServer();
  const { id } = server.families.create("Дом");
  const [anya, misha, eva] = [new Phone(server), new Phone(server), new Phone(server)];
  await anya.enter(id, "Аня");
  await misha.enter(id, "Миша");
  await eva.enter(id, "Ева");
  const member = async (phone: Phone) => String((await phone.session())["member"]);
  const [mishaId, evaId] = [await member(misha), await member(eva)];
  await eva.connect(id);
  setPerson(eva.list, mishaId, "Ева");
  setPerson(eva.list, evaId, "\u001b[2JМиша\n");
  await until(() => !eva.unsent);
  eva.disconnect();
  await server.stop();

  const db = openDatabase(server.dataDir);
  try {
    const head = (name: string) => () => familyCommand(db, "", ["head", "1", name]);
    expect(head("Миша")()).toContain("теперь глава");
    expect(new Families(db).get(id).head).toBe(mishaId);
    for (const name of ["", "Петя"]) expect(head(name)).toThrow("Не ясно");
    expect(head("Петя")).toThrow(`${evaId.slice(0, 8)}  [2JМиша, при входе: Ева, Компьютер`);
    expect(head(evaId.slice(0, 8))()).toContain("теперь глава");
    expect(new Families(db).get(id).head).toBe(evaId);
  } finally {
    db.close();
  }
  server.start();
  const phone = new Phone(server);
  expect((await phone.enter(id, "Миша", true)).body["member"]).toBe(mishaId);
});
