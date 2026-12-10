import { expect, test } from "@playwright/test";
import { hostAction, join, launch, newHost, newPhone, QUIZ_ATELIER, QUIZ_CULTURE } from "./helpers";

test("session complète : animateur, projection et deux participants dans des contextes séparés", async ({ browser }) => {
  const host = await newHost(browser);
  const { sessionId, code, projectionUrl } = await launch(host.page, QUIZ_CULTURE);

  // Projection : accès séparé, sans compte animateur
  const projCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const proj = await projCtx.newPage();
  await proj.goto(projectionUrl);
  await expect(proj.getByText(code).first()).toBeVisible();

  const alice = await newPhone(browser);
  const bob = await newPhone(browser);
  await join(alice.page, code, "Alice");
  await join(bob.page, code, "Bob");

  // Pseudo déjà pris (insensible à la casse et aux accents)
  const carol = await newPhone(browser);
  await carol.page.goto(`/rejoindre?code=${code}`);
  await carol.page.getByLabel("Votre pseudo").fill("alice");
  await carol.page.getByRole("button", { name: "Entrer dans la salle" }).click();
  await expect(carol.page.getByText(/déjà pris/i)).toBeVisible();
  await carol.ctx.close();

  await expect(proj.getByText("Alice")).toBeVisible();
  await expect(host.page.getByText("Bob").first()).toBeVisible();

  // Question 1
  await hostAction(host.page, /Démarrer la session/);
  await expect(alice.page.getByRole("heading", { name: "Quel est le plus long fleuve de France ?" })).toBeVisible();
  await expect(proj.getByText("Quel est le plus long fleuve de France ?")).toBeVisible();
  // Aucune bonne réponse ni explication côté projection avant la correction
  await expect(proj.getByText(/Ardèche/)).toHaveCount(0);

  await alice.page.getByRole("button", { name: /La Loire/ }).click();
  await expect(alice.page.getByRole("heading", { name: "Réponse enregistrée" })).toBeVisible();
  await bob.page.getByRole("button", { name: /La Seine/ }).click();
  await expect(bob.page.getByRole("heading", { name: "Réponse enregistrée" })).toBeVisible();

  // Tout le monde a répondu : la manche se clôt, l'animateur révèle
  await hostAction(host.page, /Afficher les résultats/);
  await expect(alice.page.getByRole("heading", { name: "Bonne réponse !" })).toBeVisible();
  await expect(bob.page.getByRole("heading", { name: "Mauvaise réponse" })).toBeVisible();
  await expect(proj.getByText(/Ardèche/)).toBeVisible();

  await hostAction(host.page, /Afficher le classement/);
  await expect(proj.getByText("Alice").first()).toBeVisible();
  await hostAction(host.page, /Question suivante/);

  // Question 2 : Bob recharge sa page en pleine manche et retrouve sa place
  await expect(bob.page.getByText(/tour Eiffel/)).toBeVisible();
  await bob.page.reload();
  await expect(bob.page.getByText(/tour Eiffel/)).toBeVisible();
  await bob.page.getByRole("button", { name: /Vrai/ }).click();
  await expect(bob.page.getByRole("heading", { name: "Réponse enregistrée" })).toBeVisible();
  // Rechargement : la réponse reste enregistrée, pas de seconde réponse possible
  await bob.page.reload();
  await expect(bob.page.getByRole("heading", { name: "Réponse enregistrée" })).toBeVisible();

  // L'animateur recharge : l'état est restauré (1 réponse sur 2)
  await host.page.reload();
  await expect(host.page.getByText(/1\s*\/\s*2/).first()).toBeVisible();
  await hostAction(host.page, /Clore les réponses/);
  await hostAction(host.page, /Afficher les résultats/);
  await expect(alice.page.getByRole("heading", { name: "Pas de réponse" })).toBeVisible();

  // Fin de session
  await host.page.getByRole("button", { name: /Terminer la session/ }).click();
  await host.page.getByRole("dialog").getByRole("button", { name: "Terminer" }).click();
  await expect(alice.page.getByRole("heading", { name: /Merci Alice/ })).toBeVisible();
  await expect(proj.getByText(/Alice/).first()).toBeVisible();

  // Export CSV : une ligne par participant × question jouée
  const res = await host.page.request.get(`/api/sessions/${sessionId}/export`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/csv");
  const csv = await res.text();
  const lines = csv.trim().split(/\r\n/);
  expect(lines).toHaveLength(1 + 2 * 2);
  expect(csv).toContain("Alice");
  expect(csv).toContain("(sans réponse)");

  // Rapport depuis l'historique
  await host.page.goto(`/animateur/sessions/${sessionId}/rapport`);
  await expect(host.page.getByRole("heading", { name: "Par participant" })).toBeVisible();
  await expect(host.page.getByRole("cell", { name: "Alice" })).toBeVisible();

  // Le participant ne peut plus rejoindre une session terminée
  const late = await newPhone(browser);
  await late.page.goto(`/rejoindre?code=${code}`);
  await expect(late.page.getByText(/Code de salle inconnu/).first()).toBeVisible();

  for (const c of [host.ctx, projCtx, alice.ctx, bob.ctx, late.ctx]) await c.close();
});

test("mode interaction : sondage sans classement ni points", async ({ browser }) => {
  const host = await newHost(browser);
  const { code } = await launch(host.page, QUIZ_ATELIER);
  const p = await newPhone(browser);
  await join(p.page, code, "Dana");
  await hostAction(host.page, /Démarrer la session/);
  await expect(p.page.getByRole("radiogroup", { name: "Valeur sur l'échelle" })).toBeVisible();
  await p.page.getByRole("radio").first().click();
  await p.page.getByRole("button", { name: /Valider|Envoyer/ }).click();
  await expect(p.page.getByRole("heading", { name: "Réponse enregistrée" })).toBeVisible();
  await hostAction(host.page, /Afficher les résultats/);
  await expect(p.page.getByRole("heading", { name: "Merci pour votre réponse" })).toBeVisible();
  await expect(p.page.getByText(/pts/)).toHaveCount(0);
  await expect(host.page.getByRole("button", { name: /Afficher le classement/ })).toHaveCount(0);
  await host.ctx.close();
  await p.ctx.close();
});

test("un autre animateur ne peut ni piloter ni consulter la session", async ({ browser }) => {
  const host = await newHost(browser);
  const { sessionId } = await launch(host.page, QUIZ_CULTURE);

  const other = await browser.newContext();
  const page = await other.newPage();
  const email = `autre-${Date.now()}@example.test`;
  await page.goto("/inscription");
  await page.getByLabel("Nom affiché").fill("Autre animateur");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Mot de passe", { exact: true }).fill("motdepasse-solide");
  await page.getByRole("button", { name: /Créer/ }).click();
  await page.waitForURL(/\/animateur$/);

  const r1 = await page.goto(`/animateur/sessions/${sessionId}`);
  expect(r1?.status()).toBe(404);
  const r2 = await page.request.get(`/api/sessions/${sessionId}/export`);
  expect(r2.status()).toBe(403);
  const r3 = await page.request.delete(`/api/sessions/${sessionId}`);
  expect(r3.status()).toBe(403);
  // Sans compte : redirection vers la connexion
  const anon = await browser.newContext();
  const a = await anon.newPage();
  await a.goto(`/animateur/sessions/${sessionId}`);
  await expect(a).toHaveURL(/\/connexion/);
  for (const c of [host.ctx, other, anon]) await c.close();
});
