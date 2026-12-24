import { backupCommand } from "./backup-command";
import { CommandError } from "./command-error";
import { readConfig } from "./config";
import { openDatabase } from "./database";
import { Refusal } from "./families";
import { familyCommand } from "./family-command";

const { dataDir, publicUrl } = readConfig();
const [topic, ...args] = process.argv.slice(2);
try {
  const text =
    topic === "backup"
      ? backupCommand(dataDir, args)
      : familyCommand(openDatabase(dataDir), publicUrl, topic === "family" ? args : []);
  console.log(text);
  process.exit(0);
} catch (error) {
  if (error instanceof CommandError) console.error(error.message);
  else if (error instanceof Refusal) console.error(`Не получилось: ${error.reason}`);
  else console.error(error);
  process.exit(1);
}
