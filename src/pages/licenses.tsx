import { useEffect, useState, type ReactNode } from "react";
import type { EngineManifest } from "../analysis/manifest";
import { BackLink } from "../components/BackLink";

const REPO = "https://github.com/kaito4681/kifu-chou";
const YANEURAOU = "https://github.com/yaneurao/YaneuraOu";

/**
 * 文の折り返し。日本語は文節で折り返す（auto-phrase は Chrome だけ）。ファイル名やビルドの名前のような
 * 長い英数字の並びは、どのブラウザでも枠からはみ出さないよう、途中でも折り返す
 */
const wrap = "[word-break:auto-phrase] [overflow-wrap:anywhere]";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-6 min-w-0 card px-4 py-5 md:px-6">
      <h2 className="text-[1.1rem] font-black">{title}</h2>
      <div className={`mt-2 grid min-w-0 gap-2 text-[0.92rem] ${wrap}`}>{children}</div>
    </div>
  );
}

function A({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="break-all underline" target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

/**
 * 対局の解析に使うエンジンと評価関数のライセンス（docs/analysis.md）。
 * 配っているエンジンの版は /engine/manifest.json から読む（ビルドのたびに変わるため）。
 */
export default function LicensesPage() {
  const [manifest, setManifest] = useState<EngineManifest | null>(null);
  useEffect(() => {
    let cancelled = false;
    // engine.ts（エンジンを読み込むコード）を持ち込まないよう、ここでは素の fetch で読む
    fetch("/engine/manifest.json", { cache: "no-cache" })
      .then((res) => (res.ok ? (res.json() as Promise<EngineManifest>) : null))
      .then((m) => {
        if (!cancelled && m) setManifest(m);
      })
      .catch(() => {
        // 読めなければ、版の載らない説明だけを見せる
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const commit = manifest?.engine.commit;
  const repoTree = manifest?.repoCommit
    ? `${REPO}/tree/${manifest.repoCommit}`
    : `${REPO}/tree/main`;

  return (
    <section className="container-page max-w-205 pt-4 pb-8 md:pt-6">
      <BackLink />
      <h1 className="mt-2 page-title">ライセンス</h1>
      <p className={`mt-3 text-[0.92rem] ${wrap}`}>
        対局の解析では、次のソフトウェアをブラウザの中で動かしています。エンジンは別の Web Worker
        で動き、ページとは USI の文字だけでやりとりします。解析はサーバーでは行いません。
      </p>

      <Section title="やねうら王（将棋エンジン）">
        <p>
          GNU General Public License version 3（GPL-3.0）。WebAssembly
          にビルドした次のファイルを配っています（/engine/ の下）。
        </p>
        <ul className="flex flex-wrap gap-1.5">
          {[
            "yaneuraou.wasm",
            "yaneuraou.js",
            "yaneuraou-threads.wasm",
            "yaneuraou-threads.js",
            "usi-worker.js",
          ].map((name) => (
            <li key={name}>
              <code className="rounded-md bg-tint px-1.5 py-0.5 text-[0.85rem]">{name}</code>
            </li>
          ))}
        </ul>
        <ul className="grid list-disc gap-1 pl-5">
          <li>
            ライセンス全文: <A href="/licenses/GPL-3.0.txt">GPL-3.0</A>
          </li>
          <li>
            元のソースコード:{" "}
            {commit ? (
              <A href={`${YANEURAOU}/tree/${commit}`}>
                yaneurao/YaneuraOu（コミット {commit.slice(0, 12)}）
              </A>
            ) : (
              <A href={YANEURAOU}>yaneurao/YaneuraOu</A>
            )}
          </li>
          <li>
            加えた変更（パッチ）とビルドの手順:{" "}
            <A href={`${repoTree}/tools/engine-wasm`}>tools/engine-wasm</A>（yaneuraou-wasm.patch・
            Dockerfile・build.sh・usi-worker.js）
          </li>
          {manifest && (
            <li>
              ビルドの設定: <code className="break-all">{manifest.engine.edition}</code>・Emscripten{" "}
              {manifest.engine.emsdk}・1 スレッド版
              {manifest.builds?.threaded &&
                `と、スレッド版（${manifest.builds.threaded.maxThreads} スレッドまで）`}
            </li>
          )}
        </ul>
        <p>
          元のソースコード・パッチ・ビルドの手順は、上のリンクからいつでも手に入ります。
          これらを使って、同じエンジンを作り直せます（
          <A href={`${repoTree}/docs/analysis.md`}>docs/analysis.md</A>）。
        </p>
      </Section>

      <Section title="つようら王11micro（評価関数）">
        <p>
          MIT License。Copyright (c) 2026 やねうら王プロジェクト。nn.bin と progress.bin
          を変えずに配っています。
        </p>
        <ul className="grid list-disc gap-1 pl-5">
          <li>
            ライセンス全文: <A href="/licenses/tsuyouraou-11micro.txt">MIT License</A>
          </li>
          <li>
            配布元: <A href="https://yaneurao.fanbox.cc/posts/12761272">やねうら王の FANBOX</A>
          </li>
        </ul>
      </Section>

      <Section title="棋譜帳">
        <p>
          棋譜帳のコードは MIT License
          です。ただし、上のやねうら王に関わる部分（submodule・パッチ・エンジンを動かす Web
          Worker・ビルドしたエンジン）は GPL-3.0（Web Worker は GPL-3.0-or-later）です。
        </p>
        <ul className="grid list-disc gap-1 pl-5">
          <li>
            ライセンス全文: <A href={`${REPO}/blob/main/LICENSE`}>LICENSE</A>
          </li>
        </ul>
      </Section>
    </section>
  );
}
