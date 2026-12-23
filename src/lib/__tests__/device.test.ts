import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fromClassic } from "../../kit/classic";
import { forgetProgress, note, PROGRESS_KEY, restoreProgress } from "../lessons/progress";
import type { MatchResult } from "../regex/engine";
import { matchesToCsv, matchesToJson } from "../regex/export";
import { findLibraryEntry, LIBRARY } from "../regex/library";
import { removeAll, removeSaved, renameSaved, savePattern } from "../regex/saved";
import { DEFAULT_STATE, EMPTY_STATE } from "../regex/state";
import { CLASSIC_SAVED, CLASSIC_WORK, classicDraft, classicSaved, draftFrom, draftText, isClassicDraft, loadSaved, MAX_SAVED, SAVED_KEY } from "../regex/storage";
import { exampleIn, inWords, startWork, workOf } from "../regex/work";
import { decodeText } from "../text-file";

/** As much of a browser as the storage needs. */
class Shelf {
  kept = new Map<string, string>();
  full = false;
  getItem = (key: string) => this.kept.get(key) ?? null;
  removeItem = (key: string) => void this.kept.delete(key);
  setItem = (key: string, value: string) => {
    if (this.full) throw new Error("QuotaExceededError");
    this.kept.set(key, value);
  };
}
let shelf = new Shelf();
const world = globalThis as unknown as { window?: unknown };
/** Node has a storage of its own under this name, or none. */
const own = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
beforeEach(() => {
  shelf = new Shelf();
  world.window = { localStorage: shelf, addEventListener: () => undefined, removeEventListener: () => undefined };
  Object.defineProperty(globalThis, "localStorage", { value: shelf, configurable: true });
  forgetProgress();
});
afterEach(() => {
  delete world.window;
  if (own) Object.defineProperty(globalThis, "localStorage", own);
  else Reflect.deleteProperty(globalThis, "localStorage");
});

const work = (pattern: string) => ({ ...DEFAULT_STATE, pattern });

