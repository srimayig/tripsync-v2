import { FinalCta } from "@/components/landing/final-cta";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Problem } from "@/components/landing/problem";
import { Roadmap } from "@/components/landing/roadmap";
import { Trust } from "@/components/landing/trust";
import { TripHqPreview } from "@/components/landing/trip-hq-preview";

export default function HomePage() {
  return (
    <>
      <Hero />
      <Problem />
      <HowItWorks />
      <TripHqPreview />
      <Trust />
      <Roadmap />
      <FinalCta />
    </>
  );
}
