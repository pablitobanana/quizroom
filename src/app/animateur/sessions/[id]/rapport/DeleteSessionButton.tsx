"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Button, ConfirmDialog } from "@/components/ui";
import { useToast } from "@/components/toast";

export function DeleteSessionButton({ sessionId, title }: { sessionId: string; title: string }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button variant="ghost" className="text-danger" onClick={() => setOpen(true)}>
        Supprimer la session
      </Button>
      <ConfirmDialog
        open={open}
        title="Supprimer cette session et ses résultats ?"
        confirmLabel="Supprimer définitivement"
        danger
        busy={busy}
        onCancel={() => setOpen(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await api(`/api/sessions/${sessionId}`, { method: "DELETE" });
            toast("Session supprimée", "ok");
            router.replace("/animateur");
            router.refresh();
          } catch (e) {
            toast((e as Error).message, "error");
            setBusy(false);
          }
        }}
      >
        Les participants, réponses et statistiques de « {title} » seront effacés. Cette action est irréversible.
      </ConfirmDialog>
    </>
  );
}
