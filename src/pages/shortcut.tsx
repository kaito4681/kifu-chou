import { Link } from "@void/react";
import { useState, type ReactNode } from "react";
import { fetch } from "void/client";
import { apiErrorMessage } from "../api/error-message";
import { BackLink } from "../components/BackLink";
import { CopyField } from "../components/tokens/ApiTokens";
import { button } from "../components/ui";
import {
  KIF_MARKERS,
  SHORTCUT_MIN_IOS,
  SHORTCUT_NAME,
  SHORTCUT_SERVER_ORIGIN,
  SHORTCUT_SHARE_URL,
  shortcutRegisterUrl,
} from "../shortcut/config";
import { UPLOAD_LIMIT_TEXT } from "../tokens/limits";
import { MAX_API_TOKENS } from "../tokens/name";
import type { Props } from "./shortcut.server";

const SERVER_HOST = new URL(SHORTCUT_SERVER_ORIGIN).host;

/** トークンを作る API（/api/tokens/shortcut）のエラーの文言 */
const TOKEN_ERROR_TEXT: Readonly<Record<string, string>> = {
  token_limit: `トークンは${MAX_API_TOKENS}個まで作れます。マイページで使っていないものを取り消してください`,
};

/** 手順の 1 つ。番号付きの見出しと中身 */
function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="mt-6 card px-4 py-5 md:px-6">
      <h2 className="flex items-center gap-2.5 text-[1.1rem] font-black">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-[0.95rem] text-on-primary">
          {n}
        </span>
        {title}
      </h2>
      <div className="mt-2 grid gap-2 text-[0.92rem] [word-break:auto-phrase]">{children}</div>
    </li>
  );
}

/** 画面のボタンや項目の名前 */
function Ui({ children }: { children: ReactNode }) {
  return <span className="font-extrabold">「{children}」</span>;
}

