"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { Button, Card, ErrorBox, Field, Input, Logo } from "@/components/ui";

function safeNext(v: string | null) {
  return v && v.startsWith("/animateur") ? v : "/animateur";
}

function translate(message?: string, code?: string) {
  const map: Record<string, string> = {
    INVALID_EMAIL_OR_PASSWORD: "E-mail ou mot de passe incorrect.",
    USER_ALREADY_EXISTS: "Un compte existe déjà avec cet e-mail.",
    USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Un compte existe déjà avec cet e-mail.",
    PASSWORD_TOO_SHORT: "Le mot de passe doit contenir au moins 8 caractères.",
    INVALID_TOKEN: "Ce lien n'est plus valide. Refaites une demande.",
    INVALID_EMAIL: "Adresse e-mail invalide.",
  };
  if (code && map[code]) return map[code];
  if (message?.toLowerCase().includes("too many")) return "Trop de tentatives. Patientez une minute.";
  return message || "Une erreur est survenue. Réessayez.";
}

function Shell({ title, children, footer }: { title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="bg-dots flex min-h-dvh flex-col">
      <header className="px-4 py-4 sm:px-8">
        <Link href="/" aria-label="Accueil Quizroom">
          <Logo />
        </Link>
      </header>
      <main id="contenu" className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-16">
        <Card className="space-y-5 p-6 sm:p-8">
          <h1 className="text-2xl font-black">{title}</h1>
          {children}
        </Card>
        {footer && <div className="mt-4 text-center text-sm text-ink-soft">{footer}</div>}
      </main>
    </div>
  );
}

export function SignInForm({ demo }: { demo: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await authClient.signIn.email({ email, password });
    if (error) {
      setError(translate(error.message, error.code));
      setBusy(false);
      return;
    }
    router.replace(safeNext(params.get("suite")));
    router.refresh();
  };
  return (
    <Shell
      title="Espace animateur"
      footer={
        <>
          Pas encore de compte ?{" "}
          <Link className="font-semibold text-ember underline" href="/inscription">
            Créer un compte
          </Link>
        </>
      }
    >
      {demo && (
        <div className="rounded-xl bg-lagoon-soft p-3 text-sm text-lagoon-dark">
          <p className="font-semibold">Accès de démonstration local</p>
          <p>
            demo@quizroom.local / quizroom-demo{" "}
            <button
              type="button"
              className="font-semibold underline"
              onClick={() => {
                setEmail("demo@quizroom.local");
                setPassword("quizroom-demo");
              }}
            >
              Remplir
            </button>
          </p>
        </div>
      )}
      <form onSubmit={submit} className="space-y-4">
        <Field label="E-mail">{(p) => <Input {...p} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label="Mot de passe">{(p) => <Input {...p} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" size="lg" className="w-full" busy={busy}>
          Se connecter
        </Button>
        <p className="text-center text-sm">
          <Link href="/mot-de-passe-oublie" className="font-semibold text-ink-soft underline">
            Mot de passe oublié ?
          </Link>
        </p>
      </form>
    </Shell>
  );
}

export function SignUpForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await authClient.signUp.email({ email, password, name: name.trim() });
    if (error) {
      setError(translate(error.message, error.code));
      setBusy(false);
      return;
    }
    router.replace("/animateur");
    router.refresh();
  };
  return (
    <Shell
      title="Créer un compte animateur"
      footer={
        <>
          Déjà inscrit ?{" "}
          <Link className="font-semibold text-ember underline" href="/connexion">
            Se connecter
          </Link>
        </>
      }
    >
      <p className="text-sm text-ink-soft">Le compte sert uniquement à créer et animer vos questionnaires. Les participants n&apos;ont pas besoin de compte.</p>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nom affiché">{(p) => <Input {...p} autoComplete="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="E-mail">{(p) => <Input {...p} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label="Mot de passe" hint="8 caractères minimum.">
          {(p) => <Input {...p} type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" size="lg" className="w-full" busy={busy}>
          Créer mon compte
        </Button>
      </form>
    </Shell>
  );
}

export function ForgotForm({ mailConfigured }: { mailConfigured: boolean }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reinitialiser" });
    setBusy(false);
    if (error) setError(translate(error.message, error.code));
    else setSent(true);
  };
  return (
    <Shell title="Mot de passe oublié" footer={<Link href="/connexion" className="font-semibold underline">Retour à la connexion</Link>}>
      {sent ? (
        <div role="status" className="space-y-2 text-sm">
          <p className="font-semibold">Si un compte existe pour {email}, un e-mail contenant un lien de réinitialisation (valable 1 heure) vient d&apos;être envoyé.</p>
          {!mailConfigured && <p className="text-muted">Mode développement : aucun serveur SMTP n&apos;est configuré, le lien est affiché dans la console du serveur.</p>}
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="E-mail du compte">{(p) => <Input {...p} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
          {error && <ErrorBox>{error}</ErrorBox>}
          <Button type="submit" size="lg" className="w-full" busy={busy}>
            Recevoir un lien
          </Button>
        </form>
      )}
    </Shell>
  );
}

export function ResetForm() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token");
  const invalid = params.get("error");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    setError(null);
    const { error } = await authClient.resetPassword({ newPassword: password, token });
    setBusy(false);
    if (error) setError(translate(error.message, error.code));
    else router.replace("/connexion?reinitialise=1");
  };
  return (
    <Shell title="Nouveau mot de passe">
      {!token || invalid ? (
        <ErrorBox>
          Ce lien est invalide ou a expiré.{" "}
          <Link href="/mot-de-passe-oublie" className="underline">
            Refaire une demande
          </Link>
        </ErrorBox>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Nouveau mot de passe" hint="8 caractères minimum.">
            {(p) => <Input {...p} type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
          {error && <ErrorBox>{error}</ErrorBox>}
          <Button type="submit" size="lg" className="w-full" busy={busy}>
            Enregistrer
          </Button>
        </form>
      )}
    </Shell>
  );
}
