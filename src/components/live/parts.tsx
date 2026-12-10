"use client";

import { avatarEmoji } from "@/lib/avatars";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { LeaderboardEntry, RoundResults } from "@/lib/session/results";
import { cx } from "@/components/ui";
import type { LiveStatus } from "@/hooks/useLive";

/** Repères de réponse : lettre + forme + couleur (jamais la couleur seule). */
export const MARKERS = [
  { letter: "A", shape: "triangle", name: "triangle", bg: "bg-ans-a", text: "text-ans-a", ring: "ring-ans-a" },
  { letter: "B", shape: "diamond", name: "losange", bg: "bg-ans-b", text: "text-ans-b", ring: "ring-ans-b" },
  { letter: "C", shape: "circle", name: "rond", bg: "bg-ans-c", text: "text-ans-c", ring: "ring-ans-c" },
  { letter: "D", shape: "square", name: "carré", bg: "bg-ans-d", text: "text-ans-d", ring: "ring-ans-d" },
  { letter: "E", shape: "star", name: "étoile", bg: "bg-ans-e", text: "text-ans-e", ring: "ring-ans-e" },
  { letter: "F", shape: "hexagon", name: "hexagone", bg: "bg-ans-f", text: "text-ans-f", ring: "ring-ans-f" },
  { letter: "G", shape: "circle", name: "rond", bg: "bg-ink-soft", text: "text-ink-soft", ring: "ring-ink-soft" },
  { letter: "H", shape: "square", name: "carré", bg: "bg-ink-soft", text: "text-ink-soft", ring: "ring-ink-soft" },
] as const;
export const marker = (i: number) => MARKERS[i % MARKERS.length]!;

export function Shape({ shape, className }: { shape: string; className?: string }) {
  const common = { fill: "currentColor" };
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cx("h-5 w-5", className)}>
      {shape === "triangle" && <path d="M12 3l10 18H2z" {...common} />}
      {shape === "diamond" && <path d="M12 2l10 10-10 10L2 12z" {...common} />}
      {shape === "circle" && <circle cx="12" cy="12" r="10" {...common} />}
      {shape === "square" && <rect x="3" y="3" width="18" height="18" rx="2" {...common} />}
      {shape === "star" && <path d="M12 2l3 7 7 .6-5.3 4.7 1.6 7.2L12 17.8 5.7 21.5l1.6-7.2L2 9.6 9 9z" {...common} />}
      {shape === "hexagon" && <path d="M7 3h10l5 9-5 9H7l-5-9z" {...common} />}
    </svg>
  );
}

export function MarkerBadge({ index, size = "md" }: { index: number; size?: "sm" | "md" | "lg" }) {
  const m = marker(index);
  const dims = size === "lg" ? "h-14 w-14 text-2xl" : size === "sm" ? "h-7 w-7 text-xs" : "h-10 w-10 text-base";
  return (
    <span aria-hidden className={cx("relative inline-grid shrink-0 place-items-center rounded-xl text-white", m.bg, dims)}>
      <Shape shape={m.shape} className={cx("absolute opacity-25", size === "lg" ? "h-11 w-11" : size === "sm" ? "h-6 w-6" : "h-8 w-8")} />
      <span className="relative font-black">{m.letter}</span>
    </span>
  );
}

export function Countdown({ remainingMs, durationMs, size = "md" }: { remainingMs: number; durationMs: number; size?: "md" | "xl" }) {
  const secs = Math.min(Math.ceil(remainingMs / 1000), Math.ceil(durationMs / 1000));
  const pct = durationMs > 0 ? Math.max(0, Math.min(1, remainingMs / durationMs)) : 0;
  const urgent = secs <= 5;
  const r = 44;
  const c = 2 * Math.PI * r;
  return (
    <div role="timer" aria-label={`${secs} secondes restantes`} className={cx("relative grid place-items-center", size === "xl" ? "h-40 w-40" : "h-20 w-20")}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={urgent ? "#c2410c" : "#0f766e"}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset 0.2s linear" }}
        />
      </svg>
      <span aria-hidden className={cx("tabular font-black", size === "xl" ? "text-6xl" : "text-2xl", urgent && "text-ember")}>
        {secs}
      </span>
    </div>
  );
}

export function QrCode({ value, size = 220, className }: { value: string; size?: number; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(value, { margin: 1, width: size * 2, color: { dark: "#17132e", light: "#ffffff" }, errorCorrectionLevel: "M" })
      .then((d) => alive && setSrc(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [value, size]);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} width={size} height={size} alt={`QR code pour rejoindre : ${value}`} className={cx("rounded-xl bg-white p-2", className)} />
  ) : (
    <div style={{ width: size, height: size }} className={cx("rounded-xl bg-white/50", className)} />
  );
}