export default function ShortcutPage({ hasShortcutToken }: Props) {
  return (
    <section className="container-page max-w-205 pt-4 pb-8 md:pt-6">
      <BackLink />
      <h1 className="mt-2 page-title">ショートカットで送る</h1>
      <div className="mt-2 grid gap-1 text-[0.92rem] [word-break:auto-phrase] text-ink-soft">
        <p>
          将棋ウォーズの棋譜解析で棋譜をコピーして、ショートカット「{SHORTCUT_NAME}
          」を動かすと、棋譜帳に保存できます。背面タップに割り当てておくと、iPhone の背中を 3
          回たたくだけで送れます。
        </p>
        <p>
          <Link href="/usage" className="font-extrabold">
            棋譜帳の使い方
          </Link>
        </p>
      </div>

      <div className="mt-4 rounded-xl bg-tint px-4 py-3 text-[0.9rem] [word-break:auto-phrase]">
        <p className="font-extrabold">使う前に</p>
        <ul className="mt-1 grid list-disc gap-1 pl-5">
          <li>iOS {SHORTCUT_MIN_IOS} 以上の iPhone で使えます。</li>
          <li>
            このページは <span className="font-extrabold">Safari</span> で開いてください。LINE
            などのアプリの中で開くと、手順 3 の登録のリンクが開きません。
          </li>
        </ul>
      </div>

      <ol>
        <Step n={1} title="ショートカットを追加する">
          <p>ボタンを押して、ショートカット「{SHORTCUT_NAME}」を追加します。</p>
          <p>
            <a
              href={SHORTCUT_SHARE_URL}
              className={button("primary")}
              target="_blank"
              rel="noreferrer"
            >
              ショートカットを追加
            </a>
          </p>
          <p className="text-[0.85rem] text-ink-soft">
            ボタンが開かないときは、このリンクを Safari で開いてください。
          </p>
          <CopyField value={SHORTCUT_SHARE_URL} label="ショートカットのリンク" />
          <ul className="grid list-disc gap-1 pl-5 text-ink-soft">
            <li>
              名前は「{SHORTCUT_NAME}」のまま変えないでください。手順 3 のリンクが名前で探します。
            </li>
            <li>
              前に追加したことがあって、どうするか聞かれたら<Ui>置き換える</Ui>
              を選びます。登録したトークンはそのまま残ります。
            </li>
          </ul>
        </Step>

        <Step n={2} title="背面タップに割り当てる（おすすめ）">
          <ol className="grid list-decimal gap-1 pl-6">
            <li>
              <Ui>設定</Ui>→<Ui>アクセシビリティ</Ui>→<Ui>タッチ</Ui>
              （「身体機能および動作」の中）を開く。
            </li>
            <li>
              一番下の<Ui>背面タップ</Ui>→<Ui>トリプルタップ</Ui>を開く。
            </li>
            <li>
              一番下の「ショートカット」の中にある<Ui>{SHORTCUT_NAME}</Ui>を選ぶ。
            </li>
          </ol>
          <ul className="grid list-disc gap-1 pl-5 text-ink-soft">
            <li>
              <Ui>バナーを表示</Ui>をオンにすると、たたけたかどうかが画面の上に出ます。
            </li>
            <li>
              厚いケースを付けていると反応しにくいです。カメラの少し下を、しっかりたたいてください。
            </li>
            <li>
              割り当てなくても使えます。ショートカット App の ▶︎
              や、ホーム画面のアイコン・アクションボタン・コントロールセンターからでも送れます。
            </li>
          </ul>
        </Step>

        <Step n={3} title="トークンを登録する">
          <p className="text-ink-soft">
            トークンは、ショートカットが棋譜帳に棋譜を送るための合言葉です。棋譜を送ることにだけ使えます。
          </p>
          <ShortcutToken hasShortcutToken={hasShortcutToken} />
        </Step>

        <Step n={4} title="使う">
          <ol className="grid list-decimal gap-1 pl-6">
            <li>将棋ウォーズの棋譜解析で、棋譜をコピーする。</li>
            <li>
              iPhone の背中を 3 回たたく（またはショートカット App で「{SHORTCUT_NAME}」の ▶︎
              を押す）。
            </li>
            <li>
              <Ui>保存しました</Ui>と出れば完了です。<Ui>閉じる</Ui>で閉じ、
              <Ui>ページを開く</Ui>で保存した対局を開けます。
            </li>
            <li>
              どちらが自分か決まらなかったときは<Ui>登録する</Ui>
              を選ぶと、対局のページが開きます。そこで答えてください（<Ui>あとで</Ui>
              を選んでも、あとから対局のページで答えられます）。
            </li>
          </ol>
          <p className="text-ink-soft">
            棋譜がクリップボードにあれば、どのアプリの上でも、ショートカット App の ▶︎
            でも送れます。将棋ウォーズに戻る必要はありません。
          </p>
          <p className="text-ink-soft">
            初めて動かしたときは、クリップボードの読み取り・{SERVER_HOST} への接続・通知の 3
            つの許可を聞かれます。どれも許可してください。
          </p>
          <p className="text-ink-soft">
            コピーした文字に「{KIF_MARKERS.join("」と「")}
            」が含まれていないときは送りません。送れるのは、{UPLOAD_LIMIT_TEXT}までです。
          </p>
        </Step>
      </ol>

      <div className="mt-6 card px-4 py-5 md:px-6">
        <h2 className="text-[1.1rem] font-black">うまくいかないとき</h2>
        <dl className="mt-3 grid gap-3 text-[0.9rem] [word-break:auto-phrase]">
          <Trouble term="「最初にトークンを登録します」と出て、このページが開く">
            手順 3 でトークンを登録してください。
          </Trouble>
          <Trouble term="「トークンが使えません」と出る">
            トークンを取り消したか、別のアカウントのトークンです。手順 3 をやり直してください。
          </Trouble>
          <Trouble term="「保存済みです」と出る">
            同じ対局がもう保存してあります。新しい対局のつもりなら、コピーし忘れて前の棋譜が残っています。もう一度コピーしてください。
          </Trouble>
          <Trouble term="「クリップボードに棋譜がありません」と出る">
            将棋ウォーズの棋譜解析で、棋譜をコピーしてから送ってください。予備の「コピー」でトークンを登録した直後は、クリップボードが「（棋譜帳のトークンを登録しました）」になっているので、棋譜をコピーし直してください。
          </Trouble>
          <Trouble term="間違えて背中をたたいた">
            棋譜が残っていれば「保存済みです」、なければ「クリップボードに棋譜がありません」と出るだけで、害はありません。
          </Trouble>
          <Trouble term="「送る回数の上限です」と出る">しばらく待ってから送ってください。</Trouble>
          <Trouble term="「サーバーにつながりませんでした」と出る">
            棋譜帳のサーバーが止まっています。少し待ってから送り直してください。
          </Trouble>
          <Trouble term="iPhone のエラーが出る">
            電波が届いていません。つながるところで送り直してください。
          </Trouble>
          <Trouble term="毎回クリップボードのエラーになる">
            <Ui>設定</Ui>→<Ui>アプリ</Ui>→<Ui>ショートカット</Ui>で、ペーストを許可してください。
          </Trouble>
          <Trouble term="何も出ないように見える">
            ショートカットの通知が切れているか、集中モードです。<Ui>設定</Ui>→<Ui>通知</Ui>→
            <Ui>ショートカット</Ui>を確かめてください。
          </Trouble>
          <Trouble term="「ショートカットに登録」を押しても開かない">
            Safari で開いているか確かめてください。ショートカットの名前を変えた・「{SHORTCUT_NAME}{" "}
            2」ができたときは、名前を「{SHORTCUT_NAME}
            」に戻すか、予備の「コピー」で登録してください。
          </Trouble>
        </dl>
        <p className="mt-4 text-[0.85rem] [word-break:auto-phrase] text-ink-soft">
          やめるときは、
          <Link href="/mypage" className="font-extrabold">
            マイページ
          </Link>
          で「iPhone
          のショートカット」のトークンを取り消してください。ショートカットを消しても、iPhone
          にはトークンが残ります。
        </p>
      </div>
    </section>
  );
}

