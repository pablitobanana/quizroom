/** Avatars proposés aux participants (emoji : aucune image à charger, lisibles sur la projection). */
export const AVATARS = [
  // Animaux
  { id: "renard", emoji: "🦊", label: "Renard" },
  { id: "lion", emoji: "🦁", label: "Lion" },
  { id: "tigre", emoji: "🐯", label: "Tigre" },
  { id: "panda", emoji: "🐼", label: "Panda" },
  { id: "koala", emoji: "🐨", label: "Koala" },
  { id: "ours", emoji: "🐻", label: "Ours" },
  { id: "ours-polaire", emoji: "🐻‍❄️", label: "Ours polaire" },
  { id: "chat", emoji: "🐱", label: "Chat" },
  { id: "chien", emoji: "🐶", label: "Chien" },
  { id: "lapin", emoji: "🐰", label: "Lapin" },
  { id: "grenouille", emoji: "🐸", label: "Grenouille" },
  { id: "singe", emoji: "🐵", label: "Singe" },
  { id: "pingouin", emoji: "🐧", label: "Manchot" },
  { id: "hibou", emoji: "🦉", label: "Hibou" },
  { id: "licorne", emoji: "🦄", label: "Licorne" },
  { id: "dragon", emoji: "🐲", label: "Dragon" },
  { id: "pieuvre", emoji: "🐙", label: "Pieuvre" },
  { id: "dauphin", emoji: "🐬", label: "Dauphin" },
  { id: "requin", emoji: "🦈", label: "Requin" },
  { id: "tortue", emoji: "🐢", label: "Tortue" },
  { id: "girafe", emoji: "🦒", label: "Girafe" },
  { id: "zebre", emoji: "🦓", label: "Zèbre" },
  { id: "elephant", emoji: "🐘", label: "Éléphant" },
  { id: "paresseux", emoji: "🦥", label: "Paresseux" },
  { id: "herisson", emoji: "🦔", label: "Hérisson" },
  { id: "flamant", emoji: "🦩", label: "Flamant rose" },
  { id: "perroquet", emoji: "🦜", label: "Perroquet" },
  { id: "papillon", emoji: "🦋", label: "Papillon" },
  { id: "abeille", emoji: "🐝", label: "Abeille" },
  { id: "dinosaure", emoji: "🦖", label: "T-rex" },
  // Personnages
  { id: "robot", emoji: "🤖", label: "Robot" },
  { id: "alien", emoji: "👽", label: "Extraterrestre" },
  { id: "fantome", emoji: "👻", label: "Fantôme" },
  { id: "magicien", emoji: "🧙", label: "Magicien" },
  { id: "fee", emoji: "🧚", label: "Fée" },
  { id: "vampire", emoji: "🧛", label: "Vampire" },
  { id: "super-heros", emoji: "🦸", label: "Super-héros" },
  { id: "ninja", emoji: "🥷", label: "Ninja" },
  { id: "astronaute", emoji: "🧑‍🚀", label: "Astronaute" },
  { id: "pirate", emoji: "🏴‍☠️", label: "Pirate" },
  { id: "detective", emoji: "🕵️", label: "Détective" },
  { id: "chef", emoji: "🧑‍🍳", label: "Chef cuisinier" },
  { id: "rockstar", emoji: "🧑‍🎤", label: "Rock star" },
  { id: "clown", emoji: "🤡", label: "Clown" },
  { id: "cool", emoji: "😎", label: "Lunettes de soleil" },
  // Objets et gourmandises
  { id: "pizza", emoji: "🍕", label: "Pizza" },
  { id: "donut", emoji: "🍩", label: "Donut" },
  { id: "avocat", emoji: "🥑", label: "Avocat" },
  { id: "fusee", emoji: "🚀", label: "Fusée" },
  { id: "etoile", emoji: "🌟", label: "Étoile" },
] as const;

export type AvatarId = (typeof AVATARS)[number]["id"];

const BY_ID = new Map<string, (typeof AVATARS)[number]>(AVATARS.map((a) => [a.id, a]));

export function isAvatarId(id: unknown): id is AvatarId {
  return typeof id === "string" && BY_ID.has(id);
}

export function randomAvatarId(): AvatarId {
  return AVATARS[Math.floor(Math.random() * AVATARS.length)]!.id;
}

/** Emoji d'un avatar ; chaîne vide si inconnu (anciens participants). */
export function avatarEmoji(id: string | null | undefined): string {
  return (id && BY_ID.get(id)?.emoji) || "";
}

export function avatarLabel(id: string | null | undefined): string {
  return (id && BY_ID.get(id)?.label) || "";
}
