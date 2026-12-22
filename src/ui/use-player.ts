"use client";
import { useSyncExternalStore } from "react";
import { type Player, player } from "@/sound/player";

/** The player, and a new render whenever it starts, stops or jumps. The running time comes with the frames. */
export function usePlayer(): Player {
  useSyncExternalStore(player.subscribe, player.snapshot, () => 0);
  return player;
}
