// Applique les migrations au démarrage, en réessayant tant que la base n'est pas joignable
// (base qui vient d'être créée ou qui redémarre chez l'hébergeur).
import { spawnSync } from "node:child_process";

const attempts = Number(process.env.MIGRATE_ATTEMPTS ?? 12);
for (let i = 1; i <= attempts; i++) {
  const r = spawnSync("npx", ["prisma", "migrate", "deploy"], { stdio: "inherit" });
  if (r.status === 0) process.exit(0);
  if (i < attempts) {
    console.log(`[quizroom] base de données injoignable, nouvel essai dans 5 s (${i}/${attempts})…`);
    await new Promise((res) => setTimeout(res, 5000));
  }
}
console.error("[quizroom] migrations impossibles : vérifiez DATABASE_URL et que la base est dans la même région que le service.");
process.exit(1);
