import Link from "next/link";
import { ButtonLink, Logo } from "@/components/ui";
import { HomeJoin } from "./HomeJoin";

const USES = [
  { title: "Réunions", text: "Brise-glace, sondages express et questions du public sans lever la main." },
  { title: "Formations", text: "Vérifiez les acquis, recueillez les attentes et le ressenti en direct." },
  { title: "Classes", text: "Révisions ludiques, correction immédiate et explications après chaque question." },
  { title: "Entre amis", text: "Un quiz compétitif avec podium, chrono et bonus de rapidité." },
];

const TYPES = ["QCM", "Choix multiples", "Vrai ou faux", "Texte court", "Remise en ordre", "Sondage", "Échelle", "Nuage de mots", "Réponse ouverte"];

export default function Home() {
  return (
    <div className="bg-dots min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <Link href="/connexion" className="text-sm font-semibold text-ink-soft hover:text-ink">
          Connexion animateur
        </Link>
      </header>
      <main id="contenu" className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <section className="grid items-center gap-10 py-8 lg:grid-cols-[1.1fr_1fr] lg:py-16">
          <div className="space-y-5">
            <p className="inline-flex rounded-full bg-lagoon-soft px-3 py-1 text-sm font-semibold text-lagoon-dark">Quiz, sondages et nuages de mots en direct</p>
            <h1 className="text-4xl font-black leading-[1.05] sm:text-6xl">
              Faites participer
              <br />
              <span className="text-ember">toute la salle.</span>
            </h1>
            <p className="max-w-xl text-lg text-ink-soft">
              Les participants rejoignent depuis leur téléphone avec un code, sans compte. Vous pilotez depuis votre ordinateur, la projection affiche la question, le chrono et les résultats.
            </p>
          </div>
          <div className="grid gap-4">
            <section aria-labelledby="join-title" className="rounded-3xl bg-ink p-6 text-white shadow-xl sm:p-8">
              <h2 id="join-title" className="text-2xl font-black">
                Rejoindre une session
              </h2>
              <p className="mt-1 text-sm text-white/75">Saisissez le code affiché par l&apos;animateur.</p>
              <HomeJoin />
            </section>
            <section aria-labelledby="host-title" className="rounded-3xl border border-line bg-white p-6 sm:p-8">
              <h2 id="host-title" className="text-2xl font-black">
                Espace animateur
              </h2>
              <p className="mt-1 text-sm text-ink-soft">Créez vos questionnaires, lancez une salle et suivez les résultats.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <ButtonLink href="/animateur" variant="primary">
                  Accéder à mon espace
                </ButtonLink>
                <ButtonLink href="/inscription" variant="secondary">
                  Créer un compte
                </ButtonLink>
              </div>
            </section>
          </div>
        </section>

        <section aria-labelledby="uses" className="py-10">
          <h2 id="uses" className="text-2xl font-black">
            Pensé pour chaque contexte
          </h2>
          <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {USES.map((u, i) => (
              <li key={u.title} className="rounded-2xl border border-line bg-white p-5">
                <span aria-hidden className={["text-ans-a", "text-ans-b", "text-ans-c", "text-ans-d"][i] + " text-2xl font-black"}>
                  {["▲", "◆", "●", "■"][i]}
                </span>
                <h3 className="mt-2 font-bold">{u.title}</h3>
                <p className="mt-1 text-sm text-ink-soft">{u.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="types" className="py-6">
          <h2 id="types" className="text-2xl font-black">
            9 types de questions
          </h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {TYPES.map((t) => (
              <li key={t} className="rounded-full bg-white px-4 py-2 text-sm font-semibold ring-1 ring-line">
                {t}
              </li>
            ))}
          </ul>
        </section>
      </main>
      <footer className="border-t border-line py-6 text-center text-xs text-muted">Quizroom — les participants jouent sous pseudonyme, sans adresse e-mail.</footer>
    </div>
  );
}
