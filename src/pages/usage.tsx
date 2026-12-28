import { Link, useShared } from "@void/react";
import type { ReactNode } from "react";
import { signInWithGoogle } from "../auth/client";
import { BackLink } from "../components/BackLink";
import { button } from "../components/ui";
import { SHORTCUT_MIN_IOS, SHORTCUT_NAME } from "../shortcut/config";
import { UPLOAD_LIMIT_TEXT } from "../tokens/limits";

/** 見出しの付いた箱 */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-6 card px-4 py-5 md:px-6">
      <h2 className="text-[1.1rem] font-black">{title}</h2>
      <div className="mt-2 grid gap-2 text-[0.92rem] [word-break:auto-phrase]">{children}</div>
    </div>
  );
}

/** 画面のボタンや項目の名前 */
function Ui({ children }: { children: ReactNode }) {
  return <span className="font-extrabold">「{children}」</span>;
}

export default function UsagePage() {
  const { auth } = useShared();
  return (
    <section className="container-page max-w-205 pt-4 pb-8 md:pt-6">
      <BackLink />
      <h1 className="mt-2 page-title">使い方</h1>

      {!auth.user && (
        <div className="mt-4 rounded-xl bg-tint px-4 py-3 text-[0.9rem] [word-break:auto-phrase]">
          <p>棋譜帳を使うには、Google でログインしてください。</p>
          <p className="mt-2">
            <button
              type="button"
              className={button("primary", "sm")}
              onClick={() => void signInWithGoogle()}
            >
              Google でログイン
            </button>
          </p>
        </div>
      )}

      <Section title="棋譜帳でできること">
        <ul className="grid list-disc gap-1 pl-5">
          <li>将棋ウォーズの棋譜を保存する</li>
          <li>保存した対局を一覧で見る・条件で探す</li>
          <li>対局を盤面で再生する</li>
          <li>どちらが自分かを覚えて、勝ち負けを一覧に出す</li>
        </ul>
      </Section>

      <Section title="棋譜を保存する">
        <p>保存のしかたは 2 つあります。</p>

        <h3 className="mt-2 font-black">iPhone のショートカット（おすすめ）</h3>
        <ol className="grid list-decimal gap-1 pl-6">
          <li>将棋ウォーズの棋譜解析で、棋譜をコピーする。</li>
          <li>
            ショートカット「{SHORTCUT_NAME}」を動かす（背面タップに割り当てていれば、iPhone の背中を
            3 回たたく）。
          </li>
          <li>
            <Ui>保存しました</Ui>と出れば完了です。<Ui>閉じる</Ui>か<Ui>ページを開く</Ui>
            を選びます。どちらが自分か決まらなかったときは<Ui>登録する</Ui>か<Ui>あとで</Ui>
            を選びます。
          </li>
        </ol>
        <p className="text-ink-soft">
          最初に一度だけ、ショートカット「{SHORTCUT_NAME}」の追加と設定がいります。
        </p>
        <p className="mt-1">
          <Link href="/shortcut" className={button("primary")}>
            ショートカットを設定する
          </Link>
        </p>

        <h3 className="mt-4 font-black">貼り付けて保存</h3>
        <ol className="grid list-decimal gap-1 pl-6">
          <li>棋譜（KIF）をコピーする。</li>
          <li>
            棋譜一覧の<Ui>クリップボードから読み込む</Ui>を押す。
          </li>
        </ol>
        <p className="text-ink-soft">
          クリップボードを読めないときは、貼り付ける欄が出ます。そこに貼り付けて保存してください。
        </p>
      </Section>

      <Section title="どちらが自分か">
        <p>
          棋譜の先手・後手のどちらが自分かで、一覧の勝ち負けが決まります。
          <Link href="/mypage" className="font-extrabold">
            マイページ
          </Link>
          で自分の名前（将棋ウォーズの ID など）を登録しておくと、自動で決まります。
        </p>
        <p>
          決まらなかったときは、保存したあとと対局のページで<Ui>どちらがあなたですか？</Ui>
          と聞きます。<Ui>この名前を保存する</Ui>にチェックして答えると、次からは自動で決まります。
        </p>
      </Section>

      <Section title="一覧と検索">
        <p>
          保存した対局は、新しい順に棋譜一覧に並びます。<Ui>検索</Ui>
          で、相手・結果・手番・持ち時間・期間などで絞り込めます。
        </p>
      </Section>

      <Section title="対局の再生">
        <p>
          一覧の対局を押すと、対局のページが開きます。ボタンで 1
          手ずつ進めたり戻したり、盤を反転したりできます。KIF・CSA でダウンロードもできます。
        </p>
        <ul className="grid list-disc gap-1 pl-5">
          <li>
            盤の駒を押してから行き先を押す（またはドラッグする）と、その局面から自分で指せます。棋譜と違う手を指すと
            <Ui>分岐</Ui>になり、<Ui>本譜に戻る</Ui>で棋譜に戻れます。
          </li>
          <li>
            <Ui>解析する</Ui>のあとは、最善手の読み筋を<Ui>読み筋を見る</Ui>で盤に並べて 1
            手ずつ見られます。分岐した局面も解析します。
          </li>
          <li>
            鉛筆のボタン（盤面を編集）で、駒を自由に置いて局面を作れます。作った局面からも指せて、解析できます。
          </li>
        </ul>
      </Section>

      <Section title="削除">
        <p>
          対局のページの一番下の<Ui>この対局を削除</Ui>で消せます。消した対局は元に戻せません。
        </p>
      </Section>

      <Section title="よくある質問">
        <dl className="grid gap-3 text-[0.9rem]">
          <Faq term="ショートカットはどの iPhone で使えますか？">
            iOS {SHORTCUT_MIN_IOS} 以上で使えます。
          </Faq>
          <Faq term="「トークンが使えません」と出ます">
            <Link href="/shortcut" className="font-extrabold">
              ショートカットで送る
            </Link>
            のページで、トークンを登録し直してください。
          </Faq>
          <Faq term="「送る回数の上限です」と出ます">
            ショートカットなどで送れるのは、1 人で {UPLOAD_LIMIT_TEXT}
            までです。しばらく待ってから送ってください。
          </Faq>
        </dl>
      </Section>
    </section>
  );
}

function Faq({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt className="font-extrabold">{term}</dt>
      <dd className="mt-0.5 text-ink-soft">{children}</dd>
    </div>
  );
}
