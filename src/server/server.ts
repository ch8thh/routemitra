import { account } from "./account.ts";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { DatabaseSync } from "node:sqlite";
import { scryptSync, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import {
  evidence,
  reliability,
  routeKeyOf,
  summarizeFeedback,
} from "../shared/core.ts";
import { positions, address } from "./otp.ts";
import { search, plan, live, otp, inside } from "./provider.ts";
const db = new DatabaseSync(process.env.DB || "mitra.db");
const get = (sql: string, ...p: (string | number | null)[]): any =>
  db.prepare(sql).get(...p);
const all = (sql: string, ...p: (string | number | null)[]) =>
  db.prepare(sql).all(...p);
const run = (sql: string, ...p: (string | number | null)[]) =>
  db.prepare(sql).run(...p);
if (!get("pragma user_version").user_version)
  db.exec("BEGIN;" + readFileSync("migrations/001.sql", "utf8") + "COMMIT;");
if (get("pragma user_version").user_version === 1)
  db.exec("BEGIN;" + readFileSync("migrations/002.sql", "utf8") + "COMMIT;");
if (get("pragma user_version").user_version === 2)
  db.exec("BEGIN;" + readFileSync("migrations/003.sql", "utf8") + "COMMIT;");
if (get("pragma user_version").user_version === 3)
  db.exec("BEGIN;" + readFileSync("migrations/004.sql", "utf8") + "COMMIT;");
export const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_LOCAL_PROXY === "1") app.set("trust proxy", "loopback");
app.use((_req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Permissions-Policy": "geolocation=(self)",
  });
  next();
});
setInterval(() => {
  run("delete from sessions where expires<=?", Date.now());
  run(
    "update trips set token=null,gpsKey=null,location=null,located=null,expires=null where expires<=?",
    Date.now(),
  );
  run("delete from arrivals where at<?", Date.now() - 2419200000);
  run(
    "delete from alert_checks where alert in (select id from alerts where expiresAt<?)",
    Date.now() - 7 * 86400000,
  );
  run("delete from alerts where expiresAt<?", Date.now() - 7 * 86400000);
}, 60000).unref();
const limit = (n: number) => rateLimit({ windowMs: 60000, limit: n });
app.use("/api", limit(120), express.json({ limit: "12kb" }));
app.use(["/api/register", "/api/login"], limit(10));
app.use(
  [
    "/api/report",
    "/api/alert",
    "/api/alertcheck",
    "/api/feedback",
    "/api/tip",
    "/api/vote",
    "/api/flag",
    "/api/search",
    "/api/plan",
  ],
  limit(30),
);

const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const str = z.string().trim().min(1).max(160),
  id = z.int().positive();
const point = z.tuple([z.number(), z.number()]).refine(inside);
const place = z.object({ name: z.string().min(1).max(600), p: point });
const service = z
  .array(str)
  .length(3)
  .transform((v) => JSON.stringify(v.map((x) => x.toLowerCase())));
