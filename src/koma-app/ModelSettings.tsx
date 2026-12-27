import { useEffect, useState } from "react";
import { RpgHexButton } from "../shared/ui/primitives/RpgHexButton";
import { surface } from "./runtime";

export function AiServiceSection() {
  const [controller] = useState(() => new AbortController());
  const [error, setError] = useState(false);
  useEffect(() => () => controller.abort(), [controller]);
  // Stage 0.5 routes ui.inspector.configure through the inspector capability.
  const enabled = surface.capabilities.inspector;
  return <section className="settings-section">
    <h2>模型设置</h2>
    <p>在 Koma Stage 统一管理供应商和角色模型。固定剧情和战斗可以直接游玩。</p>
    <RpgHexButton disabled={!enabled} onClick={() => {
      setError(false);
      void surface.openModelSettings(controller.signal).catch(() => setError(true));
    }}>打开 Koma Stage 模型中心</RpgHexButton>
    {!enabled && <p>当前宿主未开放模型设置。</p>}
    {error && <p role="alert">打开失败，请重试。</p>}
  </section>;
}
