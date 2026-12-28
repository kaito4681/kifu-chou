/**
 * エンジンのファイルの一覧（/engine/manifest.json）。tools/engine-wasm/finish.mjs が書く。
 */
import { z } from "zod";

// zod は速く読むために new Function が使えるか試す。ページの CSP は eval を許さないので、
// 試すたびに違反として報告される。使わないよう先に決めておく（ブラウザで zod を使うのはここだけ。docs/security.md）
z.config({ jitless: true });

/** エンジンのファイルを置く場所（public/engine/ を静的ファイルとして配る） */
export const ENGINE_BASE = "/engine/";

const fileSchema = z.object({
  name: z.string().regex(/^[\w.-]+$/),
  size: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

export const manifestSchema = z.object({
  engine: z.object({
    id: z.string().min(1),
    name: z.string(),
    commit: z.string(),
    edition: z.string(),
    emsdk: z.string(),
    threads: z.number().int().positive(),
  }),
  eval: z.object({
    id: z.string().min(1),
    name: z.string(),
    arch: z.string(),
    license: z.string(),
    copyright: z.string(),
    homepage: z.string(),
    url: z.string(),
  }),
  repoCommit: z.string().nullable(),
  files: z.array(fileSchema),
});

export type EngineManifest = z.infer<typeof manifestSchema>;
export type EngineFile = z.infer<typeof fileSchema>;

/** 評価関数のファイル（エンジンの eval/ に置く） */
export const EVAL_FILES = ["nn.bin", "progress.bin", "eval_options.txt"] as const;

/** 先に読み込むファイル（エンジン本体と評価関数）。足りなければエラーにする */
export function requiredFiles(manifest: EngineManifest): EngineFile[] {
  const names = ["yaneuraou.wasm", ...EVAL_FILES];
  return names.map((name) => {
    const file = manifest.files.find((f) => f.name === name);
    if (!file) throw new Error(`manifest.json に ${name} がありません`);
    return file;
  });
}

/**
 * ファイルの URL。中身が変わったら URL も変わるよう、ハッシュをクエリに付ける
 * （同じ名前のまま新しい版を配っても、古いキャッシュを使わない）。
 */
export function fileUrl(file: EngineFile, base = ENGINE_BASE): string {
  return `${base}${file.name}?v=${file.sha256.slice(0, 16)}`;
}

/** 表示用のエンジンの名前（`やねうら王 40e2676312 + つようら王11micro`） */
export function engineLabel(manifest: EngineManifest): string {
  return `${manifest.engine.name} ${manifest.engine.commit.slice(0, 10)} + ${manifest.eval.name}`;
}
