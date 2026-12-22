"use client";

import { BookOpen, Bookmark, Download, Eraser, Ellipsis, FolderOpen, Highlighter, Link2, Redo2, ScrollText, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Menu } from "@/components/ui/menu";
import ui from "@/components/ui/ui.module.css";
import { locale, plural, t } from "@/i18n";
import { copy, type Draft, fileName, save, SendMenu, toast, useCommands } from "@/kit";
import type { RunSuccess } from "@/lib/regex/engine";
import { matchesToCsv, matchesToJson } from "@/lib/regex/export";
import { useLocale } from "@/use-locale";
import { emptyWork, useLab } from "./lab";
import type { Window } from "./dialogs";
import s from "./toolbar.module.css";

/** Whether the work is kept on this device, in a few words. */
function whereabouts({ refused, pending, savedAt }: Draft): string {
  if (refused) return t("Not kept: this browser stores nothing");
  if (pending) return t("Saving");
  return savedAt === null ? t("An example to start with") : t("Kept on this device");
}

type Kind = "csv" | "json" | "result" | "svg" | "png";

function useExports() {
  const { work, result, exact, fresh, trip } = useLab();
  const [busy, setBusy] = useState(false);
  const { pattern, flags, mode } = work;
  const line = trip.ok && pattern && !trip.line.gaps.includes("long") ? trip.line : null;
  /** Why there is no picture of the line. */
  const undrawn = line ? null : trip.ok && pattern ? t("This pattern is too long to be drawn as a line.") : t("There is no line to draw yet.");
  const output = mode === "match" ? "" : (result?.output ?? "");

  const collect = async () => (await import("./files")).everyMatch(work, fresh ? result : null);
  const make = async (kind: Kind): Promise<File> => {
    const files = await import("./files");
    if (kind === "csv" || kind === "json") {
      const { matches, groupNames } = await collect();
      return kind === "csv"
        ? new File([matchesToCsv(matches, groupNames)], fileName(t("matches"), "csv"), { type: "text/csv" })
        : new File([matchesToJson(matches, groupNames, { pattern, flags })], fileName(t("matches"), "json"), { type: "application/json" });
    }
    if (kind === "result") return new File([await files.wholeOutput(work, exact ? result : null)], fileName(t("result"), "txt"), { type: "text/plain" });
    if (!line) throw new Error(undrawn ?? "");
    const picture = kind === "svg" ? await files.lineAsSvg(line) : await files.lineAsPng(line);
    return new File([picture], fileName(t("pattern as a line"), kind), { type: picture.type });
  };
  const send = (kind: Kind) => {
    if (busy) return;
    setBusy(true);
    make(kind)
      .then((file) => save(file, file.name))
      .catch((error: unknown) => toast.error(t("The file could not be made."), { description: error instanceof Error ? error.message : undefined }))
      .finally(() => setBusy(false));
  };
  /** The matches go to the clipboard, one on each line: all of them, not only those that the page lists. */
  const copyMatches = () => {
    const give = ({ matches }: RunSuccess) => void copy(matches.map((match) => match.text).join("\n"), plural(matches.length, "Copied {number} match", "Copied {number} matches, one on each line", { number: matches.length.toLocaleString(locale()) }));
    // At once when it can be: some browsers only allow it right after a key or a click.
    if (result && fresh && !result.truncated) give(result);
    else collect().then(give, (error: unknown) => toast.error(t("The matches could not be copied."), { description: error instanceof Error ? error.message : undefined }));
  };
  return { make, send, copyMatches, busy, undrawn, found: Boolean(result?.total), output: Boolean(output), mode };
}

/** Some languages need more room than others. The row leaves out more and more (see the style sheet) until it is one row again. */
function useOneRow() {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = row.current;
    if (!bar) return;
    const [title, pair, , end] = bar.children;
    let frame = 0;
    const fit = () => {
      for (const room of ["all", "words", "menu", "least"]) {
        bar.dataset.room = room;
        if (end.getBoundingClientRect().top < pair.getBoundingClientRect().bottom) return;
      }
    };
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    for (const one of [bar, title, end]) observer.observe(one);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  return row;
}