export function ConnectionBanner({ status }: { status: LiveStatus }) {
  if (status === "connected" || status === "failed") return null;
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-40 flex items-center justify-center gap-2 bg-warn px-3 py-2 text-sm font-semibold text-white">
      <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-white" />
      {status === "connecting" ? "Connexion en cours…" : "Connexion perdue — reconnexion automatique…"}
    </div>
  );
}

/** Barres de résultats des questions à choix. */
export function ChoiceResults({ results, correctIds, big, showCorrect = true }: { results: RoundResults; correctIds?: string[]; big?: boolean; showCorrect?: boolean }) {
  const choices = results.choices ?? [];
  const max = Math.max(1, ...choices.map((c) => c.count));
  return (
    <div className="space-y-3">
      <ul className={cx("space-y-2", big && "space-y-3")}>
        {choices.map((c, i) => {
          const correct = showCorrect && correctIds?.includes(c.id);
          return (
            <li key={c.id} className="flex items-center gap-3">
              <MarkerBadge index={i} size={big ? "md" : "sm"} />
              <div className="min-w-0 flex-1">
                <div className={cx("flex items-baseline justify-between gap-2", big ? "text-2xl" : "text-sm")}>
                  <span className={cx("truncate font-semibold", correct && "text-ok")}>
                    {correct && <span aria-hidden>✓ </span>}
                    {c.text || `Choix ${marker(i).letter}`}
                    {correct && <span className="sr-only"> (bonne réponse)</span>}
                  </span>
                  <span className="tabular shrink-0 font-bold">
                    {c.count} <span className="font-normal text-muted">· {c.pct} %</span>
                  </span>
                </div>
                <div className={cx("mt-1 overflow-hidden rounded-full bg-ink/8", big ? "h-5" : "h-3")}>
                  <div className={cx("h-full origin-left animate-grow rounded-full", marker(i).bg, showCorrect && !!correctIds?.length && !correct && "opacity-40")} style={{ width: `${(c.count / max) * 100}%` }} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <ResultsFootnote results={results} big={big} />
    </div>
  );
}

export function ResultsFootnote({ results, big }: { results: RoundResults; big?: boolean }) {
  return (
    <p className={cx("text-muted", big ? "text-lg" : "text-xs")}>
      {results.respondents} réponse{results.respondents > 1 ? "s" : ""} · {results.abstentions} abstention{results.abstentions > 1 ? "s" : ""}
      {results.correctCount !== null && ` · ${results.correctCount} bonne${results.correctCount > 1 ? "s" : ""} réponse${results.correctCount > 1 ? "s" : ""}`}
      {results.choices && (results.multipleSelection ? " · plusieurs choix possibles : % des répondants ayant coché chaque option (total > 100 %)" : " · % calculés sur les répondants")}
    </p>
  );
}

export function ScaleResults({ results, big }: { results: RoundResults; big?: boolean }) {
  const s = results.scale;
  if (!s) return null;
  const max = Math.max(1, ...s.distribution.map((d) => d.count));
  return (
    <div className="space-y-3">
      <div className={cx("flex items-end gap-2", big ? "h-64" : "h-36")}>
        {s.distribution.map((d) => (
          <div key={d.value} className="flex flex-1 flex-col items-center justify-end gap-1">
            <span className={cx("tabular font-bold", big ? "text-xl" : "text-xs")}>{d.count}</span>
            <div className="w-full origin-bottom rounded-t-lg bg-lagoon" style={{ height: `${(d.count / max) * 100}%`, minHeight: 4 }} />
            <span className={cx("tabular font-semibold", big ? "text-xl" : "text-xs")}>{d.value}</span>
          </div>
        ))}
      </div>
      <div className={cx("flex justify-between text-muted", big ? "text-lg" : "text-xs")}>
        <span>{s.minLabel}</span>
        <span>{s.maxLabel}</span>
      </div>
      <p className={cx("font-bold", big ? "text-3xl" : "text-base")}>Moyenne : {s.mean === null ? "—" : s.mean.toLocaleString("fr-FR")}</p>
      <ResultsFootnote results={results} big={big} />
    </div>
  );
}

export function WordCloud({ words, big }: { words: { word: string; count: number }[]; big?: boolean }) {
  if (!words.length) return <p className="text-muted">Aucune contribution affichée pour l&apos;instant.</p>;
  const max = Math.max(...words.map((w) => w.count));
  const palette = ["text-ans-a", "text-ans-b", "text-ans-c", "text-ans-d", "text-ans-e", "text-ans-f"];
  return (
    <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2" aria-label="Nuage de mots">
      {words.map((w, i) => {
        const scale = 0.4 + 0.6 * (w.count / max);
        return (
          <li key={w.word} className={cx("animate-pop font-black leading-tight", palette[i % palette.length])} style={{ fontSize: `${(big ? 4 : 2) * scale}rem` }}>
            {w.word}
            <span className="sr-only"> ({w.count})</span>
          </li>
        );
      })}
    </ul>
  );
}

export function TextWall({ texts, big }: { texts: { answerId: string; text: string }[]; big?: boolean }) {
  if (!texts.length) return <p className="text-muted">Aucune réponse affichée pour l&apos;instant.</p>;
  return (
    <ul className={cx("grid gap-3", big ? "grid-cols-2 xl:grid-cols-3" : "grid-cols-1")}>
      {texts.map((t) => (
        <li key={t.answerId} className={cx("animate-rise rounded-2xl bg-white p-4 shadow-sm ring-1 ring-line", big ? "text-2xl" : "text-sm")}>
          {t.text}
        </li>
      ))}
    </ul>
  );
}

export function Leaderboard({ entries, highlight, big, limit }: { entries: LeaderboardEntry[]; highlight?: string; big?: boolean; limit?: number }) {
  const list = limit ? entries.slice(0, limit) : entries;
  if (!list.length) return <p className="text-muted">Aucun participant classé.</p>;
  return (
    <ol className="space-y-2">
      {list.map((e) => {
        const delta = e.previousRank !== null ? e.previousRank - e.rank : 0;
        return (
          <li
            key={e.playerId}
            className={cx(
              "flex animate-rise items-center gap-3 rounded-xl px-4",
              big ? "py-3 text-2xl" : "py-2 text-sm",
              e.playerId === highlight ? "bg-ember text-white" : "bg-white ring-1 ring-line",
            )}
          >
            <span className={cx("tabular w-10 font-black", big && "w-14")}>{e.rank}</span>
            {avatarEmoji(e.avatar) && <span aria-hidden>{avatarEmoji(e.avatar)}</span>}
            <span className="min-w-0 flex-1 truncate font-semibold">{e.nickname}</span>
            {delta !== 0 && (
              <span className={cx("text-xs font-bold", big && "text-base", e.playerId === highlight ? "text-white" : delta > 0 ? "text-ok" : "text-danger")}>
                {delta > 0 ? `▲ ${delta}` : `▼ ${-delta}`}
                <span className="sr-only">{delta > 0 ? " places gagnées" : " places perdues"}</span>
              </span>
            )}
            {e.gained > 0 && <span className={cx("tabular text-xs opacity-80", big && "text-base")}>+{e.gained}</span>}
            <span className="tabular font-black">{e.score.toLocaleString("fr-FR")}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function Podium({ entries }: { entries: LeaderboardEntry[] }) {
  const byRank = [1, 2, 3].map((r) => entries.filter((e) => e.rank === r));
  const order = [1, 0, 2];
  const heights = ["h-56", "h-40", "h-28"];
  const medals = ["Or", "Argent", "Bronze"];
  const colors = ["bg-ember", "bg-ans-b", "bg-lagoon"];
  return (
    <div className="flex items-end justify-center gap-4" aria-label="Podium">
      {order.map((i) => {
        const group = byRank[i] ?? [];
        if (!group.length) return <div key={i} className="w-44" />;
        return (
          <div key={i} className="flex w-44 animate-rise flex-col items-center gap-2" style={{ animationDelay: `${(2 - i) * 0.4}s` }}>
            {group.map((e) => (
              <div key={e.playerId} className="text-center">
                {avatarEmoji(e.avatar) && (
                  <p className="text-5xl" aria-hidden>
                    {avatarEmoji(e.avatar)}
                  </p>
                )}
                <p className="max-w-44 truncate text-2xl font-black">{e.nickname}</p>
                <p className="tabular text-lg text-muted">{e.score.toLocaleString("fr-FR")} pts</p>
              </div>
            ))}
            <div className={cx("grid w-full place-items-center rounded-t-2xl text-white", heights[i], colors[i])}>
              <span className="text-5xl font-black">{i + 1}</span>
              <span className="text-sm font-semibold uppercase tracking-wide">{medals[i]}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export const PHASE_LABEL: Record<string, string> = {
  LOBBY: "Salle d'attente",
  QUESTION_OPEN: "Question en cours",
  QUESTION_CLOSED: "Réponses closes",
  REVEAL: "Résultats de la manche",
  LEADERBOARD: "Classement",
  ENDED: "Session terminée",
};
