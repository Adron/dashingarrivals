"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { formatBoardParam, parseBoardParam } from "@/lib/board";
import { useBoard } from "@/lib/store";

export function useBoardUrl() {
  const boardParam = useSearchParams().get("board");

  useEffect(() => {
    // A newer edit may have replaced the URL before this render's effect runs.
    if (boardParam !== new URL(window.location.href).searchParams.get("board")) return;
    const ids = parseBoardParam(boardParam);
    const changed = formatBoardParam(useBoard.getState().ids) !== ids.join(",");
    useBoard.getState().setIds(ids);
    if (changed && ids.length) useBoard.getState().setTab("board");

    const replace = () => {
      const url = new URL(window.location.href);
      const board = formatBoardParam(useBoard.getState().ids);
      if (board) url.searchParams.set("board", board);
      else url.searchParams.delete("board");
      if (url.href !== window.location.href) {
        // Next skips its search-param update for states marked as internal.
        const state = { ...window.history.state };
        delete state.__NA;
        delete state._N;
        window.history.replaceState(state, "", url);
      }
    };
    replace();
    return useBoard.subscribe((state, previous) => {
      if (state.ids !== previous.ids) replace();
    });
  }, [boardParam]);
}

export default function BoardUrlSync() {
  useBoardUrl();
  return null;
}
