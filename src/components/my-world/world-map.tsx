"use client";

import { geoGraticule10, geoNaturalEarth1, geoPath } from "d3-geo";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { Minus, Plus, RotateCcw, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import atlas from "world-atlas/countries-110m.json";
import type { CountryId, Place, Selection } from "@/content/samples/passport";
import { cn } from "@/lib/cn";

/*
 * Country shapes: Natural Earth 1:110m (public domain) via the world-atlas
 * package (ISC). Bundled locally; no map service, API key or network call.
 */
const W = 960;
const H = 500;
const MIN_K = 1;
const MAX_K = 8;

type Country = Feature<Geometry, { name: string }> & { id?: string };

const topology = atlas as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
const ALL = feature(topology, topology.objects.countries) as unknown as FeatureCollection<Geometry, { name: string }>;
// Antarctica only takes up space here.
const COUNTRIES = (ALL.features as Country[]).filter((f) => f.id !== "010");
const projection = geoNaturalEarth1().fitExtent(
  [
    [6, 6],
    [W - 6, H - 6],
  ],
  { type: "FeatureCollection", features: COUNTRIES },
);
const pathOf = geoPath(projection);
// A chart-like frame: the globe's outline and a faint 10° grid.
const SPHERE = pathOf({ type: "Sphere" }) ?? "";
const GRATICULE = pathOf(geoGraticule10()) ?? "";
const SHAPES = COUNTRIES.map((f) => ({ id: f.id ?? "", name: f.properties?.name ?? "", d: pathOf(f) ?? "", feature: f }));

type View = { k: number; x: number; y: number };
const HOME: View = { k: 1, x: 0, y: 0 };

function clamp(v: View): View {
  const k = Math.min(MAX_K, Math.max(MIN_K, v.k));
  return { k, x: Math.min(0, Math.max(W - W * k, v.x)), y: Math.min(0, Math.max(H - H * k, v.y)) };
}

function zoomAround(v: View, factor: number, cx: number, cy: number): View {
  const k = Math.min(MAX_K, Math.max(MIN_K, v.k * factor));
  const r = k / v.k;
  return clamp({ k, x: cx - (cx - v.x) * r, y: cy - (cy - v.y) * r });
}

function viewFor(selection: Selection, places: Place[]): View {
  if (!selection) return HOME;
  if (selection.kind === "place") {
    const place = places.find((p) => p.id === selection.id);
    const pt = place ? projection(place.coords) : null;
    if (!pt) return HOME;
    const k = 4;
    return clamp({ k, x: W / 2 - pt[0] * k, y: H / 2 - pt[1] * k });
  }
  const shape = SHAPES.find((s) => s.id === selection.id);
  if (!shape) return HOME;
  // Fit the country's mainland-ish bounds, capped so big countries still show context.
  const [[x0, y0], [x1, y1]] = pathOf.bounds(shape.feature);
  const k = Math.min(5, 0.8 / Math.max((x1 - x0) / W, (y1 - y0) / H));
  return clamp({ k, x: W / 2 - ((x0 + x1) / 2) * k, y: H / 2 - ((y0 + y1) / 2) * k });
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function WorldMap({
  visited,
  wishlist,
  places,
  selection,
  onSelect,
}: {
  visited: Set<CountryId>;
  wishlist: Set<CountryId>;
  /** Markers: visited places and saved wishlist places. */
  places: { place: Place; status: "visited" | "wishlist" }[];
  selection: Selection;
  onSelect: (s: Selection) => void;
}) {
  const [view, setView] = useState<View>(HOME);
  const [hint, setHint] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  // Latest view for animations that start from wherever the map is now.
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const anim = useRef<number | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: number; pinch: number | null }>({ moved: 0, pinch: null });

  const animateTo = useCallback((target: View) => {
    if (anim.current) cancelAnimationFrame(anim.current);
    const from = viewRef.current;
    if (reducedMotion()) {
      anim.current = requestAnimationFrame(() => setView(target));
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 450);
      const e = 1 - Math.pow(1 - t, 3);
      setView({ k: from.k + (target.k - from.k) * e, x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e });
      anim.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    anim.current = requestAnimationFrame(step);
  }, []);

  // Fly to whatever is selected, from the map, the list, a stamp or an album.
  const placeList = useMemo(() => places.map((p) => p.place), [places]);
  const selectionKey = selection ? `${selection.kind}:${selection.id}` : "none";
  useEffect(() => {
    animateTo(viewFor(selection, placeList));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fly only when the selection itself changes
  }, [selectionKey]);

  useEffect(() => () => void (anim.current && cancelAnimationFrame(anim.current)), []);

  /** Client pixels → viewBox units. */
  const toSvg = (clientX: number, clientY: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * W, y: ((clientY - r.top) / r.height) * H };
  };

  // Ctrl/⌘ + wheel zooms; a plain wheel keeps scrolling the page (with a hint).
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) {
        setHint(true);
        clearTimeout(timer);
        timer = setTimeout(() => setHint(false), 1400);
        return;
      }
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      const p = { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
      setView((v) => zoomAround(v, Math.exp(-e.deltaY * 0.0025), p.x, p.y));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      svg.removeEventListener("wheel", onWheel);
      clearTimeout(timer);
    };
  }, []);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (anim.current) cancelAnimationFrame(anim.current);
    pointers.current.set(e.pointerId, toSvg(e.clientX, e.clientY));
    if (pointers.current.size === 1) gesture.current = { moved: 0, pinch: null };
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const next = toSvg(e.clientX, e.clientY);
    pointers.current.set(e.pointerId, next);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (gesture.current.pinch) setView((v) => zoomAround(v, dist / gesture.current.pinch!, (a.x + b.x) / 2, (a.y + b.y) / 2));
      gesture.current.pinch = dist;
      gesture.current.moved += 10;
      return;
    }
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    gesture.current.moved += Math.abs(dx) + Math.abs(dy);
    if (gesture.current.moved > 4) {
      if (!svgRef.current!.hasPointerCapture(e.pointerId)) svgRef.current!.setPointerCapture(e.pointerId);
      setView((v) => clamp({ ...v, x: v.x + dx, y: v.y + dy }));
    }
  };

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) gesture.current.pinch = null;
  };

  /** A click that ended a drag isn't a selection. */
  const select = (s: Selection) => {
    if (gesture.current.moved > 4) return;
    onSelect(s);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = 60;
    const moves: Record<string, () => View> = {
      ArrowLeft: () => clamp({ ...view, x: view.x + step }),
      ArrowRight: () => clamp({ ...view, x: view.x - step }),
      ArrowUp: () => clamp({ ...view, y: view.y + step }),
      ArrowDown: () => clamp({ ...view, y: view.y - step }),
      "+": () => zoomAround(view, 1.5, W / 2, H / 2),
      "=": () => zoomAround(view, 1.5, W / 2, H / 2),
      "-": () => zoomAround(view, 1 / 1.5, W / 2, H / 2),
      "0": () => HOME,
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    setView(move());
  };

  const selectedCountry = selection?.kind === "country" ? selection.id : null;
  const selectedPlace = selection?.kind === "place" ? selection.id : null;
  const labelAll = view.k >= 2.6;

  return (
    <div className="relative overflow-hidden rounded-md bg-midnight">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        role="application"
        aria-roledescription="interactive map"
        aria-label="World map of the sample passport. Drag to pan, use the zoom buttons or Ctrl and scroll to zoom. With the map focused, arrow keys pan, plus and minus zoom, zero resets."
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={(e) => {
          const p = toSvg(e.clientX, e.clientY);
          animateTo(zoomAround(view, 2, p.x, p.y));
        }}
        className="block h-auto w-full cursor-grab touch-none select-none focus-visible:outline-offset-[-4px] active:cursor-grabbing"
      >
        <rect width={W} height={H} className="fill-midnight" onClick={() => select(null)} />
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          <path d={SPHERE} className="pointer-events-none fill-ocean" />
          <path d={GRATICULE} vectorEffect="non-scaling-stroke" className="pointer-events-none fill-none stroke-sky/15" strokeWidth={0.5} />
          {SHAPES.map((s) => {
            const status = visited.has(s.id as CountryId) ? "visited" : wishlist.has(s.id as CountryId) ? "wishlist" : null;
            return (
              <path
                key={s.id || s.name}
                d={s.d}
                vectorEffect="non-scaling-stroke"
                onClick={() => (status ? select({ kind: "country", id: s.id as CountryId }) : select(null))}
                className={cn(
                  "stroke-ocean transition-colors duration-300",
                  status === "visited" && "cursor-pointer fill-brand hover:fill-lilac",
                  status === "wishlist" && "cursor-pointer fill-peach-deep/80 hover:fill-peach",
                  !status && "fill-land",
                  selectedCountry === s.id && "stroke-white",
                )}
                strokeWidth={selectedCountry === s.id ? 1.5 : 0.5}
              >
                <title>{status ? `${s.name} (${status === "visited" ? "visited" : "wishlist"})` : s.name}</title>
              </path>
            );
          })}
        </g>
        {places.map(({ place, status }) => {
          const pt = projection(place.coords);
          if (!pt) return null;
          const x = view.x + pt[0] * view.k;
          const y = view.y + pt[1] * view.k;
          const selected = selectedPlace === place.id;
          return (
            <g
              key={place.id}
              transform={`translate(${x} ${y})`}
              role="button"
              tabIndex={0}
              aria-pressed={selected}
              aria-label={`${place.name}, ${status === "visited" ? "visited" : "on the wishlist"}`}
              onClick={() => select({ kind: "place", id: place.id })}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  onSelect({ kind: "place", id: place.id });
                }
              }}
              className="group cursor-pointer focus:outline-none"
            >
              <circle r={9} className="fill-transparent" />
              {selected ? <circle r={11} className="fill-none stroke-white" strokeWidth={1.5} /> : null}
              {status === "visited" ? (
                <circle r={5.5} className="fill-white stroke-brand group-hover:fill-peach group-focus-visible:fill-peach" strokeWidth={2.5} />
              ) : (
                <path d="M0 -7 L6 0 L0 7 L-6 0 Z" className="fill-midnight stroke-peach group-hover:fill-peach group-focus-visible:fill-peach" strokeWidth={2} />
              )}
              {labelAll || selected ? (
                <text y={-13} textAnchor="middle" className="pointer-events-none fill-white font-sans text-[11px] font-medium [paint-order:stroke] [stroke:var(--color-midnight)] [stroke-width:3px]">
                  {place.name}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>

      {/* Controls */}
      <div className="absolute top-3 right-3 flex flex-col overflow-hidden rounded-md bg-paper shadow-soft">
        <MapButton label="Zoom in" icon={Plus} onClick={() => animateTo(zoomAround(view, 1.8, W / 2, H / 2))} />
        <MapButton label="Zoom out" icon={Minus} onClick={() => animateTo(zoomAround(view, 1 / 1.8, W / 2, H / 2))} />
        <MapButton
          label="Reset map view"
          icon={RotateCcw}
          onClick={() => {
            onSelect(null);
            animateTo(HOME);
          }}
        />
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap gap-3 rounded-md bg-midnight/80 px-3 py-2 text-xs text-white/85">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3 rounded-sm bg-brand" /> Visited
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3 rounded-sm bg-peach-deep" /> Wishlist
        </span>
      </div>

      <p
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 top-1/2 mx-auto w-fit -translate-y-1/2 rounded-md bg-midnight/85 px-4 py-2 text-sm text-white transition-opacity duration-300",
          hint ? "opacity-100" : "opacity-0",
        )}
      >
        Hold Ctrl (⌘ on Mac) and scroll to zoom
      </p>
    </div>
  );
}

function MapButton({ label, icon: Icon, onClick }: { label: string; icon: LucideIcon; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="grid size-10 place-items-center border-b border-line text-ink last:border-0 hover:bg-mist">
      <Icon aria-hidden="true" className="size-4" />
      <span className="sr-only">{label}</span>
    </button>
  );
}
