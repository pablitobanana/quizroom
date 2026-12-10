"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function HomeJoin() {
  const router = useRouter();
  const [code, setCode] = useState("");
  return (
    <form
      className="mt-4 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        router.push(`/rejoindre${code ? `?code=${encodeURIComponent(code)}` : ""}`);
      }}
    >
      <label htmlFor="home-code" className="sr-only">
        Code de la salle
      </label>
      <input
        id="home-code"
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))}
        placeholder="CODE"
        autoComplete="off"
        autoCapitalize="characters"
        className="h-14 min-w-0 flex-1 rounded-xl border-0 bg-white px-4 text-center text-2xl font-black tracking-[0.25em] text-ink placeholder:text-ink/30"
      />
      <button type="submit" className="h-14 shrink-0 rounded-xl bg-ember px-5 text-lg font-bold text-white hover:bg-ember-dark">
        Rejoindre
      </button>
    </form>
  );
}
