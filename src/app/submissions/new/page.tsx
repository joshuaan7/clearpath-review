import { SubmitForm } from "@/components/MarketingForms";
import { PageTitle } from "@/components/ui";
import { getPersonaId } from "@/lib/session";

export const maxDuration = 60;

export default async function NewSubmissionPage() {
  const persona = await getPersonaId();
  return (
    <>
      <PageTitle title="New submission" subtitle="Send a piece to compliance. This replaces emailing the draft and logging it in the tracker." />
      {persona !== "sam" ? (
        <p className="text-sm text-zinc-600">Switch to Sam in the header to submit a piece.</p>
      ) : (
        <SubmitForm />
      )}
    </>
  );
}
