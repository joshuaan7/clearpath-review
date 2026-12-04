import { redirect } from "next/navigation";
import { getPersonaId } from "@/lib/session";

export default async function Home() {
  redirect((await getPersonaId()) === "dana" ? "/queue" : "/submissions");
}
