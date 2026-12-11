"use client";

// Reopens the board when the side panel is closed and the board has stops.

import { useBoard, usePanel } from "@/lib/store";

export default function BoardButton() {
  const count = useBoard((s) => s.stops.length);
  const open = usePanel((s) => s.open);
  if (count === 0 || open) return null;

  return (
    <button
      onClick={() => usePanel.getState().show("board")}
      className="absolute right-3 bottom-10 z-10 flex items-center gap-2 rounded-full bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white shadow-lg hover:bg-blue-500"
      data-analytics="board:open"
    >
      Board
      <span className="rounded-full bg-white/25 px-1.5 text-xs">{count}</span>
    </button>
  );
}
