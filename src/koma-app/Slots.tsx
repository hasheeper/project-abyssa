import { useEffect, useRef, useState, type ComponentProps, type CSSProperties } from "react";
import type { SaveSlotsPanel as BrowserPanel } from "../game-client/SaveSlotsPanel";
import type { PlayerSaveListEntry } from "../game-runtime/player-runtime";
import type { SaveSlotIndex } from "../game-runtime/save-slots";
import { SystemPanel } from "../shared/ui/patterns/SystemPanel";
import { SystemTabs } from "../shared/ui/patterns/SystemTabs";
import { RpgHexButton } from "../shared/ui/primitives/RpgHexButton";
import { SaveSlotGrid, slotNumber } from "../game-client/SaveSlotGrid";
import { useSaveSlotMotion } from "../game-client/useSaveSlotMotion";
import { slotTiming } from "../game-client/save-slots-motion";
import { SAVE_SLOT_COLUMNS, SAVE_SLOTS_PER_PAGE } from "../game-client/save-slots-layout";
import { SystemSceneHeading } from "../game-client/SystemSceneFrame";
import { surface } from "./runtime";
import "../game-client/save-slots.css";

type Folio = Awaited<ReturnType<typeof surface.hostedFolio>>;
type Ready = Extract<PlayerSaveListEntry, {status: "ready"}>;
type Summary = Pick<Ready, "clock" | "presentation"> & Pick<Ready["summary"], "head" | "contentRef">;
const count = 32;
const pages = Array.from({length: count / SAVE_SLOTS_PER_PAGE}, (_, i) => {
  const start = i * SAVE_SLOTS_PER_PAGE, end = start + SAVE_SLOTS_PER_PAGE;
  return {id: String(i), label: `${slotNumber(start)}—${slotNumber(end - 1)}`,
    accessibleLabel: `第 ${i + 1} 页，槽位 ${start + 1} 至 ${end}`};
});

function project(folio: Folio | null) {
  const index: SaveSlotIndex = {version: 1, revision: 0, slots: Array(count).fill(null)};
  const saves: Ready[] = [];
  for (const {id, summary, savedAt} of folio?.slots ?? []) {
    // Multiple slots can point to different checkpoints of the same D5 save.
    const data = summary.meta as Summary | undefined;
    index.slots[Number(id) - 1] = {saveId: id, epoch: data?.head.epoch ?? "", savedAt: new Date(savedAt).toISOString()};
    if (data) saves.push({status: "ready", saveId: id, clock: data.clock, presentation: data.presentation,
      summary: {head: data.head, contentRef: data.contentRef, activeExpeditionId: null}});
  }
  return { index, saves };
}

