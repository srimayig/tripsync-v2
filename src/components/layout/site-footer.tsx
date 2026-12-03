import { Container } from "@/components/ui/primitives";
import { Logo } from "./logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-sand/60">
      <Container className="flex flex-col gap-6 py-10 text-sm text-ink-muted sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-2">
          <Logo />
          <p>Affordable group escapes, intelligently planned together.</p>
        </div>
        <div className="flex flex-col gap-1 sm:items-end">
          <p>Built at UC Berkeley for the SCET Challenge Lab.</p>
          <p>
            Photography via{" "}
            <a
              href="https://unsplash.com"
              className="underline decoration-line underline-offset-4 hover:text-ink"
            >
              Unsplash
            </a>
            .
          </p>
        </div>
      </Container>
    </footer>
  );
}
