import express from "express";
import { rateLimit } from "express-rate-limit";
import { DatabaseSync } from "node:sqlite";
import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { campuses, evidence, ist } from "../shared/core.ts";
import { positions, address } from "./otp.ts";
import { search, plan, live, otp, inside } from "./provider.ts";
const db = new DatabaseSync(process.env.DB || "mitra.db");
const get = (sql: string, ...p: (string | number)[]): any =>
  db.prepare(sql).get(...p);
const all = (sql: string, ...p: (string | number)[]) =>
  db.prepare(sql).all(...p);
const run = (sql: string, ...p: (string | number | null)[]) =>
  db.prepare(sql).run(...p);
if (!get("pragma user_version").user_version)
  db.exec("BEGIN;" + readFileSync("migrations/001.sql", "utf8") + "COMMIT;");
const app = express();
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
    "update trips set token=null,location=null,located=null,expires=null where expires<=?",
    Date.now(),
  );
  run("delete from arrivals where at<?", Date.now() - 604800000);
}, 60000).unref();
const limit = (n: number) => rateLimit({ windowMs: 60000, limit: n });
app.use("/api", limit(120), express.json({ limit: "12kb" }));
app.use(["/api/register", "/api/login"], limit(10));
app.use(
  [
    "/api/report",
    "/api/tip",
    "/api/vote",
    "/api/flag",
    "/api/search",
    "/api/plan",
  ],
  limit(30),
);
const token = () => randomBytes(32).toString("hex");
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const str = z.string().trim().min(1).max(160),
  id = z.int().positive();
const point = z.tuple([z.number(), z.number()]).refine(inside);
const place = z.object({ name: z.string().min(1).max(600), p: point });
const campus = str.refine((s) => campuses.some((c) => c.name === s));
const service = z
  .array(str)
  .length(3)
  .transform((v) => JSON.stringify(v.map((x) => x.toLowerCase())));