describe("saved patterns", () => {
  it("come back with everything that belongs to them, the newest first", () => {
    expect(savePattern("dates", DEFAULT_STATE).how).toBe("saved");
    expect(savePattern("letters", { ...work("[a-z]+"), flags: "gi", mode: "list", template: "$&;" }).how).toBe("saved");
    const [letters, dates] = loadSaved();
    expect(letters).toMatchObject({ name: "letters", state: { pattern: "[a-z]+", flags: "gi", mode: "list", template: "$&;" } });
    expect(dates.state.tests.map(({ text, expect: wanted }) => [text, wanted])).toEqual(DEFAULT_STATE.tests.map(({ text, expect: wanted }) => [text, wanted]));
  });

  it("are replaced under the same name, not doubled", () => {
    savePattern("dates", work("one"));
    expect(savePattern("dates", work("two")).how).toBe("replaced");
    expect(loadSaved().map(({ state }) => state.pattern)).toEqual(["two"]);
  });

  it("get the old version back in its place when replacing it is undone", () => {
    for (const name of ["a", "b", "c"]) savePattern(name, work(name));
    const old = loadSaved()[1];
    const done = savePattern("b", work("new"));
    expect(loadSaved().map(({ state }) => state.pattern)).toEqual(["new", "c", "a"]);
    if (done.how === "replaced") done.back();
    expect(loadSaved()[1]).toMatchObject({ id: old.id, name: "b", savedAt: old.savedAt });
    expect(loadSaved().map(({ state }) => state.pattern)).toEqual(["c", "b", "a"]);
    // Also when the new version was deleted in the meantime.
    const later = savePattern("b", work("newer"));
    removeSaved(old.id);
    if (later.how === "replaced") later.back();
    expect(loadSaved().map(({ state }) => state.pattern)).toEqual(["c", "b", "a"]);
  });

  it("come back to their place when a deletion is undone, even after another one was saved", () => {
    for (const name of ["a", "b", "c"]) savePattern(name, work(name));
    const back = removeSaved(loadSaved()[1].id);
    expect(loadSaved().map(({ name }) => name)).toEqual(["c", "a"]);
    savePattern("d", work("d"));
    back();
    expect(loadSaved().map(({ name }) => name).sort()).toEqual(["a", "b", "c", "d"]);
    back();
    expect(loadSaved()).toHaveLength(4);
  });

  it("are renamed and all removed", () => {
    savePattern("a", work("a"));
    renameSaved(loadSaved()[0].id, "b");
    expect(loadSaved()[0].name).toBe("b");
    removeAll();
    expect(loadSaved()).toEqual([]);
  });

  it("keep every test, however many there are", () => {
    const tests = Array.from({ length: 800 }, (_, nth) => ({ id: `t${nth}`, text: `line ${nth}`, expect: "match" as const }));
    savePattern("many", { ...DEFAULT_STATE, tests });
    // Every change reads the whole list and writes it back.
    savePattern("another", work("x"));
    expect(loadSaved()[1].state.tests.map(({ text }) => text)).toEqual(tests.map(({ text }) => text));
  });

  it("say when a new name could not be stored", () => {
    savePattern("a", work("a"));
    const [{ id }] = loadSaved();
    expect(renameSaved(id, "b")).toBe(true);
    shelf.full = true;
    expect(renameSaved(id, "c")).toBe(false);
    expect(loadSaved()[0].name).toBe("b");
  });

  it("say when there is no room, and lose nothing", () => {
    for (let nth = 0; nth < MAX_SAVED; nth++) savePattern(`n${nth}`, work("x"));
    expect(savePattern("one more", work("x")).how).toBe("full");
    expect(savePattern("n0", work("y")).how).toBe("replaced");
    const back = removeSaved(loadSaved()[MAX_SAVED - 1].id);
    savePattern("one more", work("x"));
    back();
    expect(loadSaved()).toHaveLength(MAX_SAVED + 1);
    shelf.full = true;
    expect(savePattern("n0", work("z")).how).toBe("refused");
    expect(loadSaved().find(({ name }) => name === "n0")?.state.pattern).toBe("y");
  });

  it("survive nonsense in the storage", () => {
    for (const nonsense of ["", "{", "null", "7", "[null, 3, {}]", '[{"name": 4, "state": {"pattern": "a"}}]']) {
      for (const key of [SAVED_KEY, CLASSIC_SAVED, "regexlab:draft"]) shelf.kept.set(key, nonsense);
      expect([loadSaved(), classicDraft()], nonsense).toEqual([[], null]);
    }
    shelf.kept.set(SAVED_KEY, '[{"name": "old", "state": {"pattern": "a+", "flags": "gg?", "tests": [{"text": "a"}, 5]}}]');
    expect(loadSaved()[0]).toMatchObject({ name: "old", savedAt: 0, state: { pattern: "a+", flags: "g", tests: [{ text: "a", expect: "match" }] } });
  });
});