function Trouble({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt className="font-extrabold">{term}</dt>
      <dd className="mt-0.5 text-ink-soft">{children}</dd>
    </div>
  );
}

/** 「トークンを作る」のボタンと、作ったトークンをショートカットに登録するリンク */
function ShortcutToken({ hasShortcutToken }: { hasShortcutToken: boolean }) {
  const [token, setToken] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 一度作ったら、次に作ると今のトークンが置き換わる
  const replacing = hasShortcutToken || token !== null;

  const create = async () => {
    setPending(true);
    setError(null);
    try {
      const result = await fetch("/api/tokens/shortcut", { method: "POST" });
      setToken(result.token);
    } catch (e) {
      setError(apiErrorMessage(e, TOKEN_ERROR_TEXT, "トークンを作れませんでした"));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="grid gap-2">
      {token === null ? (
        <>
          <p>
            <button
              type="button"
              className={button("primary")}
              disabled={pending}
              onClick={() => void create()}
            >
              {replacing ? "トークンを作り直す" : "トークンを作る"}
            </button>
          </p>
          {replacing && (
            <p className="text-[0.85rem] text-ink-soft">
              前にこのページで作ったトークンは、作り直すと使えなくなります。
            </p>
          )}
        </>
      ) : (
        <div className="rounded-xl border-[1.5px] border-win bg-win-soft/50 p-3.5" role="status">
          <p className="font-extrabold">トークンを作りました。ショートカットに登録してください</p>
          <p className="mt-2">
            <a href={shortcutRegisterUrl(token)} className={button("primary")}>
              ショートカットに登録
            </a>
          </p>
          <ol className="mt-2 grid list-decimal gap-1 pl-6">
            <li>
              「"ショートカット"で開きますか？」と聞かれたら<Ui>開く</Ui>を押す。
            </li>
            <li>
              <Ui>トークンを登録しました</Ui>と通知が出れば完了です。
            </li>
          </ol>
          <div className="mt-3 border-t border-line pt-3 text-[0.85rem] text-ink-soft">
            <p>
              開かないときは、トークンをコピーしてから、ショートカット App で「{SHORTCUT_NAME}
              」の ▶︎
              を一度押してください。コピーしたトークンを登録して、クリップボードは「（棋譜帳のトークンを登録しました）」に変わります。
            </p>
            <p className="mt-1">
              このときは登録のあと、将棋ウォーズで棋譜をコピーし直してから送ってください。
            </p>
            <CopyField value={token} label="トークン" />
            <p className="mt-2">トークンは今しか表示されません。人には見せないでください。</p>
          </div>
          <p className="mt-3">
            <button
              type="button"
              className={button("secondary", "sm")}
              disabled={pending}
              onClick={() => void create()}
            >
              トークンを作り直す
            </button>
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-[0.85rem] font-bold text-primary-ink">
          {error}
        </p>
      )}
    </div>
  );
}
