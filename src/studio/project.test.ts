import { describe, expect, it } from "vitest";
import { clock, exactClock, fineClock, readClock } from "../ui/time";
import { clipAt, firstProject, fitClip, projectFrom, shortest, typedFrom } from "./project";

describe("the clip", () => {
  const clip = { start: 5, end: 20, fadeIn: 1, fadeOut: 1 };
  it("stays inside the song", () => {
    expect(fitClip({ ...clip, start: -3, end: 99 }, 30)).toEqual({ ...clip, start: 0, end: 30 });
    expect(fitClip(clip, 30)).toEqual(clip);
  });
  it("never gets shorter than it can be, and holds on to the end that moves", () => {
    expect(fitClip({ ...clip, start: 25 }, 30, "start")).toMatchObject({ start: 20 - shortest, end: 20 });
    expect(fitClip({ ...clip, end: 2 }, 30, "end")).toMatchObject({ start: 5, end: 5 + shortest });
    expect(fitClip({ ...clip, start: 40, end: 50 }, 30, "start")).toMatchObject({ start: 30 - shortest, end: 30 });
  });
  it("starts or ends where somebody listens, and comes along when that is somewhere else", () => {
    expect(clipAt(clip, "start", 8, 60)).toMatchObject({ start: 8, end: 20 });
    expect(clipAt(clip, "end", 12, 60)).toMatchObject({ start: 5, end: 12 });
    expect(clipAt(clip, "start", 40, 60)).toMatchObject({ start: 40, end: 55 });
    expect(clipAt(clip, "start", 50, 60)).toMatchObject({ start: 50, end: 60 });
    expect(clipAt({ ...clip, start: 30, end: 40 }, "end", 25, 60)).toMatchObject({ start: 15, end: 25 });
    expect(clipAt({ ...clip, start: 30, end: 40 }, "end", 4, 60)).toMatchObject({ start: 0, end: 4 });
  });
  it("leaves no room for fades that overlap", () => {
    const { start, end, fadeIn, fadeOut } = fitClip({ start: 0, end: 4, fadeIn: 3, fadeOut: 3 }, 30);
    expect(fadeIn + fadeOut).toBeLessThanOrEqual(end - start);
  });
  it("copes with a song that is shorter than the shortest clip", () => {
    // All of it, and not half a second with silence at its end.
    expect(fitClip(clip, 0.2)).toEqual({ start: 0, end: 0.2, fadeIn: 0.2, fadeOut: 0 });
    expect(clipAt({ ...clip, start: 0, end: 0.2 }, "start", 0.1, 0.2)).toMatchObject({ start: 0, end: 0.2 });
  });
});

describe("a stored project", () => {
  it("comes back the same", () => {
    const mine = {
      ...firstProject,
      song: { id: "song-1", name: "kettle.mp3" },
      picture: { id: "picture-1", name: "roof.jpg" },
      title: "",
      lines: [{ text: "One two", at: 1, end: 3, words: [1, 2] }, { text: "Later", at: null }],
      shape: "tall" as const,
      pace: 2 as const,
    };
    expect(projectFrom(JSON.parse(JSON.stringify(mine)))).toEqual(mine);
    expect(projectFrom(JSON.parse(JSON.stringify(firstProject)))).toEqual(firstProject);
  });
  it("is usable even when it is broken", () => {
    for (const odd of [null, 5, "x", [], { song: 4, lines: "no", clip: [], look: 1, shape: "round", pace: 3 }]) expect(projectFrom(odd)).toEqual(firstProject);
    expect(projectFrom({ lines: [{ text: 5 }, { text: "Good", at: -4, words: ["a"] }, null] }).lines).toEqual([{ text: "Good", at: null }]);
  });
});

describe("a draft whose song is gone", () => {
  const song = { id: "song-1", name: "kettle.mp3" };
  it("still knows how long the song was", () => {
    expect(projectFrom({ ...firstProject, song: { ...song, seconds: 215.25 } }).song).toEqual({ ...song, seconds: 215.25 });
    for (const odd of [0, -3, "215", Number.NaN, null]) expect(projectFrom({ ...firstProject, song: { ...song, seconds: odd } }).song).toEqual(song);
  });
});

describe("words that somebody is still writing", () => {
  it("are kept beside the project", () => {
    expect(typedFrom({ ...firstProject, typed: "One\ntwo" })).toBe("One\ntwo");
    expect(typedFrom({ ...firstProject, typed: "" })).toBe("");
  });
  it("are nothing when nobody is writing", () => {
    for (const odd of [null, "x", firstProject, { typed: 5 }, { typed: null }]) expect(typedFrom(odd)).toBeNull();
  });
  it("have an end", () => {
    expect(typedFrom({ typed: "a".repeat(300_000) })).toHaveLength(200_000);
  });
});

describe("times", () => {
  it("writes them", () => {
    expect([0, 59.99, 75.3, 3600].map(clock)).toEqual(["0:00", "0:59", "1:15", "60:00"]);
    expect([0, 0.3, 75.36, 59.999].map(fineClock)).toEqual(["0:00.0", "0:00.3", "1:15.3", "0:59.9"]);
    expect([0, 75.346, 59.999].map(exactClock)).toEqual(["0:00.00", "1:15.35", "1:00.00"]);
  });
  it("reads them the way people type them", () => {
    expect(["1:15.3", "75,3", " 8 ", "1:02:03", ".5", "0:7"].map(readClock)).toEqual([75.3, 75.3, 8, 3723, 0.5, 7]);
    for (const odd of ["", "abc", "1:", ":5:", "-4", "1:2:3:4", "1.5:20"]) expect(readClock(odd)).toBeUndefined();
    for (const time of [0, 12.34, 599.99]) expect(readClock(exactClock(time))).toBeCloseTo(time, 2);
  });
});
