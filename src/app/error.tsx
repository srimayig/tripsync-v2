"use client";

import { TriangleAlert } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/ui/primitives";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Container className="flex flex-col items-center py-24 text-center">
      <TriangleAlert aria-hidden="true" className="size-10 text-terracotta" />
      <h1 className="mt-5 font-display text-4xl font-medium tracking-tight">Something went wrong</h1>
      <p className="mt-3 max-w-md text-ink-muted">
        We couldn’t load this page. Your trip data is safe. Try again in a moment.
      </p>
      <div className="mt-8 flex gap-3">
        <Button onClick={reset}>Try again</Button>
        <ButtonLink href="/trips" variant="secondary">
          My trips
        </ButtonLink>
      </div>
    </Container>
  );
}
