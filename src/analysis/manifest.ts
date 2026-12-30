/**
 * エンジンのファイルの一覧（/engine/manifest.json）。tools/engine-wasm/finish.mjs が書く。
 */
import { z } from "zod";

// zod は速く読むために new Function が使えるか試す。ページの CSP は eval を許さないので、
// 試すたびに違反として報告される。使わないよう先に決めておく（ブラウザで zod を使うのはここだけ。docs/security.md）
z.config({ jitless: true });

/** エンジンのファイルを置く場所（public/engine/ を静的ファイルとして配る） */
export const ENGINE_BASE = "/engine/";

const fileName = z.string().regex(/^[\w.-]+$/);

const fileSchema = z.object({
  name: fileName,
  size: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

/** エンジン本体の 1 つの版（読み込む JS と wasm の名前） */
const buildSchema = z.object({
  script: fileName,
  wasm: fileName,
});

export const manifestSchema = z.object({
  engine: z.object({
    id: z.string().min(1),
    name: z.string(),
    commit: z.string(),
    edition: z.string(),
    emsdk: z.string(),
  }),
  builds: z.object({
    /** 1 スレッド版。どのブラウザでも動く */
    single: buildSchema,
    /** スレッド版。SharedArrayBuffer が要るので、crossOriginIsolated のページでだけ使う */
    threaded: buildSchema.extend({ maxThreads: z.number().int().min(2) }).optional(),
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
export type EngineBuild = z.infer<typeof buildSchema>;

/** 評価関数のファイル（エンジンの eval/ に置く） */
export const EVAL_FILES = ["nn.bin", "progress.bin", "eval_options.txt"] as const;

/** manifest.json に載っているファイル。なければエラーにする */
export function findFile(manifest: EngineManifest, name: string): EngineFile {
  const file = manifest.files.find((f) => f.name === name);
  if (!file) throw new Error(`manifest.json に ${name} がありません`);
  return file;
}

/** 評価関数のファイル。足りなければエラーにする */
export function evalFiles(manifest: EngineManifest): EngineFile[] {
  return EVAL_FILES.map((name) => findFile(manifest, name));
}

/**
 * ファイルの URL。中身が変わったら URL も変わるよう、ハッシュをクエリに付ける
 * （同じ名前のまま新しい版を配っても、古いキャッシュを使わない）。
 */
export function fileUrl(file: EngineFile, base = ENGINE_BASE): string {
  return `${base}${file.name}?v=${file.sha256.slice(0, 16)}`;
}

/**
 * 表示用のエンジンの名前（`やねうら王 40e2676312 + つようら王11micro`）。
 * スレッド版で動かしているときはスレッドの数を、エンジンを並べているときはその数も付ける（`…（4 スレッド）`・`…（6 並列・7 スレッド）`）
 */
export function engineLabel(manifest: EngineManifest, threads = 1, engines = 1): string {
  const label = `${manifest.engine.name} ${manifest.engine.commit.slice(0, 10)} + ${manifest.eval.name}`;
  // threads は、並べたエンジンのスレッドを合わせた数
  if (engines > 1) return `${label}（${engines} 並列・${threads} スレッド）`;
  return threads > 1 ? `${label}（${threads} スレッド）` : label;
}
