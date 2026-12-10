import { expect, test } from "@playwright/test";
import { launch, newHost, newPhone, QUIZ_CULTURE } from "./helpers";

const SHOTS = process.env.AVATAR_SHOTS;

test("le participant choisit un avatar, visible dans la salle et sur la projection", async ({ browser }) => {
  const host = await newHost(browser);
  const { code, projectionUrl } = await launch(host.page, QUIZ_CULTURE);
  const screenCtx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const screen = await screenCtx.newPage();
  await screen.goto(projectionUrl);

  const phone = await newPhone(browser);
  await phone.page.goto(`/rejoindre?code=${code}`);
  const picker = phone.page.getByRole("radiogroup", { name: "Choisir un avatar" });
  await expect(picker.getByRole("radio")).toHaveCount(50);
  await expect(picker.getByRole("radio", { checked: true })).toHaveCount(1);
  await picker.getByRole("radio", { name: "Licorne" }).click();
  await expect(picker.getByRole("radio", { name: "Licorne" })).toHaveAttribute("aria-checked", "true");
  await phone.page.getByLabel("Votre pseudo").fill("Zoé");
  if (SHOTS) await phone.page.screenshot({ path: `${SHOTS}/avatar-choix.png` });
  await phone.page.getByRole("button", { name: "Entrer dans la salle" }).click();
  await phone.page.waitForURL(/\/jouer\//);
  await expect(phone.page.getByText("🦄").first()).toBeVisible();

  await expect(screen.getByRole("listitem").filter({ hasText: "Zoé" })).toContainText("🦄");
  await expect(host.page.getByRole("listitem").filter({ hasText: "Zoé" })).toContainText("🦄");
  if (SHOTS) {
    await phone.page.screenshot({ path: `${SHOTS}/avatar-bienvenue.png` });
    await screen.screenshot({ path: `${SHOTS}/avatar-projection.png` });
  }
  await Promise.all([host.ctx.close(), screenCtx.close(), phone.ctx.close()]);
});
