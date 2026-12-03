import { ArrowRight, ClipboardList } from "lucide-react";
import Link from "next/link";
import type { CheckinPrompt } from "@/domain/trip/stage";

/** Prominent Trip HQ prompt to start or resume the member's own check-in. */
export function CheckinBanner({ prompt }: { prompt: CheckinPrompt }) {
  return (
    <section
      aria-labelledby="checkin-banner-title"
      className="mb-12 flex flex-col gap-5 rounded-[1.5rem] bg-forest p-6 text-ivory shadow-soft sm:flex-row sm:items-center sm:justify-between sm:p-8"
    >
      <div className="flex items-start gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-ivory/10">
          <ClipboardList aria-hidden="true" className="size-5 text-sun" />
        </span>
        <div>
          <h2 id="checkin-banner-title" className="font-display text-2xl font-medium">
            {prompt.title}
          </h2>
          <p className="mt-1 text-ivory/75">{prompt.detail}</p>
        </div>
      </div>
      <Link
        href={prompt.href}
        className="group inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-ivory px-6 py-3 font-medium text-forest-deep transition-colors hover:bg-white"
      >
        {prompt.cta}
        <ArrowRight
          aria-hidden="true"
          className="size-4 transition-transform motion-safe:group-hover:translate-x-0.5"
        />
      </Link>
    </section>
  );
}
