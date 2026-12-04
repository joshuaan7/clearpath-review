import { cookies } from "next/headers";
import { PERSONAS, type PersonaId } from "@/lib/domain";

// Demo identity: a cookie picks the persona. Production would use SSO, and every
// action below would check a real session and role instead.
export async function getPersonaId(): Promise<PersonaId> {
  const store = await cookies();
  return store.get("persona")?.value === "sam" ? "sam" : "dana";
}

export async function getPersona() {
  const id = await getPersonaId();
  return { id, ...PERSONAS[id] };
}

// When this browser last closed the Activity menu as this persona. Per browser, so
// each visitor to the shared demo has their own unread count.
export async function activitySeenAt(persona: PersonaId): Promise<number> {
  const store = await cookies();
  return Number(store.get(`seen-${persona}`)?.value) || 0;
}

export async function introDismissed(): Promise<boolean> {
  const store = await cookies();
  return store.get("intro")?.value === "dismissed";
}