const home = z.union([z.object({ id: str }), place]);
const clean = (s: string) => s.trim().toLowerCase();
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
    if (otp && k === "address") return send(await address(str.parse(b.q)));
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
                "select at,user from arrivals where service=? and at>?",
                key.data,
                now - 604800000,
              ) as { at: number; user: number }[],
            );
        }
        if (rides.length && rides.every((l) => l.community?.score != null))
          r.score = Math.min(...rides.map((l) => l.community!.score!));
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
    if (k === "shared") {
      const t = get(
        "select status,at,location,located,expires from trips where token=? and expires>?",
        digest(str.parse(b.token)),
        now,
      );
      return t ? send(t) : fail("Link expired or revoked");
    }
    if (k === "tips")
      return send(
        all(
          `select id,topic,body,at,hidden,user=? as mine,(select count(*) from votes where tip=id) as votes,exists(select 1 from votes where tip=id and user=?) as voted,(select count(*) from flags where tip=id)*? as flags from tips where campus=? and (hidden=0 or ?) order by at desc`,
          user || 0,
          user || 0,
          +mod,
          campus.parse(b.campus),
          +mod,
        ),
      );
    if (k === "evidence")
      return send(
        evidence(
          all(
            "select at,user from arrivals where service=? and at>?",
            service.parse(b.service),
            now - 604800000,
          ) as { at: number; user: number }[],
        ),
      );
    if (k === "login" || k === "register") {
      const email = z.email().max(200).parse(clean(b.email)),
        password = z.string().min(10).max(128).parse(b.password);
      let u = get("select * from users where email=?", email);
      const salt = u?.hash.split(".")[0] || token(),
        hash = scryptSync(password, salt, 64);
      if (k === "register" && !u)
        u = {
          id: Number(
            run(
              "insert into users(email,hash) values(?,?)",
              email,
              salt + "." + hash.toString("hex"),
            ).lastInsertRowid,
          ),
        };
      else if (
        k === "register" ||
        !u ||
        !timingSafeEqual(hash, Buffer.from(u.hash.split(".")[1], "hex"))
      )
        return fail("Account unavailable or credentials incorrect");
      const key = token();
      run(
        "insert into sessions values(?,?,?)",
        digest(key),
        u.id,
        now + 604800000,
      );
      res.cookie("mitra", key, {
        httpOnly: true,
        sameSite: "strict",
        secure: process.env.NODE_ENV === "production",
        maxAge: 604800000,
      });
      return send();
    }
    if (!user) return res.status(401).json({ message: "Sign in first" });
    const own = [b.id ? id.parse(b.id) : 0, user] as [number, number];
    switch (k) {
      case "logout":
        run("delete from sessions where token=?", sid);
        res.clearCookie("mitra");
        break;
      case "me":
        return send({
          pref: get("select * from preferences where user=?", user),
          expenses: all(
            "select * from expenses where user=? order by day desc",
            user,
          ),
          trip: get(
            "select id,status,at,expires,located from trips where user=? and status not in ('Ended','Arrived')",
            user,
          ),
        });
      case "save":
        run(
          "replace into preferences values(?,?,?,?)",
          user,
          JSON.stringify(home.parse(b.home)),
          campus.parse(b.campus),
          b.service ? service.parse(b.service) : null,
        );
        break;
      case "forget":
        run("delete from preferences where user=?", user);
        break;
      case "expense": {
        const { day, mode, paise } = z
          .object({
            day: z.iso.date().refine((d) => d <= ist().slice(0, 10)),
            mode: z.enum(["Bus", "Metro", "Auto", "Mixed", "Walk"]),
            paise: z.int().min(0).max(10000000),
          })
          .parse(b);
        if (b.id)
          run(
            "update expenses set day=?,mode=?,paise=? where id=? and user=?",
            day,
            mode,
            paise,
            ...own,
          );
        else
          run(
            "insert into expenses(user,day,mode,paise) values(?,?,?,?)",
            user,
            day,
            mode,
            paise,
          );
        break;
      }
      case "remove":
        run("delete from expenses where id=? and user=?", ...own);
        break;
      case "tip": {
        const values = [
          campus.parse(b.campus),
          str.parse(b.topic),
          z.string().trim().min(3).max(500).parse(b.body),
          now,
        ];
        if (b.id)
          run(
            "update tips set campus=?,topic=?,body=?,at=? where id=? and user=? and hidden=0",
            ...values,
            ...own,
          );
        else
          run(
            "insert into tips(campus,topic,body,at,user) values(?,?,?,?,?)",
            ...values,
            user,
          );
        break;
      }
      case "delete":
        run("delete from tips where id=? and user=?", ...own);
        break;
      case "vote":
      case "flag": {
        if (!get("select id from tips where id=? and hidden=0", own[0]))
          return fail("Tip unavailable");
        if (k === "flag")
          run("insert or ignore into flags values(?,?)", ...own);
        else if (b.undo)
          run("delete from votes where tip=? and user=?", ...own);
        else run("insert or ignore into votes values(?,?)", ...own);
        break;
      }
      case "moderate": {
        if (!mod) return fail("Moderator only");
        const hidden = +z.boolean().parse(b.hidden);
        run("update tips set hidden=? where id=?", hidden, own[0]);
        run("insert into moderation values(?,?,?,?)", ...own, now, hidden);
        break;
      }
      case "report": {
        const key = service.parse(b.service);
        if (
          get(
            "select 1 from arrivals where user=? and (at>? or (service=? and at>?))",
            user,
            now - 60000,
            key,
            now - 300000,
          )
        )
          return fail(
            "Duplicate or too soon. Wait five minutes for this stop.",
          );
        run("insert into arrivals values(?,?,?)", user, key, now);
        run("delete from arrivals where at<?", now - 604800000);
        break;
      }
      case "start":
        run(
          "update trips set status='Ended',token=null,location=null where user=?",
          user,
        );
        return send({
          id: Number(
            run(
              "insert into trips(user,status,at) values(?,'On trip',?)",
              user,
              now,
            ).lastInsertRowid,
          ),
        });
      default: {
        const t = get(
          "select * from trips where id=? and user=? and status not in ('Ended','Arrived')",
          ...own,
        );
        if (!t) return fail("No active trip");
        if (k === "share") {
          const key = token();
          run(
            "update trips set token=?,expires=?,location=null,located=null where id=?",
            digest(key),
            now + 7200000,
            t.id,
          );
          return send({ token: key });
        }
        if (k === "locate" && t.token && t.expires > now)
          run(
            "update trips set location=?,located=? where id=?",
            JSON.stringify(point.parse(b.p)),
            now,
            t.id,
          );
        else if (k === "check")
          run(
            "update trips set status='Checked in',at=? where id=?",
            now,
            t.id,
          );
        else if (["end", "arrive", "revoke"].includes(k))
          run(
            "update trips set token=null,expires=null,location=null,located=null,status=?,at=? where id=?",
            k === "end" ? "Ended" : k === "arrive" ? "Arrived" : t.status,
            now,
            t.id,
          );
        else return fail("Sharing inactive");
      }
    }
    return send();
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
app.listen(Number(process.env.PORT || 3000), "127.0.0.1");
