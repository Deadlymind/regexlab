"use client";

import { useState } from "react";
import { BookOpen, Bookmark, Eraser, FolderOpen, Link2, Redo2, ScrollText, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { canRedo, canUndo } from "@/lib/regex/history";
import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { encodeShare } from "@/lib/regex/share";
import { EMPTY_STATE } from "@/lib/regex/state";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CheatsheetBrowser } from "./cheatsheet-browser";
import { CopyButton, copyText } from "./copy-button";
import { LibraryBrowser } from "./library-browser";
import { PatternCode } from "./pattern-code";
import { lab, useLab } from "./store";

const SHEET = "gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl";

function SaveDialog() {
  const pattern = useLab((s) => s.history.present.pattern);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");

  const save = () => {
    const label = name.trim() || pattern.slice(0, 40) || t("Untitled pattern");
    if (lab.save(label)) {
      toast.success(<span translate="no">{t("Saved “{name}” in this browser", { name: label })}</span>);
      setOpen(false);
      setName("");
    } else {
      toast.error("Your browser refused to store the pattern. Its storage may be full or switched off.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Bookmark /> Save
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save this pattern</DialogTitle>
          <DialogDescription>The pattern, flags, test text and tests are stored in this browser only (localStorage). Nothing is uploaded.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <label htmlFor="save-name" className="text-sm font-medium">
            Name
          </label>
          <Input dir="auto" id="save-name" className="mt-1.5" value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: order numbers" autoFocus maxLength={80} />
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ShareDialog() {
  const lang = useLocale();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");

  const onOpenChange = (next: boolean) => {
    if (next) {
      const link = `${window.location.origin}${window.location.pathname}#${encodeShare(lab.get().history.present)}`;
      setUrl(link);
      void copyText(link).then((ok) => ok && toast.success("Share link copied"));
    }
    setOpen(next);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Link2 /> Share
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share link</DialogTitle>
          <DialogDescription>
            The pattern, flags, test text and tests are packed into the part of the link after the #. That part is never sent to a server: whoever opens the link
            unpacks it in their own browser.
          </DialogDescription>
        </DialogHeader>
        <Input dir="ltr" readOnly value={url} aria-label="Share link" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <p className="text-xs text-muted-foreground">
          <span translate="no">{lang === "en" ? url.length.toLocaleString(lang) + " characters." : plural(url.length, "{count} char", "{count} chars")}</span>
          {url.length > 8000 && " This is a long link: some chat and email apps cut long links short. Trim the test text if it does not open correctly."}
        </p>
        <DialogFooter>
          <CopyButton text={url} label="Copy link" what="Share link copied" />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SavedSheet() {
  const lang = useLocale();
  const saved = useLab((s) => s.saved);
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="sm">
          <FolderOpen /> Saved{saved.length > 0 && <span className="rounded-full bg-muted px-1.5 text-[11px] tabular">{saved.length}</span>}
        </Button>
      </SheetTrigger>
      <SheetContent className={SHEET} onOpenAutoFocus={(e) => e.preventDefault()}>
        <SheetHeader>
          <SheetTitle>Saved patterns</SheetTitle>
          <SheetDescription>Kept in this browser&apos;s localStorage. Clearing your browsing data removes them.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-4 pb-6">
          {saved.length === 0 ? (
            <p className="mt-8 text-center text-sm text-muted-foreground">Nothing saved yet. Use Save to keep the pattern you are working on.</p>
          ) : (
            <ul className="space-y-2">
              {saved.map((item) => (
                <li key={item.id} className="rounded-xl border bg-card p-3">
                  <div className="flex items-center gap-2">
                    <input
                      dir="auto"
                      defaultValue={item.name}
                      aria-label="Name"
                      maxLength={80}
                      onBlur={(e) => {
                        const next = e.target.value.trim();
                        if (next && next !== item.name) lab.renameSaved(item.id, next);
                        else e.target.value = item.name;
                      }}
                      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                      className="min-w-0 flex-1 rounded bg-transparent px-1 py-0.5 text-sm font-semibold outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-3 focus-visible:ring-ring/40"
                    />
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("Delete {name}", { name: item.name })}
                      onClick={() => {
                        lab.removeSaved(item.id);
                        toast.success(<span translate="no">{t("Deleted “{name}”", { name: item.name })}</span>);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                  <div dir="ltr" className="mt-1.5 max-h-[4.75rem] overflow-hidden rounded-lg bg-muted/60 px-2 py-1.5 text-[12.5px] break-all">
                    <PatternCode pattern={item.state.pattern} flags={item.state.flags} />
                    <span className="font-mono text-brand-ink"> /{item.state.flags}</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {item.savedAt > 0 ? new Date(item.savedAt).toLocaleDateString(lang, { year: "numeric", month: "short", day: "numeric" }) : ""}
                      {item.state.tests.length > 0 && <span translate="no"> · {plural(item.state.tests.length, "{count} test", "{count} tests")}</span>}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        lab.load(item.state);
                        setOpen(false);
                        toast.success(<span translate="no">{t("Loaded “{name}”", { name: item.name })}</span>);
                      }}
                    >
                      Load
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function LibrarySheet() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="sm">
          <BookOpen /> Library
        </Button>
      </SheetTrigger>
      <SheetContent className={SHEET}>
        <SheetHeader>
          <SheetTitle>Pattern library</SheetTitle>
          <SheetDescription>Common patterns, explained. Loading one replaces the pattern, text and tests; Undo brings yours back.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-4 pb-6">
          <LibraryBrowser
            onPick={(entry) => {
              lab.loadExample(entry);
              setOpen(false);
              toast.success(`Loaded “${entry.title}”`);
            }}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}

function CheatSheet() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="sm">
          <ScrollText /> Cheat sheet
        </Button>
      </SheetTrigger>
      <SheetContent className={SHEET}>
        <SheetHeader>
          <SheetTitle>Cheat sheet</SheetTitle>
          <SheetDescription>JavaScript regular expression syntax. Insert adds the token to the end of your pattern.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-4 pb-6">
          <CheatsheetBrowser
            onInsert={(syntax) => {
              lab.edit({ pattern: lab.get().history.present.pattern + syntax });
              toast.success(`Added ${syntax} to the pattern`);
            }}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function Toolbar() {
  const history = useLab((s) => s.history);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Undo" disabled={!canUndo(history)} onClick={() => lab.undo()}>
            <Undo2 />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Undo (Ctrl+Z)</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Redo" disabled={!canRedo(history)} onClick={() => lab.redo()}>
            <Redo2 />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Redo (Ctrl+Shift+Z)</TooltipContent>
      </Tooltip>
      <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden="true" />
      <LibrarySheet />
      <CheatSheet />
      <SavedSheet />
      <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden="true" />
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          lab.load({ ...EMPTY_STATE });
          toast.success("Cleared. Undo brings it back.");
        }}
      >
        <Eraser /> Clear
      </Button>
      <span className="ms-auto flex items-center gap-1.5">
        <SaveDialog />
        <ShareDialog />
      </span>
    </div>
  );
}
