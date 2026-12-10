import { expect, test } from "@playwright/test";
import { hostAction, join, launch, login, newPhone } from "./helpers";

test("création manuelle d'un questionnaire, sauvegarde automatique puis lancement", async ({ page, browser }) => {
  await login(page);
  await page.getByRole("button", { name: "+ Nouveau questionnaire" }).click();
  await page.waitForURL(/\/animateur\/questionnaires\/[^/]+$/);

  const title = `Quiz manuel ${Date.now()}`;
  await page.getByPlaceholder("Titre du questionnaire").fill(title);
  await page.getByRole("button", { name: "+ Ajouter une question" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: /Vrai ou faux/ }).click();
  await page.getByLabel("Énoncé").fill("La Terre tourne autour du Soleil.");
  await expect(page.getByText(/Enregistré/)).toBeVisible({ timeout: 15_000 });

  // Persistance : rechargement de l'éditeur
  await page.reload();
  await expect(page.getByPlaceholder("Titre du questionnaire")).toHaveValue(title);
  await expect(page.getByLabel("Énoncé")).toHaveValue("La Terre tourne autour du Soleil.");

  const { code } = await launch(page, title);
  const p = await newPhone(browser);
  await join(p.page, code, "Eve");
  await hostAction(page, /Démarrer la session/);
  await p.page.getByRole("button", { name: /Vrai/ }).click();
  await hostAction(page, /Afficher les résultats/);
  await expect(p.page.getByRole("heading", { name: "Bonne réponse !" })).toBeVisible();
  await p.ctx.close();
});

test("import JSON : fichier valide accepté, fichier invalide refusé avec un message clair", async ({ page }) => {
  await login(page);
  const valid = {
    format: "quizroom.quiz",
    version: 1,
    quiz: {
      title: "Importé par le test",
      description: "",
      questions: [{ type: "truefalse", prompt: "Paris est la capitale de la France.", explanation: "", points: 1, timeLimit: null, answer: true }],
    },
  };
  await page.getByLabel("Fichier JSON à importer").setInputFiles({ name: "quiz.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(valid)) });
  await page.waitForURL(/\/animateur\/questionnaires\/[^/]+$/);
  await expect(page.getByPlaceholder("Titre du questionnaire")).toHaveValue("Importé par le test");

  await page.goto("/animateur");
  await page.getByLabel("Fichier JSON à importer").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from('{"format":"autre","quiz":') });
  await expect(page.getByText(/JSON valide/)).toBeVisible();
  await expect(page).toHaveURL(/\/animateur$/);
});
