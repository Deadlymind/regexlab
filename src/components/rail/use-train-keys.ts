"use client";

import { t } from "@/i18n";
import { useCommands } from "@/kit";
import type { Player } from "./use-player";

/** Space starts and stops the train, the arrow keys move it by a step. */
export function useTrainKeys(player: Player, ready: boolean): void {
  const { shown, last, toggle, step, seek } = player;
  useCommands([
    { id: "go", title: t("Go, or pause"), group: t("Train"), keys: "space", run: toggle, when: ready },
    { id: "forward", title: t("One step on"), group: t("Train"), keys: "right", run: () => step(1), when: ready && shown < last },
    { id: "back", title: t("One step back"), group: t("Train"), keys: "left", run: () => step(-1), when: ready && shown >= 0 },
    { id: "depot", title: t("Back to the depot"), group: t("Train"), keys: "home", run: () => seek(-1), when: ready && shown >= 0 },
    { id: "end", title: t("To the end of the journey"), group: t("Train"), keys: "end", run: () => seek(last), when: ready && shown < last },
  ]);
}
