import { LIMITS } from "@/lib/quiz/schema";

/** Liste courte de termes refusés dans les pseudos (complétable). */
const BLOCKED = ["connard", "connasse", "salope", "encule", "putain", "nazi", "hitler", "batard"];
/** Termes courts refusés uniquement s'ils constituent tout le pseudo. */
const BLOCKED_EXACT = ["pd", "fdp", "ntm", "pute"];

export function nicknameKey(n: string): string {
  return n
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("fr")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .slice(0, LIMITS.nickname);
}

/** Valide un pseudo ; renvoie le pseudo nettoyé ou un message d'erreur. */
export function checkNickname(raw: string): { ok: true; nickname: string; key: string } | { ok: false; message: string } {
  const nickname = raw.normalize("NFC").replace(/\s+/g, " ").trim();
  if (nickname.length < 2) return { ok: false, message: "Le pseudo doit contenir au moins 2 caractères." };
  if (nickname.length > LIMITS.nickname) return { ok: false, message: `Le pseudo doit contenir au plus ${LIMITS.nickname} caractères.` };
  if (!/^[\p{L}\p{N} _.'’-]+$/u.test(nickname)) return { ok: false, message: "Utilisez uniquement des lettres, chiffres, espaces et - _ . '" };
  const key = nicknameKey(nickname);
  if (key.length < 2) return { ok: false, message: "Le pseudo doit contenir au moins 2 lettres ou chiffres." };
  if (BLOCKED.some((w) => key.includes(w)) || BLOCKED_EXACT.includes(key)) return { ok: false, message: "Ce pseudo n'est pas autorisé. Choisissez-en un autre." };
  return { ok: true, nickname, key };
}
