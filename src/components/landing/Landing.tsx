import { Link } from "@void/react";
import type { ReactNode } from "react";
import { signInWithGoogle } from "../../auth/client";
import { SHORTCUT_MIN_IOS, SHORTCUT_NAME } from "../../shortcut/config";
import { AppIcon } from "../AppIcon";
import { button, notice, primaryButton } from "../ui";
import { BoardMock, GraphMock, ListMock, ShortcutMock } from "./Mocks";

/**
 * ログインしていないときのトップページ。棋譜帳でできることを見せて、ログインへ案内する。
 */
export function Landing({
  loginError,
  loggedOut,
}: {
  loginError: string | null;
  loggedOut: boolean;
}) {
  return (
    <div className="pb-4">
      {/* お知らせはどの region にも入れず、背景だけをヒーローと共有して途中で切れないようにする */}
      <div className="bg-[radial-gradient(ellipse_at_70%_0%,var(--color-tint),transparent_70%)]">
        <LandingNotice loginError={loginError} loggedOut={loggedOut} />
        <Hero />
      </div>
      <Demo />
      <Features />
      <Steps />
      <Notes />
      <Closing />
    </div>
  );
}

/** ログインに失敗したときと、ログアウトしたときのお知らせ */
function LandingNotice({
  loginError,
  loggedOut,
}: {
  loginError: string | null;
  loggedOut: boolean;
}) {
  if (!loginError && !loggedOut) return null;
  return (
    <div className="container-page max-w-205 pt-6">
      {loginError ? (
        <p
          role="alert"
          className={`px-4 py-3 text-center font-extrabold text-primary-ink ${notice.error}`}
        >
          {loginError}
        </p>
      ) : (
        <p
          role="status"
          className={`px-4 py-3 text-center font-extrabold text-ink-soft ${notice.info}`}
        >
          ログアウトしました。
        </p>
      )}
    </div>
  );
}

function LoginButton() {
  return (
    <button type="button" className={primaryButton} onClick={() => void signInWithGoogle()}>
      Google でログイン
    </button>
  );
}

/** ログインと使い方への案内。ヒーローと最後の呼びかけで同じものを出す */
function CtaButtons({ className }: { className: string }) {
  return (
    <div className={`flex flex-wrap items-center justify-center gap-3 ${className}`}>
      <LoginButton />
      <Link href="/usage" className={button("secondary")}>
        使い方を見る
      </Link>
    </div>
  );
}

/** 跳ねるアプリのアイコンと、その影 */
function JumpingIcon({ size }: { size: number }) {
  return (
    <div className="grid justify-items-center" aria-hidden="true">
      <AppIcon
        size={size}
        decorative
        className="relative z-1 origin-[47%_97%] motion-safe:animate-jump"
      />
      <div
        className="-mt-3 h-5 -translate-x-1.5 rounded-[50%] bg-[radial-gradient(closest-side,var(--color-ground-shadow)_40%,transparent)] motion-safe:animate-jump-shadow"
        style={{ width: size * 0.75 }}
      />
    </div>
  );
}

function Hero() {
  return (
    <section aria-labelledby="hero-title">
      <div className="container-page grid items-center gap-8 pt-10 pb-12 md:grid-cols-[1.15fr_1fr] md:pt-16 md:pb-20">
        <div className="grid justify-items-center gap-4 text-center md:justify-items-start md:text-left">
          <div className="pt-6 md:hidden">
            <JumpingIcon size={120} />
          </div>
          <p className="rounded-full bg-primary-soft px-3 py-0.5 font-heading text-[0.85rem] font-black tracking-wider text-primary-ink">
            将棋ウォーズの棋譜を残すアプリ
          </p>
          <h1 id="hero-title" className="text-[clamp(1.7rem,1.1rem+2.6vw,2.7rem)] font-black">
            指した対局を、
            <wbr />
            あとから見返そう。
          </h1>
          <p className="max-w-[30em] [word-break:auto-phrase] text-ink-soft">
            棋譜帳は、将棋ウォーズの棋譜を保存して、一覧で探し、盤で見返すためのアプリです。どこで悪くなったかも、ブラウザの中で解析できます。
          </p>
          <CtaButtons className="mt-2 md:justify-start" />
          <p className="text-[0.85rem] text-ink-soft">
            無料です。保存した棋譜は、ほかの利用者には見えません。
          </p>
        </div>
        <div className="grid justify-items-center gap-6 max-md:hidden">
          <div className="relative pt-14">
            <p
              aria-hidden="true"
              className="absolute top-0 -right-6 rounded-2xl rounded-bl-sm border border-line bg-surface px-3 py-1 font-heading font-black shadow-card"
            >
              保存したよ！
            </p>
            <JumpingIcon size={200} />
          </div>
        </div>
      </div>
    </section>
  );
}

