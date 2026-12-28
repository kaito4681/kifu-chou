import { useState, type ReactNode } from "react";
import { BackLink } from "../components/BackLink";
import { ApiTokens, CopyField, type CreatedToken } from "../components/tokens/ApiTokens";
import { button } from "../components/ui";
import { KIF_MARKERS } from "../shortcut/config";
import type { Props } from "./shortcut.server";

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
      <div className="mt-2 text-[0.92rem] [word-break:auto-phrase]">{children}</div>
    </li>
  );
}

/** ショートカットの中の動作の名前 */
function Action({ children }: { children: ReactNode }) {
  return <span className="font-extrabold">「{children}」</span>;
}

export default function ShortcutPage({ uploadUrl, shareUrl, tokens }: Props) {
  const [created, setCreated] = useState<CreatedToken | null>(null);

  return (
    <section className="container-page max-w-205 pt-4 pb-8 md:pt-6">
      <BackLink />
      <h1 className="mt-2 page-title">ショートカットで送る</h1>
      <div className="mt-2 grid gap-1 text-[0.92rem] [word-break:auto-phrase] text-ink-soft">
        <p>
          iPhone
          のショートカットとオートメーションを使うと、将棋ウォーズで棋譜をコピーしてアプリを閉じるだけで、棋譜帳に保存できます。
        </p>
        <p>
          コピーした文字に「{KIF_MARKERS.join("」と「")}
          」が含まれているときだけ送ります。ほかの文字をコピーしていても送りません。
        </p>
      </div>

      <ol>
        <Step n={1} title="トークンを作る">
          <p className="text-ink-soft">
            ショートカットが棋譜帳に棋譜を送るための合言葉です。「棋譜を送る」だけを選んでください。
            作ったトークンは一度しか表示されないので、そのまま次の手順に進んでください。
          </p>
          <ApiTokens
            initial={tokens}
            defaultName="iPhone のショートカット"
            onCreated={setCreated}
          />
        </Step>

        <Step n={2} title="ショートカットを作る">
          {shareUrl !== "" && (
            <div className="mb-4 rounded-xl bg-tint px-4 py-3">
              <p>
                用意したショートカットを追加できます。追加するときにトークンを聞かれるので、貼り付けてください。
              </p>
              <a
                href={shareUrl}
                className={`${button("primary", "sm")} mt-2`}
                target="_blank"
                rel="noreferrer"
              >
                ショートカットを追加
              </a>
              <p className="mt-2 text-[0.85rem] text-ink-soft">
                自分で作るときは、下の手順のとおりに作ってください。
              </p>
            </div>
          )}
          <p className="text-ink-soft">
            ショートカット App で、右上の ＋
            を押して新しいショートカットを作り、次の動作を順に足します。
          </p>
          <ol className="mt-3 grid list-decimal gap-3 pl-6">
            <li>
              <Action>クリップボードを取得</Action>を足す。
            </li>
            <li>
              <Action>if</Action>を足し、条件を「クリップボード」が「次を含む」「{KIF_MARKERS[0]}
              」にする。条件をもう 1 つ足して「{KIF_MARKERS[1]}
              」を含む、にし、「すべての条件が満たされた場合」にする。
            </li>
            <li>
              if の中に<Action>URL の内容を取得</Action>を足し、次のように設定する。
              <ul className="mt-1.5 grid list-disc gap-1.5 pl-5">
                <li>
                  URL:
                  <CopyField value={uploadUrl} label="URL" />
                </li>
                <li>方法: POST</li>
                <li>
                  ヘッダー: キーを <code>Authorization</code>、テキストを次にする
                  {created ? (
                    <CopyField
                      value={`Bearer ${created.token}`}
                      label="Authorization ヘッダーの値"
                    />
                  ) : (
                    <span className="mt-1 block text-ink-soft">
                      <code>Bearer kc_…</code>
                      （「Bearer」と半角の空白のあとに、手順 1 で作ったトークンを続けます。手順 1
                      で作ると、ここにそのまま出ます）
                    </span>
                  )}
                </li>
                <li>
                  本文を要求: JSON。フィールドを足して、キーを <code>kif</code>
                  、種類をテキスト、値を「クリップボード」にする
                </li>
              </ul>
            </li>
            <li>
              その下に<Action>辞書の値を取得</Action>を足し、キーを <code>message</code>
              、辞書を「URL の内容」にする。
            </li>
            <li>
              その下に<Action>通知を表示</Action>を足し、本文を「辞書の値」にする。
            </li>
            <li>名前を「棋譜帳に送る」などにして保存する。</li>
          </ol>
          <p className="mt-3 text-ink-soft">
            一度、将棋ウォーズで棋譜をコピーしてからショートカットを動かして、「保存しました」と出るか確かめてください。
            クリップボードの許可を聞かれたら「常に許可」を選びます。
          </p>
        </Step>

        <Step n={3} title="オートメーションを作る">
          <ol className="grid list-decimal gap-2 pl-6">
            <li>ショートカット App の「オートメーション」で、右上の ＋ を押す。</li>
            <li>「App」を選び、App を「将棋ウォーズ」にする。</li>
            <li>「閉じている」だけにチェックを入れ、「すぐに実行」を選ぶ。</li>
            <li>「次へ」を押し、手順 2 のショートカットを選ぶ。</li>
          </ol>
          <p className="mt-3 text-ink-soft">
            これで、将棋ウォーズを閉じるたびに、コピーした棋譜が送られます。
          </p>
        </Step>

        <Step n={4} title="通知の意味">
          <dl className="grid gap-2">
            <Meaning term="保存しました">棋譜を保存しました。</Meaning>
            <Meaning term="保存済みです">同じ対局がもう保存してあります。</Meaning>
            <Meaning term="棋譜を読めませんでした">
              コピーした文字を棋譜として読めませんでした。
            </Meaning>
            <Meaning term="送る回数の上限です">
              送れるのは、すべてのトークンを合わせて 10 分に 10 回、1 日に 100
              回までです。しばらくしてから送ってください。
            </Meaning>
            <Meaning term="トークンが使えません">
              トークンを取り消したか、打ち間違えています。トークンを作り直して、ショートカットのヘッダーを直してください。
            </Meaning>
          </dl>
        </Step>
      </ol>
    </section>
  );
}

function Meaning({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt className="font-extrabold">{term}</dt>
      <dd className="text-ink-soft">{children}</dd>
    </div>
  );
}
