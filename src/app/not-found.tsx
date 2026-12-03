import { Compass } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/primitives";

export default function NotFound() {
  return (
    <Container className="flex flex-col items-center py-24 text-center">
      <Compass aria-hidden="true" className="size-10 text-forest" />
      <h1 className="mt-5 font-display text-4xl font-medium tracking-tight">We couldn’t find that</h1>
      <p className="mt-3 max-w-md text-ink-muted">
        The page doesn’t exist, or it belongs to a trip you’re not part of.
      </p>
      <div className="mt-8 flex gap-3">
        <ButtonLink href="/trips">My trips</ButtonLink>
        <ButtonLink href="/" variant="secondary">
          Home
        </ButtonLink>
      </div>
    </Container>
  );
}
