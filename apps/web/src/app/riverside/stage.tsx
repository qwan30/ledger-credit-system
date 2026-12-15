import { useEffect, useRef, useState } from "react";
import { places, type Stop } from "./story";
import s from "./tour.module.css";

export type SceneState = { stop: Stop; choice: number; unexpected: boolean };

function LiveView({ onFailure, ...props }: SceneState & { onFailure: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  const [ready, setReady] = useState(false);
  const failure = useRef(onFailure);
  useEffect(() => {
    failure.current = onFailure;
  }, [onFailure]);
  useEffect(() => {
    latest.current = props;
  }, [props]);
  useEffect(() => {
    const target = canvas.current!;
    const controller = new AbortController();
    const { signal } = controller;
    function failed() {
      if (signal.aborted) return;
      controller.abort();
      failure.current();
    }
    target.addEventListener("webglcontextlost", failed, { signal });
    import("./world")
      .then(async ({ mount }) => {
        if (signal.aborted) return;
        await mount(target, () => latest.current, signal);
        if (!signal.aborted) setReady(true);
      })
      .catch(failed);
    return () => controller.abort();
  }, []);

  return (
    <>
      <canvas
        ref={canvas}
        tabIndex={0}
        aria-label="Góc nhìn 3D. Dùng phím mũi tên để xoay."
        style={{ opacity: ready ? 1 : 0 }}
      />
      <span role="status" className={s.notice}>
        {!ready ? "Đang dựng cảnh 3D…" : "Kéo hoặc dùng phím ← → để xoay"}
      </span>
    </>
  );
}

export function Stage({
  spatial,
  failed,
  ...props
}: SceneState & { spatial: boolean; failed: boolean; onFailure: () => void }) {
  const { stop } = props;
  return (
    <div className={s.stage}>
      <div
        key={stop}
        className={s.frame}
        role="img"
        aria-label={"An tại " + places[stop]}
        style={{ backgroundPosition: (stop % 2 ? "100%" : "0%") + (stop >= 2 ? " 100%" : " 0%") }}
      />
      {failed && (
        <span role="status" className={s.notice}>
          Không tải được 3D · Đang xem tranh
        </span>
      )}
      {spatial && <LiveView {...props} />}
    </div>
  );
}
