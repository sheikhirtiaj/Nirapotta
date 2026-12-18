"use client";

/* eslint-disable @next/next/no-img-element -- OpenStreetMap tile layers are direct, runtime-generated map tiles. */

import { useMemo } from "react";

export interface SafetyMapPoint {
  msisdn: string;
  name: string;
  unit: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  updatedAt: number;
}

const TILE_SIZE = 256;
const MAP_WIDTH = 720;
const MAP_HEIGHT = 360;

function project(latitude: number, longitude: number, zoom: number) {
  const latitudeClamped = Math.max(-85.05112878, Math.min(85.05112878, latitude));
  const scale = TILE_SIZE * 2 ** zoom;
  const sin = Math.sin((latitudeClamped * Math.PI) / 180);
  return {
    x: ((longitude + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

function chooseZoom(points: SafetyMapPoint[]) {
  if (points.length <= 1) return 14;
  for (let zoom = 15; zoom >= 8; zoom -= 1) {
    const projected = points.map((point) => project(point.latitude, point.longitude, zoom));
    const width = Math.max(...projected.map((point) => point.x)) - Math.min(...projected.map((point) => point.x));
    const height = Math.max(...projected.map((point) => point.y)) - Math.min(...projected.map((point) => point.y));
    if (width <= MAP_WIDTH * 0.62 && height <= MAP_HEIGHT * 0.62) return zoom;
  }
  return 8;
}

export default function LiveSafetyMap({ points }: { points: SafetyMapPoint[] }) {
  const map = useMemo(() => {
    if (!points.length) return null;
    const zoom = chooseZoom(points);
    const projected = points.map((point) => ({ ...point, ...project(point.latitude, point.longitude, zoom) }));
    const centerX = (Math.min(...projected.map((point) => point.x)) + Math.max(...projected.map((point) => point.x))) / 2;
    const centerY = (Math.min(...projected.map((point) => point.y)) + Math.max(...projected.map((point) => point.y))) / 2;
    const left = centerX - MAP_WIDTH / 2;
    const top = centerY - MAP_HEIGHT / 2;
    const minTileX = Math.floor(left / TILE_SIZE);
    const maxTileX = Math.floor((left + MAP_WIDTH) / TILE_SIZE);
    const minTileY = Math.floor(top / TILE_SIZE);
    const maxTileY = Math.floor((top + MAP_HEIGHT) / TILE_SIZE);
    const tileCount = 2 ** zoom;
    const tiles: { key: string; src: string; left: number; top: number }[] = [];
    for (let tileY = minTileY; tileY <= maxTileY; tileY += 1) {
      if (tileY < 0 || tileY >= tileCount) continue;
      for (let tileX = minTileX; tileX <= maxTileX; tileX += 1) {
        const wrappedX = ((tileX % tileCount) + tileCount) % tileCount;
        tiles.push({
          key: `${zoom}-${wrappedX}-${tileY}`,
          src: `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${tileY}.png`,
          left: tileX * TILE_SIZE - left,
          top: tileY * TILE_SIZE - top,
        });
      }
    }
    return {
      zoom,
      tiles,
      points: projected.map((point) => ({
        ...point,
        left: point.x - left,
        top: point.y - top,
      })),
    };
  }, [points]);

  if (!map) {
    return (
      <div className="flex h-[300px] items-center justify-center rounded-2xl border border-dashed border-[#e4d4cc] bg-[#fff3ec] p-6 text-center">
        <div>
          <div className="text-sm font-semibold text-[#44393c]">No shared locations yet</div>
          <p className="mt-2 max-w-sm text-xs leading-5 text-[#766a6c]">
            A worker must explicitly enable GPS sharing from a smartphone. Feature-phone users remain fully supported through USSD and SMS without GPS.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#eadbd4] bg-[#fff3ec]">
      <div className="overflow-x-auto">
      <div className="relative h-[300px] w-[720px] overflow-hidden bg-[#dce7df] sm:h-[360px]">
        {map.tiles.map((tile) => (
          // OpenStreetMap standard tile service; attribution is shown below.
          <img
            key={tile.key}
            src={tile.src}
            alt=""
            draggable={false}
            loading="lazy"
            className="pointer-events-none absolute h-64 w-64 max-w-none select-none"
            style={{ left: tile.left, top: tile.top }}
          />
        ))}
        {map.points.map((point, index) => {
          const stale = Date.now() - point.updatedAt > 90_000;
          const ageMs = Math.max(0, Date.now() - point.updatedAt);
          const ageLabel = ageMs < 60_000 ? `${Math.max(1, Math.round(ageMs / 1000))} sec ago` : `${Math.round(ageMs / 60_000)} min ago`;
          return (
            <div
              key={point.msisdn}
              className="absolute z-10 -translate-x-1/2 -translate-y-full"
              style={{ left: point.left, top: point.top }}
              title={`${point.name} · ${point.unit} · ${stale ? "Last known location" : "Recent location"}`}
            >
              <div className="mb-1 whitespace-nowrap rounded-lg border border-white/70 bg-white/95 px-2 py-1 text-[10px] font-bold text-[#302327] shadow-lg">
                {point.name}
                <span className={`ml-1 font-semibold ${stale ? "text-amber-700" : "text-emerald-700"}`}>{stale ? "STALE" : "LIVE"}</span>
              </div>
              <div className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[10px] font-black text-white shadow-xl ${stale ? "bg-slate-500" : "bg-[#c52b80]"}`}>
                {index + 1}
              </div>
              <div className="mt-1 whitespace-nowrap rounded bg-white/90 px-1.5 py-0.5 text-center text-[9px] text-[#5e5255] shadow">{ageLabel}</div>
            </div>
          );
        })}
      </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#eadbd4] px-3 py-2 text-[10px] text-[#766a6c]">
        <span>OpenStreetMap · {map.points.length} consenting location{map.points.length === 1 ? "" : "s"} · LIVE under 90 sec; older points marked STALE · Zoom {map.zoom}</span>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline underline-offset-2">© OpenStreetMap contributors</a>
      </div>
      <div className="space-y-2 p-3">
        {map.points.map((point) => (
          <div key={point.msisdn} className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="font-semibold text-[#251b1e]">{point.name}</span>
              <span className="ml-2 text-[#766a6c]">{point.unit}</span>
              <span className={`ml-2 text-[10px] font-semibold ${Date.now() - point.updatedAt > 90_000 ? "text-amber-700" : "text-emerald-700"}`}>{Date.now() - point.updatedAt > 90_000 ? "Last known / stale" : "Recent"} · ±{Math.round(point.accuracy)}m</span>
            </div>
            <a className="text-[#16754a] underline underline-offset-2" href={`https://www.openstreetmap.org/?mlat=${point.latitude}&mlon=${point.longitude}#map=16/${point.latitude}/${point.longitude}`} target="_blank" rel="noreferrer">Open location</a>
          </div>
        ))}
      </div>
    </div>
  );
}
