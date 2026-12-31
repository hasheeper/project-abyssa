import { createRoot } from "react-dom/client";
import { GameShell } from "../game-shell/GameShell";
import { GameUiPreferences } from "../shared/preferences/GameUiPreferences";
import { host, transientStorage } from "../shared/host";
import { routeHref } from "../shared/routing/location";
import { DailyArrival } from "./DailyArrival";
import { connect } from "./runtime";
import "../shared/ui/styles/tokens.css";
import "../shared/ui/styles/components-core.css";
import "../shared/stage/stage.css";

const root = createRoot(document.getElementById("root")!);
async function mount() {
  const surface = await connect();
  host.readReplay = surface.readReplay;
  host.identity = () => {
    const record = surface.view.record;
    if (!record) return null;
    const { saveId, epoch } = record.head;
    const run = record.snapshot.campaign.activeRunRef;
    if (run?.kind === "memory") return { saveId, epoch, memory: { id: run.id, attempt: run.attempt } };
    const {manor} = record.snapshot.campaign;
    const returning = record.contentRef.contentVersion === 31 && manor.story?.status === "pending";
    return { saveId, epoch, expeditionId: run?.id ?? (returning ? manor.takeover?.runId : undefined) };
  };
  let generation = 0;
  function render(title = false) {
    transientStorage.clear();
    const route = title ? "title" : surface.view.route;
    history.replaceState(null, "", routeHref(route));
    root.render(<GameUiPreferences key={++generation}><DailyArrival><GameShell/></DailyArrival></GameUiPreferences>);
  }
  render(surface.entryIntent === "title");
  surface.subscribe((view, previous, continuous) => {
    if (!continuous || view.record?.head.epoch !== previous.record?.head.epoch ||
        view.record && view.chapter && !(previous.record && previous.chapter)) render();
  });
}
void mount().catch(reason => {
  console.error(reason);
  root.render(<p role="alert">无法连接 Koma Stage，请从作品大厅重新打开。</p>);
});
