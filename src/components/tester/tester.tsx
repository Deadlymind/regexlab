"use client";

import { ChevronDown, Code2, ListChecks, TextQuote, TextSearch, TramFront } from "lucide-react";
import { type ComponentType, useCallback, useRef, useState } from "react";
import { plural, t } from "@/i18n";
import { readableSize, toast, useCommands, useIntake } from "@/kit";
import { survey } from "@/lib/rail/network";
import { useRemembered } from "@/lib/remember";
import { decodeText } from "@/lib/text-file";
import { useLocale } from "@/use-locale";
import { Dialog } from "../ui/dialog";
import { CheatDialog, LibraryDialog, SavedDialog, SaveDialog, ShareDialog, type Window } from "./dialogs";
import { ExamplesDialog } from "./from-examples";
import { LabProvider, useLab } from "./lab";
import { LineView, WholeLine } from "./line-view";
import { Checks } from "./panes/checks";
import { Code } from "./panes/code";
import { Explanation } from "./panes/explanation";
import { Matches } from "./panes/matches";
import { Tests } from "./panes/tests";
import { Sign } from "./sign";
import { TextPane } from "./text-pane";
import s from "./tester.module.css";
import { Toolbar } from "./toolbar";

/** What stands beside the text, and on a phone the one thing on the screen. "line" is a view of its own only there. */
type View = "matches" | "line" | "explanation" | "checks" | "tests" | "code";

const narrow = "(max-width: 699.98px)";
/** Larger texts make every keystroke slow, whatever the page does. */
const LARGEST = 5_000_000;
const types = ".txt,.log,.md,.csv,.tsv,.json,.jsonl,.xml,.html,.htm,.css,.js,.ts,.yml,.yaml,.ini,.conf,.env,.sql,.py,.java,.srt,.vtt,text/*";

function useTextFiles(): ReturnType<typeof useIntake> {
  const { work, load } = useLab();
  return useIntake({
    accept: types,
    dropText: t("Drop to search this text"),
    onFiles: ([file]) => {
      if (file.size > LARGEST) {
        toast.error(t("“{name}” is too large for the tester", { name: file.name }), { description: t("It has {size}. Texts up to {most} work well here.", { size: readableSize(file.size), most: readableSize(LARGEST) }) });
        return;
      }
      file
        .arrayBuffer()
        .then((bytes) => {
          const read = decodeText(new Uint8Array(bytes));
          if (!read) {
            toast.error(t("“{name}” is not a text file", { name: file.name }), { description: t("The tester opens plain text, such as logs, tables and source code.") });
            return;
          }
          // Line breaks of Windows would show as two characters.
          load({ ...work, text: read.text }, read.as === "Windows-1252" ? t("Opened “{name}”, read as Western European text", { name: file.name }) : t("Opened “{name}”", { name: file.name }));
        })
        .catch(() => toast.error(t("“{name}” could not be read", { name: file.name })));
    },
  });
}