export function SaveSlotsPanel(props: ComponentProps<typeof BrowserPanel>) {
  const [folio, setFolio] = useState<Folio | null>(null);
  const [message, setMessage] = useState("");
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState<"save" | "delete" | "load" | null>(null);
  const panel = useRef<HTMLElement>(null);
  const lock = useRef(false);
  const {mode, onBusyChange} = props;
  const page = Math.floor(selected / SAVE_SLOTS_PER_PAGE);
  const ready = !!folio || !!message;
  const motion = useSaveSlotMotion(panel, page, ready, props.sceneMotion, folio?.slots.map(s => s.version).join(",") ?? "");
  const {index, saves} = project(folio);
  const slot = folio?.slots.find(s => Number(s.id) === selected + 1);
  const blocked = busy || motion.changing || !folio;
  useEffect(() => { onBusyChange(busy); }, [busy, onBusyChange]);
  useEffect(() => { setNote(slot?.note ?? ""); }, [selected, slot]);
  useEffect(() => {
    let active = true;
    surface.hostedFolio("list").then(data => { if (active) setFolio(data); })
      .catch(() => { if (active) setMessage("存档暂时不可用"); });
    return () => { active = false; };
  }, []);
  function select(position: number) {
    setSelected(position);
    setMessage("");
    setConfirm(null);
  }
  async function run(action: "save" | "load" | "delete" | "note" | "list", fork = false) {
    if (lock.current || (blocked && action !== "list")) return;
    if (action === "save" && (props.mode !== "save" || !props.ready ||
        props.attempt.source.head.revision !== surface.view.record?.head.revision)) return;
    if (action === "load" && !slot?.summary.meta) return;
    if ((action === "save" && slot || action === "delete" || action === "load" && !fork) && confirm !== action) {
      setConfirm(action);
      setMessage(action === "save" ? "再次点击以覆盖存档" : action === "delete" ? "确认删除所选存档？" : "再次点击以回到原分支的存档位置");
      return;
    }
    lock.current = true;
    setBusy(true);
    setConfirm(null);
    try {
      const data = action === "list" ? await surface.hostedFolio("list")
        : await surface.hostedFolio(action, String(selected + 1), slot?.version ?? null,
          action === "note" ? note : undefined, fork);
      setFolio(data);
      setMessage({save: "已保存", load: "已读取", note: "注记已更新", delete: "已删除", list: ""}[action]);
      if (action === "load") props.onClose();
    } catch {
      setFolio(null);
      setMessage("操作未确认，请刷新存档后核对。");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const description = mode === "save" ? "保存档案" : "读取档案";
  const activate = () => void run(mode, mode === "load");
  return <SystemPanel ref={panel} className={`save-slots${props.fullScene ? " system-scene__layout" : ""}`} description={description}
    heading={props.fullScene ? <SystemSceneHeading label={mode.toUpperCase()} description={description}/> : undefined}
    data-slot-motion={!!props.sceneMotion || undefined} data-slot-reduced={motion.skip || undefined} data-slot-page-phase={motion.phase}
    data-slot-waiting={!ready || undefined} data-slot-exiting={props.sceneMotion?.exiting || undefined}
    style={{ "--slot-columns": SAVE_SLOT_COLUMNS, "--slot-select-ms": `${slotTiming.selectMs}ms`, "--slot-selected-scale": slotTiming.selectScale } as CSSProperties}
    tabs={<div className="abyssa-system-toolbar">
      <SystemTabs pages label="存档分页" disabled={blocked} selected={String(page)} items={pages}
        onChange={value => select(Number(value) * SAVE_SLOTS_PER_PAGE + selected % SAVE_SLOTS_PER_PAGE)}/>
      {slot && <div className="abyssa-system-toolbar__actions">
        <input aria-label="存档注记" maxLength={28} placeholder="存档注记" value={note} disabled={blocked} onChange={e => setNote(e.target.value)}/>
        <RpgHexButton size="sm" disabled={blocked || note === slot.note} onClick={() => void run("note")}>保存注记</RpgHexButton>
      </div>}
    </div>}
    footer={<div className="save-slots__footer-actions">
      <div className="save-slots__feedback" role="status">{message || slot?.branchName}</div>
      {!folio && message && <RpgHexButton size="sm" onClick={() => void run("list")}>刷新存档</RpgHexButton>}
      {confirm === "delete" && <RpgHexButton size="sm" disabled={blocked} onClick={() => void run("delete")}>确认删除</RpgHexButton>}
      <RpgHexButton size="sm" disabled={busy} onClick={props.onClose} aria-label={props.returnLabel ?? "返回主菜单"}>返回</RpgHexButton>
      {mode === "load" && <RpgHexButton size="sm" disabled={blocked || !slot?.summary.meta} onClick={() => void run("load")}>原地读取</RpgHexButton>}
      <RpgHexButton size="sm" disabled={blocked || (props.mode === "load" ? !slot?.summary.meta : !props.ready)} onClick={activate}>
        {mode === "load" ? "分叉读取" : "保存"} {slotNumber(selected)}
      </RpgHexButton>
    </div>}>
    <SaveSlotGrid index={index} saves={saves} selected={selected} onSelect={select} loading={!ready}
      page={motion.page} changing={motion.changing} disabled={blocked} onActivate={activate}
      onDelete={position => {select(position); setConfirm("delete"); setMessage("确认删除槽位 " + slotNumber(position) + "？");}}/>
  </SystemPanel>;
}
