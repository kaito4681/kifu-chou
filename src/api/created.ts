/**
 * 201 Created で JSON を返す。
 * Void はハンドラーが返したオブジェクトを 200 の JSON にし、状態コードを変える方法がない。
 * Response をそのまま返すと型付きの fetch（void/client）が本文の型を読めなくなるので、
 * 中身は Response だが、型は本文の型のまま返す。
 */
export function created<T>(body: T): T {
  return Response.json(body, { status: 201 }) as unknown as T;
}