describe("what the classic design has saved", () => {
  /** Saves as the classic design does: the whole list anew, with the newest in front. */
  let time = 1.7e12;
  const classic = (): { id: string; name: string; savedAt: number; state: unknown }[] => JSON.parse(shelf.kept.get(CLASSIC_SAVED) ?? "[]");
  const put = (list: unknown) => shelf.kept.set(CLASSIC_SAVED, JSON.stringify(list));
  const saveThere = (name: string, pattern = name) => put([{ id: `c${(time += 1000)}`, name, savedAt: time, state: work(pattern) }, ...classic()]);
  const names = () => loadSaved().map(({ name }) => name);

  it("comes over once, and stays over there letter by letter", () => {
    saveThere("a");
    saveThere("b");
    const before = shelf.kept.get(CLASSIC_SAVED);
    expect(names()).toEqual(["b", "a"]);
    savePattern("mine", work("x"));
    expect(names()).toEqual(["mine", "b", "a"]);
    removeSaved(loadSaved()[1].id);
    // What was deleted here does not come back, and it is still there in the classic design.
    expect(names()).toEqual(["mine", "a"]);
    expect(shelf.kept.get(CLASSIC_SAVED)).toBe(before);
    saveThere("c");
    expect(names().sort()).toEqual(["a", "c", "mine"]);
    expect(names().sort()).toEqual(["a", "c", "mine"]);
  });

  it("is not doubled when the classic design writes its list in another order of fields", () => {
    saveThere("a");
    expect(names()).toEqual(["a"]);
    put(classic().map(({ id, name, savedAt, state }) => ({ state: Object.fromEntries(Object.entries(state as object).reverse()), savedAt, name, id })));
    expect(names()).toEqual(["a"]);
  });

  it("gets its new name here, too, and no second entry", () => {
    saveThere("a");
    saveThere("b");
    loadSaved();
    put(classic().map((one) => (one.name === "a" ? { ...one, name: "orders" } : one)));
    expect(names()).toEqual(["b", "orders"]);
  });

  it("stays beside another version that was saved here under the same name", () => {
    saveThere("a", "one");
    loadSaved();
    savePattern("a", work("two"));
    expect(loadSaved().map(({ state }) => state.pattern)).toEqual(["two"]);
    put(classic().map((one) => ({ ...one, name: "a again" })));
    const both = loadSaved();
    expect(both.map(({ name, state }) => [name, state.pattern])).toEqual([["a", "two"], ["a again", "one"]]);
    expect(new Set(both.map(({ id }) => id)).size).toBe(2);
  });

  it("is shown when there is no room to store it, and comes over as soon as there is", () => {
    saveThere("a");
    shelf.full = true;
    expect(names()).toEqual(["a"]);
    expect(shelf.kept.has(SAVED_KEY)).toBe(false);
    expect(names()).toEqual(["a"]);
    shelf.full = false;
    savePattern("mine", work("x"));
    expect(names()).toEqual(["mine", "a"]);
    removeSaved(loadSaved()[1].id);
    expect(names()).toEqual(["mine"]);
  });

  it("goes as well when everything is cleared, and may come again later", () => {
    saveThere("a");
    shelf.kept.set("regexlab:draft", JSON.stringify(work("open")));
    loadSaved();
    const entry = classic();
    removeAll();
    expect([loadSaved(), classicSaved(), classicDraft()]).toEqual([[], [], null]);
    expect([...shelf.kept].filter(([key, value]) => !key.startsWith("loadout.") || /open/.test(value))).toEqual([]);
    put(entry);
    expect(names()).toEqual(["a"]);
  });

  it("opens with everything that belongs to it, unless it is only the example", () => {
    const open = { ...work("old+"), flags: "gi", text: "OLDDD", mode: "list" as const, template: "$&;" };
    shelf.kept.set("regexlab:draft", JSON.stringify(open));
    const found = classicDraft();
    expect(found && draftFrom(draftText(found))).toMatchObject({ ...open, tests: open.tests.map(({ text, expect: wanted }) => ({ text, expect: wanted })) });
    for (const nothing of [DEFAULT_STATE, EMPTY_STATE]) {
      shelf.kept.set("regexlab:draft", JSON.stringify(nothing));
      expect(classicDraft()).toBeNull();
    }
  });

  it("is known again as long as nobody has changed it here", () => {
    const there = work("old+");
    expect(isClassicDraft(there)).toBe(false);
    fromClassic(CLASSIC_WORK, [draftText(there)], String).taken();
    // Read again from the storage of this design it has other ids, and perhaps its fields in another order.
    expect(isClassicDraft({ ...there, tests: there.tests.map((test) => ({ ...test, id: "x" })) })).toBe(true);
    expect(isClassicDraft({ ...there, text: `${there.text}!` })).toBe(false);
  });
});

