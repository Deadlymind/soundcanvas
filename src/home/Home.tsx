"use client";
import { useEffect } from "react";
import { player } from "@/sound/player";
import { Anatomy } from "./Anatomy";
import { prepare } from "./room";
import { SingAlong } from "./SingAlong";
import { Stage } from "./Stage";
import { Windows } from "./Windows";
import "./home.css";

export function Home() {
  useEffect(() => {
    prepare();
    return () => {
      // Whoever goes to the editor takes the song along, everybody else leaves in silence.
      if (!location.pathname.startsWith("/editor")) player.pause();
    };
  }, []);
  return (
    <>
      <Stage />
      <Anatomy />
      <SingAlong />
      <Windows />
    </>
  );
}
