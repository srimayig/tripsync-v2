import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CheckInWizard } from "@/components/check-in/wizard";
import { EMPTY_FORM, createSubmissionSchema } from "@/domain/checkin/schema";

/**
 * Development-only harness for the check-in UI. Renders the real wizard with
 * in-memory actions (nothing is persisted) so the flow can be exercised in a
 * browser without a database. Returns 404 in production builds.
 */
export default function CheckInPreviewPage({ searchParams }: PageProps<"/dev/check-in-preview">) {
  return (
    <Suspense>
      <Preview searchParams={searchParams} />
    </Suspense>
  );
}

async function Preview({ searchParams }: { searchParams: PageProps<"/dev/check-in-preview">["searchParams"] }) {
  await connection();
  if (process.env.NODE_ENV === "production") notFound();
  const { mode } = await searchParams;
  const destinationMode = mode === "known" ? "known" : "open";

  async function saveDraft() {
    "use server";
    return { saved: true };
  }

  async function submit(form: unknown) {
    "use server";
    const parsed = createSubmissionSchema({ destinationMode }).safeParse(form);
    if (!parsed.success) return { ok: false as const, error: "Invalid (preview)" };
    return { ok: false as const, error: "PREVIEW_SUBMITTED_OK" };
  }

  return (
    <CheckInWizard
      trip={{
        id: "00000000-0000-4000-8000-000000000000",
        name: "Preview trip",
        destinationMode,
        destination: destinationMode === "known" ? "Lake Tahoe" : null,
      }}
      initialForm={EMPTY_FORM}
      initialStep={null}
      status="not_started"
      fromPreferences={false}
      saveDraft={saveDraft}
      submit={submit}
    />
  );
}
