import { useEffect, useState } from "react";
import { SaveSlotsScene } from "../game-client/SaveSlotsScene";
import { routeHref } from "../shared/routing/location";
import { surface } from "./runtime";

export function useTitleArchive(navigate: (href: string) => void) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const record = surface.view.record;
  async function newGame(startAt: string, playerName: string) {
    setBusy(true);
    try {
      const { result } = await surface.command("start", {startAt, playerName});
      if (!result || typeof result !== "object" || !("ok" in result) || !result.ok) throw Error();
      // The new identity arrives through the same replace handler as a fork.
    } catch {
      setMessage("旅程创建失败，请检查姓名后重试。");
      setBusy(false);
    }
  }
  return {
    open, setOpen, busy, message, newGame,
    saves: record ? [{status: "ready", saveId: record.head.saveId}] : [],
    archivedIds: new Set<string>(), pendingNewGame: null,
    continueGame: () => navigate(routeHref(surface.view.route)),
  };
}
export function TitleArchive({archive, onPresentChange}: {
  archive: ReturnType<typeof useTitleArchive>; onPresentChange: (present: boolean) => void;
}) {
  useEffect(() => { if (archive.open) onPresentChange(true); }, [archive.open, onPresentChange]);
  return <SaveSlotsScene mode="load" open={archive.open} onClose={() => archive.setOpen(false)}
    navigate={() => {}} onExited={() => onPresentChange(false)}/>;
}