describe("progress in the lessons", () => {
  const stored = () => JSON.parse(shelf.kept.get(PROGRESS_KEY) ?? "{}") as Record<string, unknown>;

  it("keeps what was written, and what is solved stays solved", () => {
    note("dot", "b.", false);
    note("dot", "b.g", true);
    note("dot", "b.gg", false);
    expect(stored()).toEqual({ dot: { pattern: "b.gg", solved: true } });
  });

  it("can be taken back to the start, and that can be undone", () => {
    note("dot", "b.g", true);
    note("class", "[bcr]at", true);
    const before = forgetProgress();
    expect(stored()).toEqual({});
    restoreProgress(before);
    expect(Object.keys(stored())).toEqual(["dot", "class"]);
  });

  it("does not fail where nothing can be stored", () => {
    shelf.full = true;
    note("dot", "b.g", true);
    expect(Object.keys(forgetProgress())).toEqual(["dot"]);
  });
});

describe("files with the matches", () => {
  const match = (index: number, text: string, ...groups: (string | null)[]): MatchResult => ({
    index,
    end: index + text.length,
    text,
    groups: groups.map((group) => (group === null ? null : { start: index, end: index + group.length, text: group })),
  }) as MatchResult;

  it("quotes what would break a table", () => {
    const table = matchesToCsv([match(3, 'say "a, b"', "a\nb", null)], ["words", undefined]);
    expect(table).toBe('\ufeffmatch,start,end,text,words,group 2\r\n1,3,13,"say ""a, b""","a\nb",\r\n');
  });

  it("tells groups with the same name apart", () => {
    expect(matchesToCsv([], ["year", "year", undefined]).split("\r\n")[0]).toBe("\ufeffmatch,start,end,text,year (group 1),year (group 2),group 3");
  });

  it("writes JSON that says which groups took no part", () => {
    const read = JSON.parse(matchesToJson([match(0, "a1", "a", null)], ["letter", undefined], { pattern: "(?<letter>a)1|(b)", flags: "g" })) as unknown;
    expect(read).toEqual({
      pattern: "(?<letter>a)1|(b)",
      flags: "g",
      matches: [{ start: 0, end: 2, text: "a1", groups: [{ number: 1, name: "letter", start: 0, end: 1, text: "a" }, { number: 2, text: null }] }],
    });
  });
});

describe("text files", () => {
  const bytes = (...values: number[]) => new Uint8Array(values);

  it("are read whatever wrote them", () => {
    expect(decodeText(new TextEncoder().encode("Größe ✓"))).toEqual({ text: "Größe ✓", as: "UTF-8" });
    expect(decodeText(bytes(0xef, 0xbb, 0xbf, 0x61))).toEqual({ text: "a", as: "UTF-8" });
    expect(decodeText(bytes(0xff, 0xfe, 0x61, 0, 0xe4, 0))).toEqual({ text: "aä", as: "UTF-16" });
    expect(decodeText(bytes(0xfe, 0xff, 0, 0x61))).toEqual({ text: "a", as: "UTF-16" });
    expect(decodeText(bytes(0x47, 0x72, 0xf6, 0xdf, 0x65))).toEqual({ text: "Größe", as: "Windows-1252" });
    expect(decodeText(bytes())).toEqual({ text: "", as: "UTF-8" });
  });

  it("are told from pictures and programs", () => {
    expect(decodeText(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d))).toBeNull();
  });
});

describe("the work", () => {
  it("starts with an example of the library", () => {
    const entry = findLibraryEntry(startWork.sample ?? "");
    expect(entry).toMatchObject({ pattern: startWork.pattern, flags: startWork.flags, text: startWork.text });
  });

  it("is found by the name in an address", () => {
    expect(exampleIn("?example=email")?.id).toBe("email");
    expect(exampleIn("?example=nothing")).toBeUndefined();
    expect(exampleIn("")).toBeUndefined();
  });

  it("shows an example as it is in English, and never what is only a mark for the page", () => {
    for (const entry of LIBRARY) {
      const shown = inWords(workOf(entry));
      expect(shown).not.toHaveProperty("sample");
      expect(shown.text, entry.id).toBe(entry.text);
    }
  });
});