app.post("/api/:action", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const b = req.body,
    k = req.params.action,
    now = Date.now();
  const fail = (message: string) => res.status(400).json({ message });
  const send = (d: unknown = {}) => res.json(d);
  if (
    !req.is("application/json") ||
    req.headers["sec-fetch-site"] === "cross-site" ||
    !b
  )
    return fail("Invalid request");
  const sid = digest(
    req.headers.cookie?.match(/(?:^|; )mitra=([a-f0-9]+)/)?.[1] || "",
  );
  const user = get(
    "select user from sessions where token=? and expires>?",
    sid,
    now,
  )?.user;
  const mod = !!user && String(user) === process.env.MODERATOR_ID;
  try {
    let ready = true;
    if (k === "config" && b.probe && otp) {
      try {
        const response = await fetch(
          process.env.OTP_URL || "http://127.0.0.1:8080/otp/gtfs/v1",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ query: "{agencies{gtfsId}}" }),
            signal: AbortSignal.timeout(2500),
          },
        );
        const agencies = (await response.json()).data?.agencies;
        ready = !!agencies?.length;
      } catch {
        ready = false;
      }
    }
    if (k === "config")
      return send({
        live,
        otp,
        ready,
        key: live ? process.env.GOOGLE_BROWSER_KEY : null,
        user,
        mod,
      });
    if (k === "address") return send(await address(str.parse(b.q)));
    if (otp && k === "positions")
      return send(await positions(z.array(str).max(10).parse(b.ids)));
    if (k === "search") return send(await search(str.parse(b.q)));
    if (k === "plan") {
      const { a, c, time, when, order, auto } = z
        .object({
          a: place,
          c: place,
          time: z.int().optional(),
          when: z.enum(["Now", "Depart at", "Arrive by"]),
          order: str,
          auto: z.boolean(),
        })
        .parse(b);
      const routes = await plan(
        a,
        c,
        when === "Now" ? now + 3000 : id.parse(time),
        when === "Arrive by",
        order,
        auto,
        z.array(str).max(6).optional().parse(b.modes),
      );
      for (const r of routes) {
        const rides = r.legs.filter((l) => l.mode !== "Walk");
        for (const leg of rides) {
          if (leg.mode !== "Bus" || !leg.head || !leg.from) continue;
          const key = service.safeParse([leg.line, leg.head, leg.from]);
          if (key.success)
            leg.community = evidence(
              all(
                "select at,user,kind,delay from arrivals where service=? and at>?",
                key.data,
                now - 2419200000,
              ) as { at: number; user: number }[],
            );
        }
        r.score = reliability(r);
        const rKey = routeKeyOf(r.legs);
        const fRows = all(
          "select user,rating,verdict,tags,at from feedback where routeKey=? and at>? order by at desc limit 500",
          rKey,
          now - 180 * 86400000,
        ) as any[];
        if (fRows.length)
          r.feedback = summarizeFeedback(
            rKey,
            fRows.map((x) => ({
              user: x.user,
              rating: x.rating,
              verdict: x.verdict,
              tags: (() => {
                try {
                  return JSON.parse(x.tags || "[]");
                } catch {
                  return [];
                }
              })(),
              at: x.at,
            })),
            now,
          );
      }
      return send(routes);
    }
    if (k === "lookup") {
      const pid = str.parse(b.id);
      if (!live) return fail("Switch to Google to resolve this place");
      const r = await fetch(
        "https://places.googleapis.com/v1/places/" + encodeURIComponent(pid),
        {
          headers: {
            "X-Goog-Api-Key": process.env.GOOGLE_SERVER_KEY || "",
            "X-Goog-FieldMask": "location",
          },
          signal: AbortSignal.timeout(8000),
        },
      );
      if (!r.ok) return fail("Saved place unavailable");
      const { location: l } = await r.json();
      return send({
        id: pid,
        name: "Saved start",
        p: [l.latitude, l.longitude],
      });
    }
    return await account({
      k,
      b,
      user,
      mod,
      sid,
      now,
      secure: process.env.NODE_ENV === "production",
      get,
      all,
      run,
      derive: (password, salt) => scryptSync(password, salt, 64),
      setCookie: (key, options) => {
        if (key) res.cookie("mitra", key, options);
        else res.clearCookie("mitra");
      },
      send,
      fail: (message, status = 400) => res.status(status).json({ message }),
    });
  } catch (e) {
    return fail(
      e instanceof z.ZodError
        ? "Check required fields and Bengaluru bounds"
        : e instanceof Error &&
            /^(Google|Address|Routing|Quota|Outside|Incomplete)/.test(e.message)
          ? e.message
          : "Request failed. Check input or retry later.",
    );
  }
});
app.use(express.static("dist"));
if (import.meta.main) app.listen(Number(process.env.PORT || 3000), "127.0.0.1");
