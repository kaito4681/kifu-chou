import {
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { parseDropTarget, type DropTarget, type PieceLook } from "./types";

/** 押してからこれだけ動いたら、ドラッグとみなす（px）。それより小さければタップ */
const DRAG_THRESHOLD = 6;

type Pending<S> = {
  source: S;
  look: PieceLook;
  pointerId: number;
  startX: number;
  startY: number;
  /** 駒の大きさ（つかんだ駒と同じ大きさで指に付いてくる） */
  size: number;
  dragging: boolean;
};

type Ghost = { look: PieceLook; x: number; y: number; size: number };

function dropTargetAt(x: number, y: number): DropTarget | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]");
  return parseDropTarget(el?.dataset.drop);
}

/**
 * 駒をドラッグで動かす（マウスでも指でも動く Pointer Events）。
 * 少しでも動かせばドラッグ、動かさなければいつものクリック（タップ）として扱う。
 * ドラッグしたあとのクリックは捨てる（consumeClick）。
 */
export function usePieceDrag<S>({
  onStart,
  onDrop,
}: {
  /** ドラッグを始めたとき（つかんだ駒を選ぶのに使う） */
  onStart: (source: S) => void;
  /** 落としたとき。盤や持ち駒の外なら target は null */
  onDrop: (source: S, target: DropTarget | null) => void;
}) {
  const pending = useRef<Pending<S> | null>(null);
  const suppressClick = useRef(false);
  const [ghost, setGhost] = useState<Ghost | null>(null);

  const end = () => {
    pending.current = null;
    setGhost(null);
  };

  /** つかめる駒に付ける。つかめないとき（enabled が false）は何もしない */
  const handlers = (source: S, look: PieceLook, enabled: boolean) =>
    enabled
      ? {
          onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
            // 主のボタン（左クリック・指・ペン）だけ
            if (e.button !== 0 || pending.current) return;
            const rect = e.currentTarget.getBoundingClientRect();
            pending.current = {
              source,
              look,
              pointerId: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
              size: Math.max(28, Math.min(rect.width, rect.height) * 1.15),
              dragging: false,
            };
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // 捕まえられなくても、押した要素の中では動く
            }
          },
          onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
            const p = pending.current;
            if (!p || p.pointerId !== e.pointerId) return;
            if (!p.dragging) {
              if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < DRAG_THRESHOLD) return;
              p.dragging = true;
              onStart(p.source);
            }
            e.preventDefault();
            setGhost({ look: p.look, x: e.clientX, y: e.clientY, size: p.size });
          },
          onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
            const p = pending.current;
            if (!p || p.pointerId !== e.pointerId) return;
            if (p.dragging) {
              suppressClick.current = true;
              // クリックが来ない環境でも、次の操作を捨てないよう少しあとで戻す
              setTimeout(() => (suppressClick.current = false), 0);
              onDrop(p.source, dropTargetAt(e.clientX, e.clientY));
            }
            end();
          },
          onPointerCancel: end,
          // 指を離す前に捕まえが外れたら（つかんだ駒が消えたときなど）、落とさずにやめる。
          // 指を離したときは onPointerUp で先に片付けるので、ここでは何もしない
          onLostPointerCapture: (e: ReactPointerEvent<HTMLElement>) => {
            if (pending.current?.pointerId === e.pointerId) end();
          },
        }
      : {};

  /** クリックを処理してよいか（ドラッグの直後なら false） */
  const consumeClick = (): boolean => {
    if (!suppressClick.current) return true;
    suppressClick.current = false;
    return false;
  };

  const ghostNode: ReactNode =
    ghost && typeof document !== "undefined"
      ? createPortal(
          <span
            aria-hidden="true"
            className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-[70%] drop-shadow-[0_6px_10px_rgb(0_0_0/0.35)]"
            style={{ left: ghost.x, top: ghost.y, width: ghost.size, height: ghost.size * 1.1 }}
          >
            <span
              className={`koma size-full text-[length:var(--ghost-font)] ${ghost.look.upsideDown ? "rotate-180" : ""} ${ghost.look.promoted ? "text-koma-red" : ""}`}
              style={{ "--ghost-font": `${ghost.size * 0.55}px` } as CSSProperties}
            >
              <span className="pt-[10%]">{ghost.look.label}</span>
            </span>
          </span>,
          document.body,
        )
      : null;

  return { handlers, consumeClick, ghost: ghostNode, dragging: ghost !== null };
}
