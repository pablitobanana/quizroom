/** Configuration serveur (jamais importée par le code client). */
const list = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);

export const env = {
  get appUrl() {
    // RENDER_EXTERNAL_URL est fourni automatiquement par l'hébergeur Render.
    return (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000").replace(/\/$/, "");
  },
  /** Origines supplémentaires autorisées (accès depuis d'autres appareils du réseau local, proxy…). */
  get trustedOrigins() {
    return [this.appUrl, ...list(process.env.TRUSTED_ORIGINS)];
  },
  get isProd() {
    return process.env.NODE_ENV === "production";
  },
  get secureCookies() {
    return this.appUrl.startsWith("https://");
  },
};
