import type { Database } from "bun:sqlite";
import { MAX_PERSON, normalizeName } from "@avoska/domain";
import { CommandError } from "./command-error";
import { Families, type Family, type Invite } from "./families";
import { Sync } from "./sync";

const HELP = `Команды:
  family create "Имя"        новая семья и код для её главы
  family list                все семьи
  family invite НОМЕР        код, если потеряны все устройства
  family head НОМЕР "Имя"    новый глава семьи, имя при входе`;

const MAX_FAMILY_NAME = 60;
/** The beginning of a member's id. It is enough to tell the people of one family apart. */
const SHORT_ID = 8;

/** Families are managed only from the console of the container, never over the network. */
export function familyCommand(db: Database, publicUrl: string, args: string[]): string {
  const families = new Families(db);
  const sync = new Sync(db, families);
  const [command, first = "", second = ""] = args;

  const byNumber = (number: string): Family => {
    const family = families.all().find((other) => String(other.number) === number);
    if (!family) throw new CommandError(`Семьи с номером ${number} нет. Номера: family list`);
    return family;
  };
  const code = ({ code }: Invite) =>
    [
      `Код:    ${code.slice(0, 3)} ${code.slice(3)}`,
      `Ссылка: ${publicUrl}/#${code}`,
      "Действует 10 минут, один раз.",
    ].join("\n");

  switch (command) {
    case "create": {
      const name = first.trim().slice(0, MAX_FAMILY_NAME);
      if (!name) throw new CommandError('Укажите название: family create "Дача"');
      const family = families.create(name);
      const invite = families.invite("admin", family.id);
      return `Семья «${name}» создана, номер ${family.number}.\n${code(invite)}`;
    }
    case "list": {
      const lines = families.all().map(({ id, number, name, head }) => {
        const devices = families.activeDevices(id);
        const members = new Set(devices.map(({ member }) => member));
        const chief = head ? `глава ${shown(sync.names(id).get(head))}, ` : "";
        return `${number}  ${name}: ${chief}участников ${members.size}, устройств ${devices.length}`;
      });
      return lines.join("\n") || 'Семей пока нет. Создать: family create "Дача"';
    }
    case "invite": {
      const family = byNumber(first);
      return `Приглашение в семью «${family.name}».\n${code(families.invite("admin", family.id))}`;
    }
    case "head": {
      const family = byNumber(first);
      const devices = families.activeDevices(family.id);
      const byId = devices.filter(({ member }) => member.slice(0, SHORT_ID) === second);
      // Any member can change the names in the list, so only the ones given while joining decide.
      const byName = devices.filter(
        ({ asked_name: name }) => name && normalizeName(name) === normalizeName(second),
      );
      const found = new Set((byId.length > 0 ? byId : byName).map(({ member }) => member));
      const [member] = found;
      if (!member || found.size > 1) {
        const names = sync.names(family.id);
        const people = devices.map(
          ({ member, asked_name: name, label }) =>
            `${member.slice(0, SHORT_ID)}  ${shown(names.get(member))}, при входе: ${shown(name)}, ${label}`,
        );
        const hint = `Повторите с кодом: family head ${family.number} КОД\n${people.join("\n")}`;
        throw new CommandError(
          `Не ясно, кто «${second}». ${people.length > 0 ? hint : "В семье пока никого нет."}`,
        );
      }
      families.setHead("admin", family.id, member);
      return `${second}: теперь глава семьи «${family.name}».`;
    }
    default:
      throw new CommandError(HELP);
  }
}

/** A name comes from a phone, so it must not move the cursor or paint over other lines. */
function shown(name: string | null | undefined): string {
  return name?.replace(/\p{C}/gu, "").slice(0, MAX_PERSON) || "без имени";
}
