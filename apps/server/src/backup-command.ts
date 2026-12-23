import { backupsIn, canReadDatabase, makeBackup, requestRestore } from "./backups";
import { CommandError } from "./command-error";
import { openDatabase } from "./database";

const HELP = `Команды:
  backup list            все копии
  backup now             сделать копию сейчас
  backup restore ДЕНЬ    вернуть копию при следующем запуске`;

const DAMAGED = `Нынешняя база не читается, и узнать, кого отключили после этой копии, нельзя.
Если вернуть копию, их устройства снова получат доступ. Потом проверьте список устройств.
Если согласны: backup restore`;

/**
 * Backups are made every night. The admin looks at them and brings one back. It has to work also
 * when the database is damaged, so only a new backup opens it.
 */
export function backupCommand(dataDir: string, args: string[]): string {
  const [command, name = "", flag] = args;
  switch (command) {
    case "list":
      return backupsIn(dataDir).join("\n") || "Копий пока нет. Первая появится ночью.";
    case "now": {
      const db = openDatabase(dataDir);
      try {
        return `Копия готова: ${makeBackup(db, dataDir)}`;
      } finally {
        db.close();
      }
    }
    case "restore": {
      if (!backupsIn(dataDir).includes(name)) {
        throw new CommandError(`Копии «${name}» нет. Все копии: backup list`);
      }
      const force = flag === "--force";
      if (!force && !canReadDatabase(dataDir)) {
        throw new CommandError(`${DAMAGED} ${name} --force`);
      }
      requestRestore(dataDir, name, force);
      return [
        `Копия ${name} вернётся при запуске: docker compose restart avoska`,
        "Нынешние данные останутся в папке before-restore-…",
      ].join("\n");
    }
    default:
      throw new CommandError(HELP);
  }
}
