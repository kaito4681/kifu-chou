import { useEffect, useRef, useState } from "react";
import { PauseIcon, PlayIcon } from "../icons";
import { roundIconButton } from "../ui";
import { DEMO_SCENES, DEMO_SECONDS, sceneAt, sceneLength, sceneProgress } from "./demoScenes";

/**
 * iPhone で保存して解析するまでの動画（public/howto/、作り方は tools/howto-video/）を、スマホの枠に入れて出す。
 * 枠の下に、いま流れている場面の説明を出す。説明は 6 つとも重ねて置き、見た目だけを切り替えるので、
 * 読み上げでは動画を見なくても 1 から 6 まで順に読める。
 */
export function Demo() {
  const video = useRef<HTMLVideoElement>(null);
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  /** 利用者が自分で止めたか。止めたあとは、画面に入っても勝手に再生しない */
  const stopped = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [scene, setScene] = useState(0);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let frame = 0;
    const paint = () => {
      const time = v.currentTime;
      setScene(sceneAt(time));
      bars.current.forEach((bar, i) => {
        if (bar) bar.style.scale = `${sceneProgress(i, time)} 1`;
      });
    };
    const tick = () => {
      paint();
      frame = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      setPlaying(true);
      cancelAnimationFrame(frame);
      tick();
    };
    const onPause = () => {
      setPlaying(false);
      cancelAnimationFrame(frame);
      paint();
    };
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    v.addEventListener("seeked", paint);

    // 動きを減らす設定のときは勝手に再生せず、押したときに 1 回だけ流す
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    v.loop = !reduced;
    // 画面に入ったら再生し、外れたら止める（見えないところで流し続けない）
    const observer = reduced
      ? null
      : new IntersectionObserver(
          ([entry]) => {
            if (!entry?.isIntersecting) v.pause();
            else if (!stopped.current) void v.play().catch(() => {});
          },
          { threshold: 0.25 },
        );
    observer?.observe(v);

    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("seeked", paint);
    };
  }, []);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    stopped.current = !v.paused;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  };

  return (
    <div
      role="group"
      aria-label="iPhone で棋譜を保存して解析するまでの動画"
      className="grid w-full justify-items-center gap-4"
    >
      {/* スマホの枠。動画の画面は暗いので、枠はライトでもダークでも黒にする */}
      <div className="relative w-[min(15rem,68vw)] rounded-[2.3rem] bg-[#15100c] p-[7px] shadow-pop ring-1 ring-line-strong md:w-[17rem]">
        {/* 押して止められるのは下のボタンと同じ。キーボードと読み上げでは下のボタンを使う */}
        <video
          ref={video}
          className="block aspect-[600/1304] w-full cursor-pointer rounded-[1.9rem] bg-[#15100c]"
          src="/howto/howto.mp4"
          poster="/howto/howto-poster.webp"
          width={600}
          height={1304}
          muted
          playsInline
          preload="metadata"
          aria-label={`iPhone で棋譜を保存して解析するまでの動画（音なし、${DEMO_SECONDS} 秒）`}
          onClick={toggle}
        />
        {!playing && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 grid size-16 -translate-1/2 place-items-center rounded-full bg-primary pl-1 text-on-primary shadow-pop"
          >
            <PlayIcon size={30} />
          </span>
        )}
      </div>

      <div className="w-full max-w-[22rem] card px-4 pt-3 pb-3.5 text-left">
        {/* 場面ごとの進み具合。長さに合わせた幅にする */}
        <div aria-hidden="true" className="flex gap-1">
          {DEMO_SCENES.map((s, i) => (
            <span
              key={s.title}
              className="h-1 overflow-hidden rounded-full bg-line-strong/70"
              style={{ flexGrow: sceneLength(i) }}
            >
              <span
                ref={(el) => {
                  bars.current[i] = el;
                }}
                className="block h-full origin-left scale-x-0 rounded-full bg-primary"
              />
            </span>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-primary font-heading text-[1.05rem] font-black text-on-primary"
          >
            {scene + 1}
          </span>
          {/* list-style: none だと Safari の VoiceOver がリストとして読まないので、役割を明示する */}
          <ol role="list" className="grid min-w-0 flex-1">
            {DEMO_SCENES.map((s, i) => (
              <li
                key={s.title}
                className={`col-start-1 row-start-1 self-center transition-opacity duration-200 ${
                  i === scene ? "" : "opacity-0"
                }`}
              >
                <span className="sr-only">{i + 1}. </span>
                <span className="block font-heading leading-snug font-black">{s.title}</span>
                <span className="block text-[0.82rem] leading-snug [word-break:auto-phrase] text-ink-soft">
                  {s.body}
                </span>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className={roundIconButton}
            aria-label={playing ? "動画を止める" : "動画を再生する"}
            onClick={toggle}
          >
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>
        </div>
      </div>
      <p className="-mt-1 text-[0.8rem] text-ink-soft">
        iPhone での実際の画面です（{DEMO_SECONDS} 秒、音は出ません）。
      </p>
    </div>
  );
}
