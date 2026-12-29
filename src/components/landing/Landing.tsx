import { Link } from "@void/react";
import type { ReactNode } from "react";
import { signInWithGoogle } from "../../auth/client";
import { SHORTCUT_MIN_IOS, SHORTCUT_NAME } from "../../shortcut/config";
import { AppIcon } from "../AppIcon";
import { button, notice, primaryButton } from "../ui";
import { Demo } from "./Demo";
import { ListMock } from "./Mocks";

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
      <Features />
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

/** 見出しとログインの案内の横（スマホでは下）に、実際に使っているところの動画を置く */
function Hero() {
  return (
    <section aria-labelledby="hero-title">
      <div className="container-page grid items-center gap-10 pt-8 pb-12 md:grid-cols-[1.1fr_1fr] md:gap-8 md:pt-14 md:pb-20">
        <div className="grid justify-items-center gap-4 text-center md:justify-items-start md:text-left">
          <p className="rounded-full bg-primary-soft px-3 py-0.5 font-heading text-[0.85rem] font-black tracking-wider text-primary-ink">
            将棋ウォーズの棋譜を残すアプリ
          </p>
          <h1 id="hero-title" className="text-[clamp(1.7rem,1.1rem+2.6vw,2.7rem)] font-black">
            指した対局を、
            <wbr />
            あとから見返そう。
          </h1>
          <p className="max-w-[30em] [word-break:auto-phrase] text-ink-soft max-md:text-balance">
            将棋ウォーズで棋譜をコピーしたら、iPhone
            の背面タップ（トリプルタップ）だけで保存できます。どこで悪くなったかも、ブラウザの中で解析できます。
          </p>
          <CtaButtons className="mt-2 md:justify-start" />
          <p className="text-[0.85rem] [word-break:auto-phrase] text-ink-soft max-md:text-balance">
            無料です。保存した棋譜は、ほかの利用者には見えません。
          </p>
        </div>
        <Demo />
      </div>
    </section>
  );
}

type Feature = {
  kicker: string;
  title: string;
  body: ReactNode;
  points: readonly ReactNode[];
};

/** 動画で見せている 3 つ。動画に出てこない細かいところを、文で補う */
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
      <>PC や Android では、棋譜一覧の「クリップボードから読み込む」で保存できます。</>,
    ],
  },
  {
    kicker: "解析",
    title: "どこで悪くなったか、グラフで分かる",
    body: "将棋エンジン（やねうら王）が、あなたのブラウザの中で対局を読みます。",
    points: [
      <>評価値のグラフに、悪手・疑問手の印を付けます。</>,
      <>その局面の最善手と読み筋が分かります。</>,
    ],
  },
  {
    kicker: "盤",
    title: "気になる局面は、盤で指してみる",
    body: "対局を 1 手ずつ再生できます。駒を動かすと、その局面から分岐を指せます。",
    points: [
      <>エンジンの読み筋を、盤に並べて 1 手ずつ見られます。</>,
      <>盤面を編集して、好きな局面を作れます。</>,
    ],
  },
];

/** 動画に出てこない棋譜一覧は、画面の見本を付けて見せる */
const LIST_FEATURE: Feature = {
  kicker: "一覧",
  title: "あの一局が、すぐ見つかる",
  body: "保存した対局は、新しい順に並びます。持ち時間・結果・手番・相手・期間で絞り込めます。",
  points: [
    <>マイページで自分の名前を登録すると、勝ち負けと勝率が出ます。</>,
    <>対局のページから、KIF・CSA でダウンロードできます。</>,
  ],
};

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

/** できることの説明（種類の札・見出し・本文・箇条書き） */
function FeatureText({ feature, id }: { feature: Feature; id: string }) {
  return (
    <>
      <p className="inline-block rounded-full bg-primary-soft px-2.5 py-0.5 font-heading text-[0.8rem] font-black text-primary-ink">
        {feature.kicker}
      </p>
      <h3 id={id} className="mt-2 text-[clamp(1.1rem,1rem+0.5vw,1.3rem)] font-black">
        {feature.title}
      </h3>
      <p className="mt-2 [word-break:auto-phrase]">{feature.body}</p>
      <ul className="mt-3 grid gap-1.5 text-[0.92rem] [word-break:auto-phrase] text-ink-soft">
        {feature.points.map((point, j) => (
          <li key={j} className="flex gap-2">
            <span
              aria-hidden="true"
              className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-primary"
            />
            <span>{point}</span>
          </li>
        ))}
      </ul>
    </>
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
        <div className="mt-8 grid gap-4 md:mt-10 md:grid-cols-3">
          {FEATURES.map((f, i) => (
            <article key={f.kicker} className="card px-5 py-5" aria-labelledby={`feature-${i}`}>
              <FeatureText feature={f} id={`feature-${i}`} />
            </article>
          ))}
        </div>
        <article
          className="mt-12 grid items-center gap-6 md:mt-16 md:grid-cols-2 md:gap-12"
          aria-labelledby="feature-list"
        >
          <div>
            <FeatureText feature={LIST_FEATURE} id="feature-list" />
          </div>
          <div className="grid justify-items-center">
            <ListMock />
          </div>
        </article>
      </div>
    </section>
  );
}

function Notes() {
  return (
    <section aria-labelledby="notes-title" className="py-14 md:py-20">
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
