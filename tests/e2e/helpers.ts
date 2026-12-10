import { devices, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

export const DEMO = { email: "demo@quizroom.local", password: "quizroom-demo" };
export const QUIZ_CULTURE = "Culture générale — le grand mix";
export const QUIZ_ATELIER = "Atelier formation — bilan et attentes";

export async function login(page: Page, email = DEMO.email, password = DEMO.password) {
  await page.goto("/connexion");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Mot de passe", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL(/\/animateur$/);
}

export async function newHost(browser: Browser): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await login(page);
  return { ctx, page };
}

/** Ouvre l'écran de lancement d'un questionnaire du tableau de bord, applique `configure`, ouvre la salle. */
export async function launch(page: Page, title: string, configure?: (page: Page) => Promise<void>) {
  await page.goto("/animateur");
  const card = page.getByRole("listitem").filter({ hasText: title });
  await card.getByRole("link", { name: "Lancer" }).click();
  await page.waitForURL(/\/lancer$/);
  if (configure) await configure(page);
  await page.getByRole("button", { name: "Ouvrir la salle" }).click();
  await page.waitForURL(/\/animateur\/sessions\/[^/]+$/);
  const sessionId = page.url().split("/").pop()!;
  const code = (await page.getByLabel(/^Code /).first().textContent())!.trim();
  expect(code).toMatch(/^[A-Z0-9]{6}$/);
  const projectionUrl = (await page.getByRole("link", { name: /Ouvrir la projection/ }).getAttribute("href"))!;
  return { sessionId, code, projectionUrl };
}

export async function newPhone(browser: Browser) {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], locale: "fr-FR" });
  return { ctx, page: await ctx.newPage() };
}

export async function join(page: Page, code: string, nickname: string) {
  await page.goto(`/rejoindre?code=${code}`);
  await page.getByLabel("Votre pseudo").fill(nickname);
  await page.getByRole("button", { name: "Entrer dans la salle" }).click();
  await page.waitForURL(/\/jouer\//);
  await expect(page.getByRole("heading", { name: `Bienvenue, ${nickname} !` })).toBeVisible();
}

export async function hostAction(page: Page, label: string | RegExp) {
  const btn = page.getByRole("button", { name: label });
  await expect(btn).toBeEnabled();
  await btn.click();
}
