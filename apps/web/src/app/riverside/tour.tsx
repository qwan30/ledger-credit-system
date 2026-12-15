"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon, Logo } from "./icons";
import { Stage } from "./stage";
import {
  bills,
  committed,
  extra,
  forecast,
  money,
  options,
  places,
  reserve,
  wallet,
  type Stop,
} from "./story";
import s from "./tour.module.css";

const subscribe = () => () => {};
const nextLabels = ["Đến công viên", "Đến chợ", "Đến bến xe", "Chơi lại"];
const titles = [
  "Trước ngày lên đường",
  "Góp bao nhiêu?",
  "Một khoản phát sinh",
  "Sẵn sàng lên đường?",
];

function Row({ label, value }: { label: string; value: number }) {
  return (
    <div className={s.row}>
      <span>{label}</span>
      <strong>{money(value)}</strong>
    </div>
  );
}

export function Tour() {
  const [stop, setStop] = useState<Stop | null>(null);
  const [last, setLast] = useState<Stop>(0);
  const [choice, setChoice] = useState(1);
  const [unexpected, setUnexpected] = useState(false);
  const [view, setView] = useState<"illustration" | "3d" | "failed">("illustration");
  const spatial = view === "3d";
  const [sound, setSound] = useState(false);
  const [full, setFull] = useState(false);
  const [denied, setDenied] = useState(false);
  const canExpand = useSyncExternalStore(
    subscribe,
    () => document.fullscreenEnabled,
    () => false,
  );
  const [help, setHelp] = useState(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const tour = useRef<HTMLElement>(null);
  const { amount, balance, gap, shortfall } = forecast(choice, unexpected);

  useEffect(() => {
    const update = () => setFull(document.fullscreenElement === tour.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  function chime(enabled = sound) {
    if (enabled && audio.current) {
      audio.current.volume = 0.28;
      audio.current.currentTime = 0;
      void audio.current.play().catch(() => setSound(false));
    }
  }

  function visit(target: Stop | null) {
    if (view === "failed") setView("illustration");
    chime();
    setStop(target);
    if (target !== null) setLast(target);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }

  function advance() {
    if (stop === 3) {
      setUnexpected(false);
      setChoice(1);
      setLast(0);
      setView("illustration");
      visit(null);
    } else {
      visit(stop === null ? last : ((stop + 1) as Stop));
    }
  }

  function openDialog(instructions: boolean) {
    setHelp(instructions);
    dialog.current?.showModal();
  }

  const map = stop === null;
  return (
    <main ref={tour} className={s.root} data-map={map}>
      <audio ref={audio} src="/ledger-game/audio/sfx-queue-chime.wav" preload="none" />
      <header className={s.header}>
        {map ? (
          <div className={s.brand}>
            <Logo />
            <div>
              Riverside<small>FINTECH LAB</small>
            </div>
          </div>
        ) : (
          <button onClick={() => visit(null)}>
            <Icon name="map" />
            Bản đồ
          </button>
        )}
        <div className={s.tools}>
          {!map && (
            <button
              className={s.switchView}
              onClick={() => setView(spatial ? "illustration" : "3d")}
              aria-label={
                spatial ? "Tranh minh họa" : view === "failed" ? "Thử lại 3D" : "Chế độ 3D"
              }
            >
              <Icon name={spatial ? "photo" : "cube"} />
              {spatial ? "Tranh" : view === "failed" ? "Thử lại 3D" : "3D"}
            </button>
          )}
          <button
            aria-label="Âm thanh"
            title="Âm thanh"
            aria-pressed={sound}
            onClick={() => {
              setSound(!sound);
              chime(!sound);
            }}
          >
            <Icon name={sound ? "sound" : "silent"} />
          </button>
          <button aria-label="Hướng dẫn" title="Hướng dẫn" onClick={() => openDialog(true)}>
            <Icon name="help" />
          </button>
          {canExpand && !denied && (
            <button
              aria-label="Toàn màn hình"
              title="Toàn màn hình"
              aria-pressed={full}
              onClick={() => {
                const change = full ? document.exitFullscreen() : tour.current?.requestFullscreen();
                void change?.catch(() => setDenied(true));
              }}
            >
              <Icon name={full ? "shrink" : "fullscreen"} />
            </button>
          )}
        </div>
      </header>

      {map ? (
        <nav className={s.town} aria-label="Chọn điểm đến">
          {places.map((place, i) => (
            <button
              key={place}
              className={s.pin}
              aria-current={i === last ? "step" : undefined}
              onClick={() => visit(i as Stop)}
            >
              <b>0{i + 1}</b>
              {place}
            </button>
          ))}
        </nav>
      ) : (
        <Stage
          stop={stop}
          spatial={spatial}
          failed={view === "failed"}
          onFailure={() => setView("failed")}
          choice={choice}
          unexpected={unexpected}
        />
      )}

      <section className={s.panel} key={stop ?? "map"}>
        {map ? (
          <>
            <div className={s.kicker}>
              <Icon name="case" /> Mô phỏng · 4 điểm đến
            </div>
            <h1 ref={heading} tabIndex={-1}>
              Chuyến đi của An
            </h1>
            <p>
              An muốn đi biển cùng bạn bè. Góp bao nhiêu để vẫn giữ được <strong>500.000 ₫</strong>{" "}
              dự phòng?
            </p>
          </>
        ) : (
          <>
            <div className={s.kicker}>
              0{stop + 1} / 04 · {places[stop]}
              <button className={s.link} onClick={() => openDialog(false)}>
                <Icon name="receipt" />
                Chi tiết
              </button>
            </div>
            <h1 ref={heading} tabIndex={-1}>
              {titles[stop]}
            </h1>
            {stop === 0 && (
              <>
                <p>
                  “Nhóm vừa rủ mình đi biển. Mỗi người góp một triệu. Liệu mình có đủ tiền đến cuối
                  tháng?”
                </p>
                <div className={s.values}>
                  <Row label="Ví của An" value={wallet} />
                  <Row label="Chi phí dự kiến" value={-committed} />
                  <Row label="Cần giữ lại" value={reserve} />
                </div>
              </>
            )}
            {stop === 1 && (
              <>
                <p>
                  Chọn phần An góp cho chuyến đi. Mỗi phương án cho biết số tiền còn lại cuối tháng
                  {unexpected && ", đã trừ khoản phát sinh"}.
                </p>
                <div className={s.choices}>
                  {options.map((option, i) => (
                    <button
                      key={option.label}
                      aria-pressed={i === choice}
                      onClick={() => {
                        setChoice(i);
                        chime();
                      }}
                    >
                      <span className={s.radio}>{choice === i && <Icon name="check" />}</span>
                      <span>
                        {option.label}
                        <small>{money(option.amount)}</small>
                      </span>
                      <span>
                        Còn lại<small>{money(forecast(i, unexpected).balance)}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
            {stop === 2 && (
              <>
                <p>“Xe mình vừa hỏng trên đường đi chợ. Nếu phải trả thêm tiền sửa xe thì sao?”</p>
                <button
                  className={s.expense}
                  aria-pressed={unexpected}
                  onClick={() => {
                    setUnexpected(!unexpected);
                    chime();
                  }}
                >
                  {unexpected ? "Bỏ khoản sửa xe" : "Thêm 200.000 ₫ sửa xe"}
                  <span aria-hidden="true">{unexpected ? "−" : "+"}</span>
                </button>
              </>
            )}
            {stop === 3 && (
              <p>
                {gap
                  ? "Quỹ chuyến đi còn thiếu " + money(gap) + " từ An."
                  : "An đã dành đủ phần góp cho chuyến đi."}{" "}
                Vé xe vẫn chưa đặt.
              </p>
            )}
            {stop >= 2 && (
              <div className={s.values} aria-live="polite">
                <Row label="Dự tính góp" value={amount} />
                <Row label="Còn cuối tháng" value={balance} />
                <p className={shortfall ? s.warn : s.ok}>
                  {shortfall ? "Dự phòng thiếu " + money(shortfall) : "Đủ 500.000 ₫ dự phòng"}
                </p>
              </div>
            )}
            {stop === 3 && (
              <button className={s.link} onClick={() => visit(1)}>
                Đổi phương án
              </button>
            )}
          </>
        )}
        <div className={s.actions}>
          <button className={s.primary} onClick={advance}>
            {map ? (last ? "Tiếp tục hành trình" : "Bắt đầu hành trình") : nextLabels[stop]}
            <Icon name={stop === 3 ? "replay" : "arrow"} />
          </button>
          {map && (
            <button
              className={s.launch}
              aria-label={spatial ? "Xem tranh minh họa" : "Khám phá 3D"}
              onClick={() => {
                setView(spatial ? "illustration" : "3d");
                visit(last);
              }}
            >
              <Icon name={spatial ? "photo" : "cube"} />
              {spatial ? "Tranh" : "3D"}
            </button>
          )}
        </div>
      </section>

      <dialog className={s.dialog} ref={dialog} aria-labelledby="dialog-title">
        <div className={s.kicker}>
          Riverside · Mô phỏng
          <button aria-label="Đóng" onClick={() => dialog.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <h2 id="dialog-title">{help ? "Cách khám phá" : "Dự tính cuối tháng"}</h2>
        {help ? (
          <>
            <p>
              Đi theo hành trình từ sảnh chính hoặc chọn một điểm trên bản đồ. Mức góp ban đầu là
              500.000 ₫. Bạn có thể đổi số tiền ở công viên và thử thêm chi phí tại chợ.
            </p>
            <p>
              Trong mỗi cảnh, chọn 3D rồi kéo ngang hoặc dùng phím mũi tên để xoay góc nhìn. Chọn
              Tranh để trở về hình minh họa.
            </p>
          </>
        ) : (
          <div className={s.values}>
            <Row label="Ví ban đầu" value={wallet} />
            {bills.map(([name, cost]) => (
              <Row key={name} label={name} value={-cost} />
            ))}
            <Row label="Quỹ chuyến đi" value={-amount || 0} />
            {unexpected && <Row label="Sửa xe" value={-extra} />}
            <hr />
            <Row label="Còn cuối tháng" value={balance} />
            <Row label="Mức dự phòng" value={reserve} />
          </div>
        )}
        <p>
          Đây là tình huống giả lập. Mọi lựa chọn chỉ có hiệu lực trong lượt chơi này. Không có giao
          dịch thật.
        </p>
      </dialog>
    </main>
  );
}
