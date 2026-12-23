"use client";

import { Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { CheatList } from "@/components/library/cheat-list";
import { LibraryList } from "@/components/library/library-list";
import { PatternText } from "@/components/pattern/pattern-field";
import { Dialog } from "@/components/ui/dialog";
import ui from "@/components/ui/ui.module.css";
import { locale, plural, t } from "@/i18n";
import { copy, toast } from "@/kit";
import { removeSaved, renameSaved, savePattern, useSaved } from "@/lib/regex/saved";
import { encodeShare } from "@/lib/regex/share";
import { workOf } from "@/lib/regex/work";
import { useLocale } from "@/use-locale";
import { useLab } from "./lab";
import s from "./dialogs.module.css";

export type Window = "library" | "cheatsheet" | "saved" | "save" | "share" | "line" | "examples";
type Props = { open: boolean; onClose: () => void };

export function LibraryDialog({ open, onClose }: Props) {
  useLocale();
  const { load } = useLab();
  return (
    <Dialog open={open} onClose={onClose} title={t("Pattern library")} wide>
      <p className={s.lead}>Loading a pattern replaces yours, with its text and tests. Undo brings yours back.</p>
      <LibraryList
        onPick={(entry) => {
          load(workOf(entry), t("Loaded “{title}” from the library", { title: t(entry.title) }));
          onClose();
        }}
      />
    </Dialog>
  );
}

export function CheatDialog({ open, onClose, onInsert }: Props & { onInsert: (syntax: string) => void }) {
  useLocale();
  return (
    <Dialog open={open} onClose={onClose} title={t("Cheat sheet")} wide>
      <p className={s.lead}>Insert puts a piece of syntax where the caret stands in your pattern.</p>
      <CheatList
        onInsert={(syntax) => {
          onInsert(syntax);
          onClose();
        }}
      />
    </Dialog>
  );
}

function SaveForm({ onClose }: { onClose: () => void }) {
  const { work } = useLab();
  const saved = useSaved();
  const [name, setName] = useState("");
  const wanted = name.trim();
  const save = (event: FormEvent) => {
    event.preventDefault();
    const label = wanted || work.pattern.slice(0, 40) || t("Untitled pattern");
    const done = savePattern(label, work);
    const { how } = done;
    if (how === "full") toast.error(t("There is room for {count} saved patterns. Delete one you no longer need.", { count: saved.length }));
    else if (how === "refused") toast.error(t("Your browser refused to store the pattern. Its storage may be full or switched off."));
    else {
      if (done.how === "replaced") toast.success(t("Replaced “{name}” with this version", { name: label }), { action: { label: t("Undo"), onClick: done.back } });
      else toast.success(t("Saved “{name}” in this browser", { name: label }));
      onClose();
    }
  };
  return (
    <form onSubmit={save} className={s.form}>
      <p>The pattern, its flags, your text and the tests stay in this browser. Nothing is uploaded.</p>
      <label>
        <span>Name</span>
        <input type="text" className={ui.field} value={name} onChange={(event) => setName(event.target.value)} placeholder="For example: order numbers" maxLength={80} dir="auto" list="saved-names" />
      </label>
      <datalist id="saved-names">
        {saved.map((one) => (
          <option key={one.id} value={one.name} />
        ))}
      </datalist>
      {saved.some((one) => one.name === wanted) ? <p className={s.note}>There is already a pattern with this name. Saving replaces it.</p> : null}
      <div className={s.row}>
        <button type="submit" className={`${ui.button} ${ui.main}`}>
          Save
        </button>
        <button type="button" className={ui.button} onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function SaveDialog({ open, onClose }: Props) {
  useLocale();
  return (
    <Dialog open={open} onClose={onClose} title={t("Save this pattern")}>
      <SaveForm onClose={onClose} />
    </Dialog>
  );
}

function SavedList({ onClose }: { onClose: () => void }) {
  const lang = useLocale();
  const { load } = useLab();
  const saved = useSaved();
  if (!saved.length) return <p>Nothing saved yet. Use Save to keep the pattern you are working on.</p>;
  return (
    <ul className={s.saved}>
      {saved.map((one, index) => (
        <li key={one.id}>
          <div className={s.name}>
            <input
              key={one.name}
              type="text"
              defaultValue={one.name}
              aria-label={t("Name")}
              maxLength={80}
              dir="auto"
              onBlur={(event) => {
                const next = event.target.value.trim();
                const changed = next !== "" && next !== one.name;
                // With its new name the field is made anew.
                if (changed && renameSaved(one.id, next)) return;
                if (changed) toast.error(t("Your browser refused to store the pattern. Its storage may be full or switched off."));
                event.target.value = one.name;
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
            <button
              type="button"
              className={`${ui.button} ${ui.quiet} ${ui.bare}`}
              aria-label={t("Delete {name}", { name: one.name })}
              onClick={() => {
                const back = removeSaved(one.id);
                toast.success(t("Deleted “{name}”", { name: one.name }), { action: { label: t("Undo"), onClick: back } });
              }}
            >
              <Trash2 size={19} aria-hidden="true" />
            </button>
          </div>
          <p className={s.pattern} dir="ltr">
            <PatternText pattern={one.state.pattern} flags={one.state.flags} />
            {one.state.flags ? <span translate="no">{one.state.flags}</span> : null}
          </p>
          <div className={s.foot}>
            <p data-user-content="">
              {one.savedAt ? new Date(one.savedAt).toLocaleDateString(lang, { year: "numeric", month: "short", day: "numeric" }) : null}
              {one.state.tests.length ? <span>{plural(one.state.tests.length, "{count} test", "{count} tests")}</span> : null}
            </p>
            <button
              type="button"
              className={`${ui.button} ${ui.main}`}
              data-first={index === 0 || undefined}
              onClick={() => {
                load(one.state, t("Loaded “{name}”", { name: one.name }));
                onClose();
              }}
            >
              Load
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function SavedDialog({ open, onClose }: Props) {
  useLocale();
  return (
    <Dialog open={open} onClose={onClose} title={t("Saved patterns")} wide>
      <p className={s.lead}>Kept in this browser on this device. Clearing your browsing data removes them.</p>
      <SavedList onClose={onClose} />
    </Dialog>
  );
}

function ShareLink() {
  const { work } = useLab();
  // Without its name the classic design would open: it is what a visitor sees first.
  const [url] = useState(() => `${window.location.origin}${window.location.pathname}?look=new#${encodeShare(work)}`);
  return (
    <div className={s.form}>
      <p>The pattern, flags, text and tests are packed into the part of the link after the #. Browsers never send that part to a server: whoever opens the link unpacks it in their own browser.</p>
      <input type="text" readOnly value={url} aria-label="Share link" className={`${ui.field} ${s.link}`} dir="ltr" translate="no" onFocus={(event) => event.currentTarget.select()} />
      <p className={s.note} data-user-content="">
        {plural(url.length, "{number} character", "{number} characters", { number: url.length.toLocaleString(locale()) })}
      </p>
      {url.length > 8000 ? <p className={s.note}>This is a long link: some chat and email apps cut long links short. Trim the test text if it does not open correctly.</p> : null}
      <div className={s.row}>
        <button type="button" className={`${ui.button} ${ui.main}`} onClick={() => void copy(url, t("Share link copied"))}>
          Copy link
        </button>
      </div>
    </div>
  );
}

export function ShareDialog({ open, onClose }: Props) {
  useLocale();
  return (
    <Dialog open={open} onClose={onClose} title={t("Share link")}>
      <ShareLink />
    </Dialog>
  );
}