/** 動画の各場面（動画の上の帯に出す文言と同じ。動画を見られない人にも流れが分かるよう、文字でも並べる） */
const DEMO_STEPS = [
  "将棋ウォーズの棋譜解析で、コピーのボタンを押す",
  "背面タップ（トリプルタップ）で、ショートカット「棋譜帳に送る」を動かす",
  "「保存しました」と出たら、「ページを開く」で棋譜帳を開く",
  "保存した対局が、棋譜帳ですぐに開く",
  "「解析する」で、評価値のグラフと悪手・疑問手が出る",
  "最善手の読み筋を、盤で 1 手ずつ動かせる",
] as const;

/** 実際に iPhone で保存して解析するまでの動画（public/howto/、作り方は tools/howto-video/） */
function Demo() {
  return (
    <section aria-labelledby="demo-title" className="pb-14 md:pb-20">
      <div className="container-page max-w-240">
        <SectionHeading id="demo-title" kicker="使っているところ">
          コピーして、背面タップで保存
        </SectionHeading>
        <div className="mt-8 grid items-center gap-8 md:mt-10 md:grid-cols-[auto_1fr] md:gap-12">
          <video
            className="mx-auto w-full max-w-[17rem] rounded-[1.6rem] border-4 border-ink/85 bg-ink shadow-card"
            src="/howto/howto.mp4"
            poster="/howto/howto-poster.webp"
            width={600}
            height={1304}
            autoPlay
            muted
            loop
            playsInline
            controls
            preload="metadata"
            aria-label="iPhone で棋譜を保存して解析するまでの動画（音なし、18 秒）"
          />
          {/* list-style: none だと Safari の VoiceOver がリストとして読まないので、役割を明示する */}
          <ol role="list" className="grid gap-3">
            {DEMO_STEPS.map((step, i) => (
              <li key={step} className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="grid size-7 shrink-0 place-items-center rounded-full bg-primary font-heading text-[0.9rem] font-black text-on-primary"
                >
                  {i + 1}
                </span>
                <span className="pt-0.5 [word-break:auto-phrase]">
                  <span className="sr-only">{i + 1}. </span>
                  {step}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

type Feature = {
  kicker: string;
  title: string;
  body: ReactNode;
  points: readonly ReactNode[];
  visual: ReactNode;
};

const FEATURES: readonly Feature[] = [
  {
    kicker: "保存",
    title: "コピーした棋譜を、そのまま保存",
    body: "将棋ウォーズの棋譜解析で棋譜（KIF）をコピーして、棋譜帳に保存します。",
    points: [
      <>
        iPhone なら、ショートカット「{SHORTCUT_NAME}
        」を一度設定すると、背面タップ（トリプルタップ）だけで保存できます。
      </>,
      <>棋譜一覧の「クリップボードから読み込む」でも保存できます。</>,
    ],
    visual: <ShortcutMock />,
  },
  {
    kicker: "一覧",
    title: "あの一局が、すぐ見つかる",
    body: "保存した対局は、新しい順に並びます。持ち時間・結果・手番・相手・期間で絞り込めます。",
    points: [
      <>マイページで自分の名前を登録すると、勝ち負けと勝率が出ます。</>,
      <>対局のページから、KIF・CSA でダウンロードできます。</>,
    ],
    visual: <ListMock />,
  },
  {
    kicker: "解析",
    title: "どこで悪くなったか、グラフで分かる",
    body: "将棋エンジン（やねうら王）が、あなたのブラウザの中で対局を読みます。",
    points: [
      <>評価値のグラフに、悪手・疑問手の印を付けます。</>,
      <>その局面の最善手と読み筋が分かります。</>,
    ],
    visual: <GraphMock />,
  },
  {
    kicker: "盤",
    title: "気になる局面は、盤で指してみる",
    body: "対局を 1 手ずつ再生できます。駒を動かすと、その局面から分岐を指せます。",
    points: [
      <>エンジンの読み筋を、盤に並べて 1 手ずつ見られます。</>,
      <>盤面を編集して、好きな局面を作れます。</>,
    ],
    visual: <BoardMock />,
  },
];

function SectionHeading({
  id,
  kicker,
  children,
}: {
  id: string;
  kicker: string;
  children: ReactNode;
}) {
  return (
    <div className="text-center">
      <p className="font-heading text-[0.85rem] font-black tracking-widest text-primary-ink">
        {kicker}
      </p>
      <h2 id={id} className="mt-1 text-[clamp(1.35rem,1rem+1.6vw,1.9rem)] font-black">
        {children}
      </h2>
    </div>
  );
}

function Features() {
  return (
    <section
      aria-labelledby="features-title"
      className="border-y border-line bg-tint/60 py-14 md:py-20"
    >
      <div className="container-page max-w-240">
        <SectionHeading id="features-title" kicker="できること">
          保存して、探して、見返す
        </SectionHeading>
        <div className="mt-10 grid gap-14 md:mt-14 md:gap-20">
          {FEATURES.map((f, i) => (
            <article
              key={f.kicker}
              className="grid items-center gap-6 md:grid-cols-2 md:gap-12"
              aria-labelledby={`feature-${i}`}
            >
              <div className={i % 2 === 1 ? "md:order-2" : ""}>
                <p className="inline-block rounded-full bg-primary-soft px-2.5 py-0.5 font-heading text-[0.8rem] font-black text-primary-ink">
                  {f.kicker}
                </p>
                <h3
                  id={`feature-${i}`}
                  className="mt-2 text-[clamp(1.15rem,1rem+0.8vw,1.45rem)] font-black"
                >
                  {f.title}
                </h3>
                <p className="mt-2 [word-break:auto-phrase]">{f.body}</p>
                <ul className="mt-3 grid gap-1.5 text-[0.92rem] [word-break:auto-phrase] text-ink-soft">
                  {f.points.map((point, j) => (
                    <li key={j} className="flex gap-2">
                      <span
                        aria-hidden="true"
                        className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-primary"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="grid justify-items-center">{f.visual}</div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

const STEPS = [
  {
    title: "Google でログイン",
    body: "Google のアカウントで始められます。",
  },
  {
    title: "棋譜を保存する",
    body: "棋譜をコピーして、「クリップボードから読み込む」で保存します。iPhone はショートカットを設定すると、もっと手軽です。",
  },
  {
    title: "見返す・解析する",
    body: "一覧から対局を開くと、盤で再生したり解析したりできます。",
  },
] as const;

function Steps() {
  return (
    <section aria-labelledby="steps-title" className="py-14 md:py-20">
      <div className="container-page max-w-240">
        <SectionHeading id="steps-title" kicker="はじめかた">
          3 ステップで始められます
        </SectionHeading>
        {/* list-style: none だと Safari の VoiceOver がリストとして読まないので、役割を明示する */}
        <ol role="list" className="mt-8 grid gap-4 md:mt-10 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="card px-5 py-5">
              <span
                aria-hidden="true"
                className="grid size-9 place-items-center rounded-full bg-primary font-heading text-[1.05rem] font-black text-on-primary"
              >
                {i + 1}
              </span>
              {/* 見た目の番号は aria-hidden なので、見出しで移動しても何番目か分かるよう読み上げ用に入れる */}
              <h3 className="mt-3 text-[1.05rem] font-black">
                <span className="sr-only">{i + 1}. </span>
                {s.title}
              </h3>
              <p className="mt-1 text-[0.92rem] [word-break:auto-phrase] text-ink-soft">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Notes() {
  return (
    <section aria-labelledby="notes-title" className="pb-14 md:pb-20">
      <div className="container-page max-w-240">
        <SectionHeading id="notes-title" kicker="安心して使えるように">
          よくある質問
        </SectionHeading>
        <dl className="mt-8 grid gap-4 md:mt-10 md:grid-cols-2">
          <Note term="お金はかかりますか？">かかりません。無料で使えます。</Note>
          <Note term="保存した棋譜は、ほかの人に見られますか？">
            見られません。保存した棋譜は、ほかの利用者には見えません。
          </Note>
          <Note term="解析は、どこで動いていますか？">
            あなたのブラウザの中です。エンジンはサーバーでは動かさず、解析の結果もサーバーに送りません。初めて解析するときは、エンジンを約
            6MB 読み込みます。エンジン（やねうら王）は GPL-3.0 です（
            <Link
              href="/licenses"
              className="font-extrabold text-primary-ink underline underline-offset-4"
            >
              ライセンス
            </Link>
            ）。
          </Note>
          <Note term="ショートカットは、どの iPhone で使えますか？">
            iOS {SHORTCUT_MIN_IOS} 以上で使えます。
          </Note>
          <Note term="PC や Android でも使えますか？">
            使えます。ブラウザで開いて、棋譜一覧の「クリップボードから読み込む」で保存できます。読み込めないときは、貼り付ける欄が出ます。
          </Note>
          <Note term="将棋ウォーズのアカウントはいりますか？">
            いりません。将棋ウォーズにログインしたり、つないだりはしません。将棋ウォーズから棋譜帳に入るのは、あなたがコピーした棋譜だけです。
          </Note>
        </dl>
      </div>
    </section>
  );
}

function Note({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="card px-5 py-4">
      <dt className="font-heading font-black">{term}</dt>
      <dd className="mt-1 text-[0.92rem] [word-break:auto-phrase] text-ink-soft">{children}</dd>
    </div>
  );
}

function Closing() {
  return (
    <section aria-labelledby="closing-title" className="container-page max-w-240">
      <div className="grid justify-items-center gap-4 card bg-[radial-gradient(circle_at_50%_0%,var(--color-tint),transparent_70%)] px-6 pt-8 pb-10 text-center">
        <AppIcon size={88} decorative className="origin-[47%_97%] motion-safe:hover:animate-hop" />
        <h2 id="closing-title" className="text-[clamp(1.3rem,1rem+1.4vw,1.8rem)] font-black">
          次の一局から、残してみよう
        </h2>
        <p className="[word-break:auto-phrase] text-ink-soft">
          ログインしたら、棋譜をコピーして保存してみてください。
        </p>
        <CtaButtons className="mt-1" />
      </div>
    </section>
  );
}
