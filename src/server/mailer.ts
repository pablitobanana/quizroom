import nodemailer from "nodemailer";
import { env } from "./env";

/**
 * Envoi d'e-mails transactionnels.
 * - SMTP_URL défini : envoi réel (ex. Mailpit en local via docker compose, ou un fournisseur SMTP).
 * - Sinon, en développement uniquement : le lien est affiché dans la console du serveur.
 * - Sinon, en production : l'envoi échoue explicitement.
 */
export async function sendMail(to: string, subject: string, text: string, html: string): Promise<void> {
  const url = process.env.SMTP_URL;
  if (!url) {
    if (env.isProd) throw new Error("SMTP_URL n'est pas configuré : impossible d'envoyer l'e-mail.");
    console.info(`[mail:dev] Aucun SMTP configuré. E-mail pour ${to.replace(/(.).+@/, "$1***@")} — ${subject}\n${text}`);
    return;
  }
  const transport = nodemailer.createTransport(url);
  await transport.sendMail({ from: process.env.MAIL_FROM ?? "Quizroom <no-reply@quizroom.local>", to, subject, text, html });
}

export const mailConfigured = () => !!process.env.SMTP_URL;
