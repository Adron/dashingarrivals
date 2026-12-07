"use client";

import { useState, type FormEvent } from "react";
import SignInDialog from "@/components/SignInDialog";
import { useAccount } from "@/lib/account";
import { clientConfig } from "@/lib/clientConfig";
import type { Stop } from "@/lib/types";

export default function SaveBoardGroup({ stops }: { stops: Stop[] }) {
  const status = useAccount((s) => s.status);
  const synced = useAccount((s) => s.synced);
  const settingsError = useAccount((s) => s.settingsError);
  const saveError = useAccount((s) => s.saveError);
  const [pending, setPending] = useState<Stop[] | null>(null);
  const [signIn, setSignIn] = useState(false);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  if (!clientConfig.accountsEnabled) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!pending || !synced) return;
    setBusy(true);
    try {
      const ok = await useAccount.getState().saveGroup({
        id: crypto.randomUUID(),
        name: name.trim(),
        stops: pending,
      });
      if (ok) {
        setNaming(false);
        setPending(null);
        setName("");
        setSaved(true);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        disabled={!stops.length || busy}
        className="hover:underline disabled:opacity-50"
        onClick={() => {
          setPending([...stops]);
          setSaved(false);
          if (status === "signedIn") setNaming(true);
          else setSignIn(true);
        }}
      >
        Save as group
      </button>
      {signIn && (
        <SignInDialog onClose={() => setSignIn(false)} onSignedIn={() => setNaming(true)} />
      )}
      {naming && (
        <form onSubmit={submit} className="w-full space-y-2">
          <label className="block">
            Group name
            <input
              required
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 block w-full rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
            />
          </label>
          <button disabled={busy || !synced || !name.trim()} className="mr-3 disabled:opacity-50">
            {busy ? "Saving…" : "Save group"}
          </button>
          <button type="button" disabled={busy} onClick={() => { setNaming(false); setPending(null); }}>
            Cancel
          </button>
          {!synced && <p role="alert">{settingsError ?? "Sign in to save this group."}</p>}
          {saveError && <p role="alert">{saveError}</p>}
        </form>
      )}
      {saved && <p role="status" className="w-full">Group saved to your account.</p>}
    </>
  );
}
