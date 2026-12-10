/** Formatage partagé client/serveur. */
export function formatDate(d: string | number | Date) {
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: process.env.NEXT_PUBLIC_TZ || "Europe/Paris" }).format(new Date(d));
}
