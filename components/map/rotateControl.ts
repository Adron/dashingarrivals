// Map rotation control for the top-right stack: ↺ / ↻ buttons that turn the map
// a quarter at a time, and a compass dial between them. Drag the dial to rotate
// to any angle; click it to reset north. It stands in for NavigationControl's
// compass, so MapView adds that control with `showCompass: false`.

import type maplibregl from "maplibre-gl";
import { describeBearing, quarterTurn, screenAngle, type TurnDirection } from "@/lib/mapRotation";

const TURN_MS = 300;
const KEY_STEP = 15; // degrees per arrow key on the dial
const DRAG_THRESHOLD_PX = 3; // below this a press on the dial is a click

const ICON_CCW =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 4v6h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.5 15a7 7 0 1 0 1.6-7.3L4 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_CW =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20 4v6h-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M18.5 15a7 7 0 1 1-1.6-7.3L20 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_DIAL =
  '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.5" opacity=".45"/><g class="va-rotate-needle"><path d="M12 3.5 15 12H9z" fill="#e5484d"/><path d="M12 20.5 9 12h6z" fill="currentColor" opacity=".6"/></g></svg>';

function button(className: string, label: string, html: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = className;
  b.title = label;
  b.setAttribute("aria-label", label);
  b.innerHTML = html;
  return b;
}

export class RotateControl implements maplibregl.IControl {
  private map?: maplibregl.Map;
  private container?: HTMLElement;
  private dial?: HTMLButtonElement;
  private needle?: SVGGElement;
  private drag: { x: number; y: number; angle: number; bearing: number; moved: boolean } | null =
    null;
  private suppressClick = false;

  onAdd(map: maplibregl.Map): HTMLElement {
    this.map = map;
    const container = document.createElement("div");
    container.className = "maplibregl-ctrl maplibregl-ctrl-group va-rotate-ctrl";

    const ccw = button("va-rotate-ccw", "Rotate map 90° counter-clockwise", ICON_CCW);
    const cw = button("va-rotate-cw", "Rotate map 90° clockwise", ICON_CW);
    const dial = button("va-rotate-dial", "Drag to rotate the map; click to reset north", ICON_DIAL);
    dial.setAttribute("role", "slider");
    dial.setAttribute("aria-valuemin", "0");
    dial.setAttribute("aria-valuemax", "359");

    ccw.addEventListener("click", () => this.turn("ccw"));
    cw.addEventListener("click", () => this.turn("cw"));
    dial.addEventListener("pointerdown", this.onPointerDown);
    dial.addEventListener("pointermove", this.onPointerMove);
    dial.addEventListener("pointerup", this.onPointerUp);
    dial.addEventListener("pointercancel", this.onPointerUp);
    dial.addEventListener("click", this.onDialClick);
    dial.addEventListener("keydown", this.onKeyDown);

    container.append(ccw, dial, cw);
    this.container = container;
    this.dial = dial;
    this.needle = dial.querySelector<SVGGElement>(".va-rotate-needle") ?? undefined;

    map.on("rotate", this.sync);
    this.sync();
    return container;
  }

  onRemove(): void {
    this.map?.off("rotate", this.sync);
    this.container?.remove();
    this.map = undefined;
  }

  private turn(dir: TurnDirection) {
    const map = this.map;
    if (!map) return;
    map.rotateTo(quarterTurn(map.getBearing(), dir), { duration: TURN_MS });
  }

  // Keep the needle pointing at map-north whatever rotated the map (dial,
  // arrows, right-drag, a two-finger twist).
  private sync = () => {
    const bearing = this.map?.getBearing() ?? 0;
    this.needle?.setAttribute("transform", `rotate(${-bearing} 12 12)`);
    this.dial?.setAttribute("aria-valuenow", String(Math.round((bearing + 360) % 360) % 360));
    this.dial?.setAttribute("aria-valuetext", describeBearing(bearing));
  };

  private dialCenter() {
    const r = this.dial!.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  // Dragging is relative to where the press started, so grabbing the dial
  // doesn't jump the map; dragging clockwise turns the map clockwise.
  private onPointerDown = (e: PointerEvent) => {
    if (!this.map || e.button !== 0) return;
    this.dial!.setPointerCapture(e.pointerId);
    this.map.stop();
    this.drag = {
      x: e.clientX,
      y: e.clientY,
      angle: screenAngle(this.dialCenter(), { x: e.clientX, y: e.clientY }),
      bearing: this.map.getBearing(),
      moved: false,
    };
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.map || !this.drag) return;
    if (!this.drag.moved) {
      if (Math.hypot(e.clientX - this.drag.x, e.clientY - this.drag.y) < DRAG_THRESHOLD_PX) return;
      this.drag.moved = true;
    }
    const angle = screenAngle(this.dialCenter(), { x: e.clientX, y: e.clientY });
    this.map.setBearing(this.drag.bearing - (angle - this.drag.angle));
  };

  private onPointerUp = (e: PointerEvent) => {
    if (!this.drag) return;
    this.suppressClick = this.drag.moved;
    this.drag = null;
    if (this.dial!.hasPointerCapture(e.pointerId)) this.dial!.releasePointerCapture(e.pointerId);
  };

  private onDialClick = () => {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    this.map?.resetNorthPitch({ duration: TURN_MS });
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const map = this.map;
    if (!map) return;
    const cw = e.key === "ArrowRight" || e.key === "ArrowUp";
    const ccw = e.key === "ArrowLeft" || e.key === "ArrowDown";
    if (e.key === "Home") {
      map.resetNorth({ duration: TURN_MS });
    } else if (cw || ccw) {
      if (e.shiftKey) this.turn(cw ? "cw" : "ccw");
      else map.rotateTo(map.getBearing() + (cw ? -KEY_STEP : KEY_STEP), { duration: 150 });
    } else {
      return;
    }
    e.preventDefault();
  };
}