function Desk() {
  useLocale();
  const { work, edit, guest, invite, result, warnings, trip } = useLab();
  const [view, setView] = useState<View>("matches");
  const [track, setTrack] = useRemembered("regexlab:line", "open");
  const [window_, setWindow] = useState<Window | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const side = useRef<HTMLElement>(null);
  const files = useTextFiles();
  const close = () => setWindow(null);

  /** On a phone each part has the screen to itself; elsewhere it has to come into sight. */
  const show = useCallback((next: View) => {
    setView(next);
    if (window.matchMedia(narrow).matches) window.scrollTo({ top: 0 });
    else (next === "line" ? line : side).current?.scrollIntoView({ block: "nearest" });
  }, []);
  const watch = useCallback(() => {
    setTrack("open");
    if (window.matchMedia(narrow).matches) {
      setView("line");
      window.scrollTo({ top: 0 });
    } else requestAnimationFrame(() => line.current?.scrollIntoView({ block: "nearest" }));
  }, [setTrack]);

  /** Sends the train along another text than the one in the field. */
  const ride = (text: string) => {
    invite(text);
    watch();
  };

  const insert = (syntax: string) => {
    const element = field.current;
    const end = work.pattern.length;
    const used = element?.dataset.used !== undefined;
    const from = used ? element.selectionStart : end;
    const to = used ? element.selectionEnd : end;
    edit({ pattern: work.pattern.slice(0, from) + syntax + work.pattern.slice(to) });
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(from + syntax.length, from + syntax.length);
    });
  };
  useCommands([
    { id: "open", title: t("Open a text file"), group: t("File"), keys: "mod+o", run: files.pick },
    { id: "pattern", title: t("Write in the pattern"), group: t("Go to"), keys: "p", run: () => field.current?.focus() },
    { id: "explanation", title: t("Explanation"), group: t("Go to"), run: () => show("explanation") },
    { id: "checks", title: t("Checks"), group: t("Go to"), run: () => show("checks") },
    { id: "tests", title: t("Tests"), group: t("Go to"), run: () => show("tests") },
    { id: "code", title: t("Code"), group: t("Go to"), run: () => show("code") },
  ]);

  const failed = result?.tests.filter((test) => !test.pass).length ?? 0;
  const tabs: { id: View; label: string; note?: string; said?: string; bad?: boolean }[] = [
    { id: "matches", label: "Matches" },
    { id: "explanation", label: "Explanation" },
    { id: "checks", label: "Checks", ...(warnings.length ? { note: String(warnings.length), said: plural(warnings.length, "{count} thing to check", "{count} things to check") } : {}) },
    { id: "tests", label: "Tests", ...(work.tests.length && result ? { note: `${work.tests.length - failed}/${work.tests.length}`, said: t("{passed} of {total} passing", { passed: work.tests.length - failed, total: work.tests.length }), bad: failed > 0 } : {}) },
    { id: "code", label: "Code" },
  ];
  const stops: { id: View; label: string; icon: ComponentType<{ size?: number; "aria-hidden"?: "true" }>; bad?: boolean }[] = [
    { id: "matches", label: "Text", icon: TextSearch },
    { id: "line", label: "Line", icon: TramFront },
    { id: "explanation", label: "Explanation", icon: TextQuote },
    { id: "tests", label: "Tests", icon: ListChecks, bad: failed > 0 },
    { id: "code", label: "Code", icon: Code2 },
  ];
  // The explanation and the checks are one page on a phone, and two on a large screen.
  const words = view === "explanation" || view === "checks";
  const open = track === "open" || view === "line";
  return (
    <div className={s.desk} data-view={view}>
      <Toolbar onOpen={setWindow} />
      <Sign field={field} drawn={open} onChecks={() => show("checks")} />
      <div className={s.line} ref={line}>
        {open ? (
          <LineView onFull={() => setWindow("line")} onHide={() => setTrack("closed")} />
        ) : (
          <div className={s.closed}>
            <div className="wrap">
              <button type="button" onClick={() => setTrack("open")}>
                <ChevronDown size={18} aria-hidden="true" />
                Show the pattern as a line
              </button>
            </div>
          </div>
        )}
      </div>
      <div className={`${s.work} wrap`}>
        {/* Only as long as it is short enough to be seen as a whole. */}
        <div className={s.text} data-stays={(work.mode === "match" && result !== null) || undefined}>
          <TextPane onOpen={files.pick} />
        </div>
        <section className={s.side} ref={side} aria-label={t("Results")}>
          <div className={s.tabs} role="group" aria-label={t("Results")}>
            {tabs.map((tab) => (
              <button key={tab.id} type="button" aria-pressed={view === tab.id || (tab.id === "matches" && view === "line")} onClick={() => setView(tab.id)}>
                <span>{tab.label}</span>
                {tab.note ? (
                  <b data-bad={tab.bad || undefined} data-user-content="">
                    <span aria-hidden="true">{tab.note}</span>
                    <span className="sr">{tab.said}</span>
                  </b>
                ) : null}
              </button>
            ))}
          </div>
          {view === "matches" || view === "line" ? (
            <div className={s.pane} data-pane="matches">
              <Matches onWatch={watch} />
            </div>
          ) : null}
          {words ? (
            <>
              <div className={s.pane} data-pane="explanation">
                <Explanation />
              </div>
              <div className={s.pane} data-pane="checks">
                <h2 className={s.only}>Checks</h2>
                <Checks onWatch={ride} onText={() => show("matches")} />
              </div>
            </>
          ) : null}
          {view === "tests" ? (
            <div className={s.pane}>
              <Tests onWatch={ride} />
            </div>
          ) : null}
          {view === "code" ? (
            <div className={s.pane}>
              <Code />
            </div>
          ) : null}
        </section>
      </div>
      <nav className={s.stops} aria-label={t("Parts of the tester")}>
        {stops.map(({ id, label, icon: Icon, bad }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id || (id === "explanation" && view === "checks") ? "true" : undefined}
            data-bad={bad || undefined}
            onClick={() => {
              if (guest !== null && id === "matches") invite(null);
              show(id);
            }}
          >
            <Icon size={22} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      {files.field}
      <LibraryDialog open={window_ === "library"} onClose={close} />
      <CheatDialog open={window_ === "cheatsheet"} onClose={close} onInsert={insert} />
      <SavedDialog open={window_ === "saved"} onClose={close} />
      <SaveDialog open={window_ === "save"} onClose={close} />
      <ShareDialog open={window_ === "share"} onClose={close} />
      <ExamplesDialog open={window_ === "examples"} onClose={close} />
      <Dialog open={window_ === "line"} onClose={close} title={t("The whole line")} wide>
        {window_ === "line" && trip.ok ? <WholeLine line={trip.line} network={survey(trip.line)} /> : null}
      </Dialog>
    </div>
  );
}

export function Tester() {
  return (
    <LabProvider>
      <Desk />
    </LabProvider>
  );
}
