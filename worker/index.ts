import { evidence } from "../src/shared/core.ts";
import { account } from "../src/server/account.ts";
import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import { positions } from "./realtime.ts";
type Limit = { limit: (arg: { key: string }) => Promise<{ success: boolean }> };
type Env = {
  DB: { prepare: (sql: string) => { bind: (...p: unknown[]) => any } };
  GENERAL: Limit;
  AUTH: Limit;
  WRITE: Limit;
  MODERATOR_ID?: string;
  PEPPER: string;
};
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export default {
  async scheduled(_: unknown, env: Env) {
    const now = Date.now();
    for (const [sql, t] of [
      ["DELETE FROM sessions WHERE expires<=?", now],
      ["DELETE FROM arrivals WHERE at<?", now - 604800000],
      ["DELETE FROM geocode WHERE expires<=?", now],
      [
        "UPDATE trips SET token=NULL,location=NULL,located=NULL,expires=NULL WHERE expires<=?",
        now,
      ],
    ] as const)
      await env.DB.prepare(sql).bind(t).run();
  },
  async fetch(req: Request, env: Env) {
    const headers = new Headers({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    const send = (v: unknown = {}) => Response.json(v, { headers });
    const fail = (message: string, status = 400) =>
      Response.json({ message }, { headers, status });
    const k = new URL(req.url).pathname.match(/^\/api\/([a-z]+)$/)?.[1];
    if (
      !k ||
      req.method !== "POST" ||
      !req.headers.get("content-type")?.startsWith("application/json") ||
      req.headers.get("sec-fetch-site") === "cross-site"
    )
      return fail("Invalid request");
    const key = req.headers.get("cf-connecting-ip") || "unknown";
    const limit = ["register", "login"].includes(k) ? env.AUTH : env.WRITE;
    if (
      !(await env.GENERAL.limit({ key })).success ||
      (k !== "config" && !(await limit.limit({ key })).success)
    )
      return fail("Too many requests. Retry in a minute.", 429);
    try {
      if (Number(req.headers.get("content-length")) > 12288)
        return fail("Request too large", 413);
      const raw = await req.text();
      if (raw.length > 12288) return fail("Request too large", 413);
      const b = JSON.parse(raw);
      const now = Date.now();
      const query = (sql: string, ...args: unknown[]) =>
        env.DB.prepare(sql).bind(...args);
      const get = (sql: string, ...args: unknown[]) =>
        query(sql, ...args).first();
      const all = async (sql: string, ...args: unknown[]) =>
        (await query(sql, ...args).all()).results;
      const run = async (sql: string, ...args: unknown[]) => ({
        lastInsertRowid: (await query(sql, ...args).run()).meta.last_row_id,
      });
      if (k === "positions")
        return send(
          await positions(z.array(z.string().max(180)).max(10).parse(b.ids)),
        );
      if (k === "observations") {
        const services = z
          .array(z.array(z.string().max(160)).length(3))
          .max(32)
          .parse(b.services);
        const keys = services.map((tuple) =>
          JSON.stringify(tuple.map((v) => v.toLowerCase().trim())),
        );
        if (!keys.length) return send([]);
        const rows = await all(
          "SELECT service,user,at FROM arrivals WHERE service IN (" +
            keys.map(() => "?").join(",") +
            ") AND at>?",
          ...keys,
          now - 604800000,
        );
        return send(
          keys.map((s) => evidence(rows.filter((r: any) => r.service === s))),
        );
      }
      if (k === "address") {
        const q = z.string().trim().min(3).max(160).parse(b.q);
        const h = digest(q.toLowerCase());
        const hit = await get(
          "SELECT value FROM geocode WHERE key=? AND expires>?",
          h,
          now,
        );
        if (hit) return send(JSON.parse(hit.value));
        const lock = await get(
          "INSERT INTO geocode VALUES('lock',?,'') ON CONFLICT(key) DO UPDATE SET expires=excluded.expires WHERE expires<=? RETURNING key",
          now + 1500,
          now,
        );
        if (!lock) return fail("Address search busy. Retry shortly.", 429);
        const url = new URL("https://nominatim.openstreetmap.org/search");
        url.search = new URLSearchParams({
          q,
          format: "jsonv2",
          countrycodes: "in",
          viewbox: "77.3,13.3,77.9,12.7",
          bounded: "1",
          limit: "6",
        }).toString();
        const response = await fetch(url, {
          headers: {
            "User-Agent": "RouteMitra/1.0 (+https://routemitra-six.vercel.app)",
          },
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok)
          return fail("Address unavailable. Try a stop or map pin.", 503);
        const hits = ((await response.json()) as any[]).map((x) => ({
          name: x.display_name,
          p: [+x.lat, +x.lon],
        }));
        await run(
          "REPLACE INTO geocode VALUES(?,?,?)",
          h,
          now + 86400000,
          JSON.stringify(hits),
        );
        return send(hits);
      }
      const cookie = req.headers
        .get("cookie")
        ?.match(/(?:^|; *)mitra=([a-f0-9]{64})/)?.[1];
      const sid = digest(cookie || "");
      const user = cookie
        ? (
            await get(
              "SELECT user FROM sessions WHERE token=? AND expires>?",
              sid,
              now,
            )
          )?.user
        : undefined;
      const mod = !!user && String(user) === env.MODERATOR_ID;
      if (k === "config")
        return send({
          otp: true,
          browser: true,
          ready: true,
          live: false,
          user,
          mod,
        });
      return await account({
        k,
        b,
        user,
        mod,
        sid,
        now,
        secure: true,
        get,
        all,
        run,
        send,
        fail,
        setCookie: (value, options) =>
          headers.set(
            "Set-Cookie",
            "mitra=" +
              value +
              "; Path=/; HttpOnly; SameSite=Strict; Secure" +
              (!value
                ? "; Max-Age=0"
                : options?.maxAge
                  ? "; Max-Age=" + options.maxAge / 1000
                  : ""),
          ),
        derive: async (password, salt) => {
          const seed = createHmac("sha256", env.PEPPER)
            .update(password)
            .digest();
          const key = await crypto.subtle.importKey(
            "raw",
            new Uint8Array(seed),
            "PBKDF2",
            false,
            ["deriveBits"],
          );
          return Buffer.from(
            await crypto.subtle.deriveBits(
              {
                name: "PBKDF2",
                salt: new TextEncoder().encode(salt),
                iterations: 100000,
                hash: "SHA-256",
              },
              key,
              256,
            ),
          );
        },
      });
    } catch (e) {
      if (!(e instanceof z.ZodError))
        console.warn(
          "Request failed",
          k,
          e instanceof Error ? e.name : "unknown",
        );
      return fail("Check your input or try again later.");
    }
  },
};
