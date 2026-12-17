"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import HuntWizard from "@/components/HuntWizard";
import { useProperty } from "@/components/PropertyProvider";
import { useHunts } from "@/components/useHunts";
import { Loading, PageHeader } from "@/components/ui";
import { ALL } from "@/lib/data";
import { loadSession, type FieldSession } from "@/lib/fieldSession";

export default function LogPage() {
  const { property } = useProperty();
  const [session, setSession] = useState<FieldSession | null | undefined>(undefined);
  const [editId, setEditId] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setEditId(q.get("edit"));
    setSession(q.get("from") === "field" ? loadSession(property.id) : null);
  }, [property.id]);

  if (session === undefined || editId === undefined) return null;
  if (editId) return <EditHunt id={editId} />;
  return (
    <>
      <PageHeader title="Log Hunt" icon="edit_note" />
      <HuntWizard key={session?.startedAt ?? "new"} session={session} />
    </>
  );
}

/** /log?edit=<hunt id>: the same steps, filled in from the saved hunt. */
function EditHunt({ id }: { id: string }) {
  const { canManage, user } = useProperty();
  const { hunts } = useHunts(ALL);
  if (!hunts) return <Loading />;
  const hunt = hunts.find((h) => h.id === id);
  const back = (
    <Link href={hunt ? `/hunt?id=${id}` : "/hunts"} className="font-semibold text-forest underline">
      Back
    </Link>
  );
  return (
    <>
      <PageHeader title="Edit Hunt" icon="edit_note" />
      {!hunt ? (
        <div className="card text-sm text-bark">This hunt wasn&apos;t found. {back}</div>
      ) : hunt._pending ? (
        <div className="card text-sm text-bark">This hunt is still waiting to upload. Once it has, you can edit it. {back}</div>
      ) : !(canManage || hunt.created_by === user.id) ? (
        <div className="card text-sm text-bark">Only a manager or the person who logged this hunt can change it. {back}</div>
      ) : (
        <HuntWizard key={hunt.id} editing={hunt} />
      )}
    </>
  );
}