/** Undo, redo, what can be opened, and at the end what goes out: always in the same place. */
export function Toolbar({ onOpen }: { onOpen: (window: Window) => void }) {
  useLocale();
  const { load, work, undo, redo, canUndo, canRedo, draft } = useLab();
  const { make, send, copyMatches, busy, undrawn, found, output, mode } = useExports();
  const row = useOneRow();
  const { pattern, text } = work;
  const empty = !pattern && !text && !work.tests.length;
  const clear = () => load(emptyWork, t("Cleared the pattern, the text and the tests"));

  useCommands([
    { id: "undo", title: t("Undo"), group: t("Edit"), keys: "mod+z", run: undo, when: canUndo },
    { id: "redo", title: t("Redo"), group: t("Edit"), keys: ["mod+shift+z", "mod+y"], run: redo, when: canRedo },
    { id: "clear", title: t("Clear everything"), group: t("Edit"), run: clear, when: !empty },
    { id: "save", title: t("Save this pattern"), group: t("File"), keys: "mod+s", run: () => onOpen("save"), when: Boolean(pattern) },
    { id: "saved", title: t("Saved patterns"), group: t("File"), run: () => onOpen("saved") },
    { id: "library", title: t("Pattern library"), group: t("File"), run: () => onOpen("library") },
    { id: "cheatsheet", title: t("Cheat sheet"), group: t("File"), run: () => onOpen("cheatsheet") },
    { id: "from-examples", title: t("Make a pattern from examples"), group: t("File"), run: () => onOpen("examples") },
    { id: "share", title: t("Share link"), group: t("File"), run: () => onOpen("share"), when: !empty },
    { id: "csv", title: t("Export the matches as a table (CSV)"), group: t("File"), run: () => send("csv"), when: found },
    { id: "json", title: t("Export the matches as JSON"), group: t("File"), run: () => send("json"), when: found },
    { id: "result", title: t("Export the result as text"), group: t("File"), run: () => send("result"), when: output },
    { id: "svg", title: t("Export the line as SVG"), group: t("File"), run: () => send("svg"), when: !undrawn },
    { id: "png", title: t("Export the line as PNG"), group: t("File"), run: () => send("png"), when: !undrawn },
    { id: "copy-matches", title: t("Copy the matches"), group: t("File"), run: copyMatches, when: found },
  ]);

  const opens: [Window, typeof BookOpen, string][] = [
    ["library", BookOpen, "Library"],
    ["cheatsheet", ScrollText, "Cheat sheet"],
    ["examples", Highlighter, "From examples"],
    ["saved", FolderOpen, "Saved"],
  ];
  const kind = mode !== "match" && output ? "result" : "csv";
  return (
    <div className={`${s.bar} wrap`} ref={row} role="group" aria-label={t("Tools")}>
      <div className={s.title}>
        <h1>Regex tester</h1>
        <p data-refused={draft.refused || undefined} data-user-content="">
          {whereabouts(draft)}
        </p>
      </div>
      <div className={s.pair}>
        <button type="button" className={`${ui.button} ${ui.quiet} ${ui.bare}`} onClick={undo} disabled={!canUndo} aria-label={t("Undo")} title={canUndo ? t("Undo") : t("Nothing to undo")}>
          <Undo2 size={21} aria-hidden="true" />
        </button>
        <button type="button" className={`${ui.button} ${ui.quiet} ${ui.bare}`} onClick={redo} disabled={!canRedo} aria-label={t("Redo")} title={canRedo ? t("Redo") : t("Nothing to redo")}>
          <Redo2 size={21} aria-hidden="true" />
        </button>
      </div>
      <div className={s.wide}>
        {opens.map(([window, Icon, label]) => (
          <button key={window} type="button" className={`${ui.button} ${ui.quiet}`} onClick={() => onOpen(window)}>
            <Icon size={19} aria-hidden="true" />
            {label}
          </button>
        ))}
        <button type="button" className={`${ui.button} ${ui.quiet}`} onClick={clear} disabled={empty} title={empty ? t("There is nothing to clear") : undefined}>
          <Eraser size={19} aria-hidden="true" />
          Clear
        </button>
      </div>
      <div className={s.end}>
        <div className={s.wide}>
          <button type="button" className={ui.button} onClick={() => onOpen("save")} disabled={!pattern} title={pattern ? undefined : t("Type a pattern first")}>
            <Bookmark size={19} aria-hidden="true" />
            Save
          </button>
          <button type="button" className={ui.button} onClick={() => onOpen("share")} disabled={empty} title={empty ? t("There is nothing to share yet") : undefined}>
            <Link2 size={19} aria-hidden="true" />
            Share
          </button>
        </div>
        <div className={s.more}>
          <Menu className={`${ui.button} ${ui.bare}`} caret={false} name={t("More")} icon={Ellipsis}>
            {(close) => {
              const go = (run: () => void) => () => {
                close();
                run();
              };
              return (
                <>
                  <button type="button" onClick={go(() => onOpen("save"))} disabled={!pattern}>
                    <Bookmark size={19} aria-hidden="true" />
                    <span>Save</span>
                  </button>
                  <button type="button" onClick={go(() => onOpen("share"))} disabled={empty}>
                    <Link2 size={19} aria-hidden="true" />
                    <span>Share</span>
                  </button>
                  {pattern ? null : <p>Type a pattern first</p>}
                  <hr />
                  {opens.map(([window, Icon, label]) => (
                    <button key={window} type="button" onClick={go(() => onOpen(window))}>
                      <Icon size={19} aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  ))}
                  <button type="button" onClick={go(clear)} disabled={empty}>
                    <Eraser size={19} aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                  <hr />
                  <p data-user-content="">{whereabouts(draft)}</p>
                </>
              );
            }}
          </Menu>
        </div>
        <Menu label="Export" icon={Download} className={`${ui.button} ${ui.main}`}>
          {(close) => {
            const go = (what: Kind) => () => {
              close();
              send(what);
            };
            return (
              <>
                <button type="button" onClick={go("csv")} disabled={!found || busy}>
                  <span>Matches as a table (CSV)</span>
                </button>
                <button type="button" onClick={go("json")} disabled={!found || busy}>
                  <span>Matches as JSON</span>
                </button>
                {found ? null : <p>There are no matches yet.</p>}
                {mode === "match" ? null : (
                  <button type="button" onClick={go("result")} disabled={!output || busy}>
                    <span>Result as text</span>
                  </button>
                )}
                {mode !== "match" && found && !output ? <p>The result is empty.</p> : null}
                <hr />
                <button type="button" onClick={go("svg")} disabled={undrawn !== null || busy}>
                  <span>Line as a drawing (SVG)</span>
                </button>
                <button type="button" onClick={go("png")} disabled={undrawn !== null || busy}>
                  <span>Line as a picture (PNG)</span>
                </button>
                {undrawn ? <p data-user-content="">{undrawn}</p> : null}
                {found || output ? (
                  <>
                    <hr />
                    <SendMenu like={kind === "csv" ? { name: "matches.csv", type: "text/csv" } : { name: "result.txt", type: "text/plain" }} make={async () => [await make(kind)]} iconSize={19} className={s.send} />
                  </>
                ) : null}
              </>
            );
          }}
        </Menu>
      </div>
    </div>
  );
}
