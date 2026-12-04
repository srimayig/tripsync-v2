"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { HERO_VIDEO } from "@/content/credits";

/**
 * Silent travel montage behind the hero. The poster is the static fallback:
 * it shows first, stays if the video can't load, and is all a visitor sees
 * when they prefer reduced motion. A visible control pauses the loop.
 */
export function HeroVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const video = ref.current;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      setReduced(mq.matches);
      if (!video) return;
      if (mq.matches) video.pause();
      else void video.play().catch(() => setPlaying(false));
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  const toggle = () => {
    const video = ref.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => setPlaying(false));
    else video.pause();
  };

  return (
    <>
      <video
        ref={ref}
        aria-hidden="true"
        className="absolute inset-0 -z-20 h-full w-full object-cover"
        poster={HERO_VIDEO.poster.webp}
        muted
        loop
        playsInline
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      >
        <source src={HERO_VIDEO.mp4.small} type="video/mp4" media="(max-width: 767px)" />
        <source src={HERO_VIDEO.mp4.large} type="video/mp4" />
      </video>
      {reduced ? null : (
        <button
          type="button"
          onClick={toggle}
          className="absolute bottom-5 left-5 z-10 inline-flex size-10 items-center justify-center rounded-full border border-white/35 text-white/90 transition-colors hover:bg-white/15 sm:bottom-8 sm:left-8"
        >
          {playing ? <Pause aria-hidden="true" className="size-4" /> : <Play aria-hidden="true" className="size-4" />}
          <span className="sr-only">{playing ? "Pause background video" : "Play background video"}</span>
        </button>
      )}
    </>
  );
}
