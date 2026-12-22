import { z } from "zod";
import { timingSafeEqual, randomBytes, createHash } from "node:crypto";
import {
  ALERT_KINDS,
  ALERT_MAX_TTL_MS,
  campuses,
  DELAY_TTL_MS,
  evidence,
  FEEDBACK_TAGS,
  FEEDBACK_VERDICTS,
  ist,
  routeKeyOf,
  routeLabelOf,
  summarizeFeedback,
  type FeedbackLeg,
  type Point,
} from "../shared/core.ts";
const inside = ([a, b]: Point) =>
  a >= 12.7 && a <= 13.3 && b >= 77.3 && b <= 77.9;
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
const feedbackLeg = z.object({
  mode: z.enum(["Bus", "Metro", "Walk", "Auto", "Other"]),
  line: z.string().trim().min(1).max(80),
  from: str,
  to: str,
  head: z.string().trim().max(160).optional(),
  routeId: z.string().trim().max(160).optional(),
  stopId: z.string().trim().max(160).optional(),
  exitId: z.string().trim().max(160).optional(),
});
function parseJsonArray<T>(raw: unknown): T[] {
  if (typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function parseFeedbackProfile(raw: unknown): { name: string; year: number } | undefined {
  if (typeof raw !== "string") return;
  try {
    const p = JSON.parse(raw);
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(60),
        year: z.int().min(1).max(5),
      })
      .safeParse(p);
    return parsed.success ? parsed.data : undefined;
  } catch {
    return;
  }
}

type Param = string | number | null;
type Context = {
  k: string;
  b: any;
  user?: number;
  mod: boolean;
  sid: string;
  now: number;
  secure: boolean;
  get: (sql: string, ...p: Param[]) => any;
  all: (sql: string, ...p: Param[]) => any;
  run: (sql: string, ...p: Param[]) => any;
  derive: (password: string, salt: string) => Buffer | Promise<Buffer>;
  setCookie: (value: string, options?: any) => void;
  send: (v?: unknown) => unknown;
  fail: (message: string, status?: number) => unknown;
};
export async function account({
  k,
  b,
  user,
  mod,
  sid,
  now,
  secure,
  get,
  all,
  run,
  derive,
  setCookie,
  send,
  fail,
}: Context) {
  if (k === "shared") {
    const t = await get(
      "select eta,status,at,location,located,expires from trips where token=? and expires>?",
      digest(str.parse(b.token)),
      now,
    );
    return t ? send(t) : fail("Link expired or revoked");
  }
  if (k === "tips")
    return send(
      await all(
        `select tips.id,topic,body,at,hidden,context,
case when json_extract(profile,'$.publish') then json_object('name',json_extract(profile,'$.name'),'branch',json_extract(profile,'$.branch'),'year',json_extract(profile,'$.year'),'graduation',json_extract(profile,'$.graduation'),'verified',verified) end author,
tips.user=? as mine,(select count(*) from votes where tip=tips.id) as votes,exists(select 1 from votes where tip=tips.id and user=?) as voted,(select count(*) from flags where tip=tips.id)*? as flags from tips join users on users.id=tips.user where campus=? and (hidden=0 or ?) order by at desc`,
        user || 0,
        user || 0,
        +mod,
        campus.parse(b.campus),
        +mod,
      ),
    );
  if (k === "alerts") {
    const selectedCampus = campus.parse(b.campus || "MSRIT");
    const rows = await all(
      `select a.id,a.campus,a.place,a.lat,a.lon,a.kind,a.delay,a.note,a.authorName,a.authorYear,a.createdAt,a.lastConfirmedAt,a.expiresAt,
      (select count(*) from alert_checks c where c.alert=a.id and c.vote='still') as stillCount,
      (select count(*) from alert_checks c where c.alert=a.id and c.vote='cleared') as clearedCount,
      (select c.vote from alert_checks c where c.alert=a.id and c.user=?) as myVote
      from alerts a where a.campus=? and a.status='active' and a.expiresAt>? order by a.lastConfirmedAt desc limit 60`,
      user || 0,
      selectedCampus,
      now,
    );
    return send(
      rows.map((r: any) => ({
        id: r.id,
        campus: r.campus,
        place: r.place,
        lat: r.lat,
        lon: r.lon,
        kind: r.kind,
        delay: r.delay ?? undefined,
        note: r.note ?? undefined,
        author:
          r.authorName && r.authorYear
            ? { name: r.authorName, year: r.authorYear }
            : undefined,
        createdAt: r.createdAt,
        lastConfirmedAt: r.lastConfirmedAt,
        expiresAt: r.expiresAt,
        stillCount: Number(r.stillCount || 0),
        clearedCount: Number(r.clearedCount || 0),
        myVote: r.myVote ?? undefined,
      })),
    );
  }
  if (k === "feedbacks") {
    const selectedCampus = campus.parse(b.campus || "MSRIT");
    const routeFilter = b.routeKey ? z.string().trim().min(1).max(500).parse(b.routeKey) : undefined;
    const limit = b.limit == null ? 60 : z.int().min(1).max(120).parse(b.limit);
    const rawRows = await all(
      routeFilter
        ? "select id,user,campus,routeKey,routeLabel,legs,affected,rating,verdict,tags,note,authorName,authorYear,at from feedback where campus=? and routeKey=? and at>? order by at desc limit 500"
        : "select id,user,campus,routeKey,routeLabel,legs,affected,rating,verdict,tags,note,authorName,authorYear,at from feedback where campus=? and at>? order by at desc limit 500",
      ...(routeFilter
        ? [selectedCampus, routeFilter, now - 180 * 86400000]
        : [selectedCampus, now - 180 * 86400000]),
    );
    const grouped = new Map<string, { routeLabel: string; legs: FeedbackLeg[]; rows: any[] }>();
    for (const r of rawRows) {
      const existing = grouped.get(r.routeKey);
      const parsedTags = parseJsonArray<string>(r.tags);
      const row = {
        user: r.user,
        rating: r.rating,
        verdict: r.verdict,
        tags: parsedTags,
        at: r.at,
      };
      if (existing) existing.rows.push(row);
      else
        grouped.set(r.routeKey, {
          routeLabel: r.routeLabel,
          legs: parseJsonArray<FeedbackLeg>(r.legs),
          rows: [row],
        });
    }
    const summaries = [...grouped.entries()]
      .map(([routeKey, group]) => ({
        ...summarizeFeedback(routeKey, group.rows, now),
        routeLabel: group.routeLabel,
        legs: group.legs,
      }))
      .sort(
        (a, b) =>
          b.riders - a.riders ||
          b.adjustedRating - a.adjustedRating ||
          (b.latest ?? 0) - (a.latest ?? 0),
      );
    const items = rawRows.slice(0, limit).map((r: any) => ({
      id: r.id,
      campus: r.campus,
      routeKey: r.routeKey,
      routeLabel: r.routeLabel,
      legs: parseJsonArray<FeedbackLeg>(r.legs),
      affected: parseJsonArray<number>(r.affected),
      rating: r.rating,
      verdict: r.verdict,
      tags: parseJsonArray<string>(r.tags),
      note: r.note ?? undefined,
      author: { name: r.authorName, year: r.authorYear },
      at: r.at,
      ...(user && r.user === user ? { mine: true } : {}),
    }));
    return send({ summaries, items });
  }
  if (k === "rankings") {
    const keys = z
      .array(z.string().trim().min(1).max(500))
      .max(32)
      .parse(b.routeKeys ?? []);
    const selectedCampus = b.campus ? campus.parse(b.campus) : undefined;
    if (!keys.length) return send({});
    const rows = await all(
      "select routeKey,user,rating,verdict,tags,at from feedback where " +
        (selectedCampus ? "campus=? and " : "") +
        "routeKey in (" +
        keys.map(() => "?").join(",") +
        ") and at>? order by at desc limit 1500",
      ...(selectedCampus ? [selectedCampus, ...keys] : keys),
      now - 180 * 86400000,
    );
    const grouped = new Map<string, any[]>();
    for (const r of rows) {
      const list = grouped.get(r.routeKey) ?? [];
      list.push({
        user: r.user,
        rating: r.rating,
        verdict: r.verdict,
        tags: parseJsonArray<string>(r.tags),
        at: r.at,
      });
      grouped.set(r.routeKey, list);
    }
    const result: Record<string, ReturnType<typeof summarizeFeedback>> = {};
    for (const [key, list] of grouped.entries())
      result[key] = summarizeFeedback(key, list, now);
    return send(result);
  }
  if (k === "observations" || k === "evidence") {
    const keys = z
      .array(service)
      .max(32)
      .parse(k === "evidence" ? [b.service] : b.services);
    const targets = z
      .array(z.int().min(0).max(8640000000000000))
      .max(32)
      .optional()
      .parse(b.targets);
    const refs = z
      .array(z.object({ route: str, from: str }).nullish())
      .max(32)
      .optional()
      .parse(b.refs);
    if (!keys.length) return send([]);
    const rows = await all(
      "select service,user,at,kind,delay,routeId,stopId,nearby from arrivals where service in (" +
        keys.map(() => "?").join(",") +
        ") and at>? order by at desc limit 3000",
      ...keys,
      now - 2419200000,
    );
    const values = keys.map((key, i) =>
      evidence(
        rows.filter(
          (r: any) =>
            r.service === key &&
            (!refs?.[i] ||
              !r.routeId ||
              (r.routeId === refs[i]?.route && r.stopId === refs[i]?.from)),
        ),
        now,
        targets?.[i],
      ),
    );
    return send(k === "evidence" ? values[0] : values);
  }
  if (k === "login" || k === "register") {
    const remember = z.boolean().default(false).parse(b.remember);
    const ttl = (remember ? 30 : 1) * 86400000;
    const email = z.email().max(200).parse(clean(b.email)),
      password = z.string().min(10).max(128).parse(b.password);
    let u = await get("select * from users where email=?", email);
    const salt = u?.hash.split(".")[0] || token(),
      hash = await derive(password, salt);
    if (k === "register" && !u)
      u = {
        id: Number(
          (
            await run(
              "insert into users(email,hash) values(?,?)",
              email,
              salt + "." + hash.toString("hex"),
            )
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
    await run(
      "insert into sessions values(?,?,?)",
      digest(key),
      u.id,
      now + ttl,
    );
    setCookie(key, {
      httpOnly: true,
      sameSite: "strict",
      secure,
      ...(remember ? { maxAge: ttl } : {}),
    });
    return send();
  }
  if (!user) return fail("Sign in first", 401);
  const own = [b.id ? id.parse(b.id) : 0, user] as [number, number];
  switch (k) {
    case "logout":
      await run("delete from sessions where token=?", sid);
      setCookie("");
      break;
    case "profile": {
      const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
      const profile = z
        .object({
          name: str.max(60),
          branch: str.max(80),
          year: z.int().min(1).max(5),
          graduation: z.int().min(2000).max(2100).optional(),
          publish: z.boolean(),
          modes: z
            .array(z.enum(["Bus", "Metro", "Walk", "Auto"]))
            .min(1)
            .max(4),
          budget: z.int().min(0).max(100000000).optional(),
          classes: z.array(z.union([clock, z.literal("")])).length(7),
          buffer: z.int().min(0).max(180),
          evening: clock,
          review: z.boolean(),
        })
        .parse(b);
      const data = JSON.stringify(profile);
      await run(
        "update users set verified=case when json_extract(profile,'$.year')=? and json_extract(profile,'$.name')=? and json_extract(profile,'$.branch')=? and json_extract(profile,'$.graduation') is ? and ? then verified else 0 end,profile=? where id=?",
        profile.year,
        profile.name,
        profile.branch,
        profile.graduation ?? null,
        +profile.review,
        data,
        user,
      );
      break;
    }
    case "reviews":
      if (!mod) return fail("Moderator only", 403);
      return send(
        await all(
          "select id,verified,json_extract(profile,'$.name') name,json_extract(profile,'$.year') year,json_extract(profile,'$.branch') branch from users where json_extract(profile,'$.review') and json_extract(profile,'$.year')>=2",
        ),
      );
    case "verify":
      if (!mod || own[0] === user)
        return fail("Independent moderator required", 403);
      await run(
        "update users set verified=? where id=? and json_extract(profile,'$.review') and json_extract(profile,'$.year')>=2 and json_extract(profile,'$.name')=? and json_extract(profile,'$.branch')=? and json_extract(profile,'$.year')=?",
        +z.boolean().parse(b.approve),
        own[0],
        str.parse(b.name),
        str.parse(b.branch),
        id.parse(b.year),
      );
      break;
    case "me": {
      const pendingFeedback = await all(
        "select id,status,at from trips where user=? and status='Arrived' and not exists(select 1 from feedback where feedback.user=trips.user and feedback.journey=trips.id) order by at desc limit 10",
        user,
      );
      const feedbackCount = Number(
        (await get("select count(*) as n from feedback where user=?", user))?.n || 0,
      );
      return send({
        reviewId: (
          await get(
            "select id from users where id=? and json_extract(profile,'$.review')",
            user,
          )
        )?.id,
        profile:
          JSON.parse(
            (await get("select profile from users where id=?", user))
              ?.profile || "null",
          ) ?? undefined,
        pref: await get("select * from preferences where user=?", user),
        expenses: await all(
          "select * from expenses where user=? order by day desc",
          user,
        ),
        trip: await get(
          "select id,status,at,expires,located from trips where user=? and status not in ('Ended','Arrived')",
          user,
        ),
        ...(pendingFeedback.length ? { pendingFeedback } : {}),
        ...(feedbackCount > 0 ? { feedbackCount } : {}),
      });
    }
    case "save":
      await run(
        "replace into preferences values(?,?,?,?)",
        user,
        JSON.stringify(home.parse(b.home)),
        campus.parse(b.campus),
        b.service ? service.parse(b.service) : null,
      );
      break;
    case "forget":
      await run("delete from preferences where user=?", user);
      break;
    case "expense": {
      const { day, mode, paise } = z
        .object({
          day: z.iso.date().refine((d) => d <= ist().slice(0, 10)),
          mode: z.enum(["Bus", "Metro", "Auto", "Mixed", "Walk"]),
          paise: z.int().min(0).max(10000000),
        })
        .parse(b);
      const journey = b.journey == null ? null : id.parse(b.journey);
      if (
        journey &&
        (b.id ||
          !(await get(
            "select 1 from trips where id=? and user=? and status in ('Ended','Arrived')",
            journey,
            user,
          )))
      )
        return fail("Completed trip required");
      if (b.id)
        await run(
          "update expenses set day=?,mode=?,paise=? where id=? and user=?",
          day,
          mode,
          paise,
          ...own,
        );
      else if (
        !(await get(
          "insert into expenses(journey,user,day,mode,paise) values(?,?,?,?,?) on conflict(user,journey) do nothing returning id",
          journey,
          user,
          day,
          mode,
          paise,
        ))
      )
        return fail("Trip already logged");
      break;
    }
    case "remove":
      await run("delete from expenses where id=? and user=?", ...own);
      break;
    case "tip": {
      const values = [
        b.context ? str.parse(b.context) : null,
        campus.parse(b.campus),
        str.parse(b.topic),
        z.string().trim().min(3).max(500).parse(b.body),
        now,
      ];
      if (b.id)
        await run(
          "update tips set context=?,campus=?,topic=?,body=?,at=? where id=? and user=? and hidden=0",
          ...values,
          ...own,
        );
      else
        await run(
          "insert into tips(context,campus,topic,body,at,user) values(?,?,?,?,?,?)",
          ...values,
          user,
        );
      break;
    }
    case "delete":
      await run("delete from tips where id=? and user=?", ...own);
      break;
    case "vote":
    case "flag": {
      if (!(await get("select id from tips where id=? and hidden=0", own[0])))
        return fail("Tip unavailable");
      if (k === "flag")
        await run("insert or ignore into flags values(?,?)", ...own);
      else if (b.undo)
        await run("delete from votes where tip=? and user=?", ...own);
      else await run("insert or ignore into votes values(?,?)", ...own);
      break;
    }
    case "moderate": {
      if (!mod) return fail("Moderator only");
      const hidden = +z.boolean().parse(b.hidden);
      await run("update tips set hidden=? where id=?", hidden, own[0]);
      await run("insert into moderation values(?,?,?,?)", ...own, now, hidden);
      break;
    }
    case "alert": {
      const input = z
        .object({
          campus: campus.default("MSRIT"),
          place: z.string().trim().min(2).max(120),
          p: point,
          kind: z.enum(ALERT_KINDS),
          delay: z.int().min(1).max(180).optional(),
          note: z.string().trim().max(240).optional(),
        })
        .parse(b);
      const placeKey = input.place
        .toLowerCase()
        .replace(/[^a-z0-9\u0c80-\u0cff\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      const recentAny = await get(
        "select 1 from alerts where user=? and createdAt>?",
        user,
        now - 60000,
      );
      if (recentAny)
        return fail("Wait a minute between road alerts.", 429);
      const dupRecent = await get(
        "select 1 from alerts where user=? and placeKey=? and kind=? and createdAt>?",
        user,
        placeKey,
        input.kind,
        now - 600000,
      );
      if (dupRecent)
        return fail(
          "You recently posted this alert. Wait 10 minutes before reposting.",
          429,
        );
      const dailyCount = Number(
        (
          await get(
            "select count(*) as n from alerts where user=? and createdAt>?",
            user,
            now - 86400000,
          )
        )?.n || 0,
      );
      if (dailyCount >= 8)
        return fail("Daily alert limit reached. Try again tomorrow.", 429);
      const author = parseFeedbackProfile(
        (await get("select profile from users where id=?", user))?.profile,
      );
      const expiresAt = now + DELAY_TTL_MS;
      const inserted = await get(
        "insert into alerts(user,campus,place,placeKey,lat,lon,kind,delay,note,authorName,authorYear,createdAt,lastConfirmedAt,expiresAt,status) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,'active') returning id",
        user,
        input.campus,
        input.place,
        placeKey,
        input.p[0],
        input.p[1],
        input.kind,
        input.delay ?? null,
        input.note ? input.note : null,
        author?.name ?? null,
        author?.year ?? null,
        now,
        now,
        expiresAt,
      );
      const alertId = Number(inserted.id);
      await run(
        "insert into alert_checks(alert,user,vote,at) values(?,?,'still',?) on conflict(alert,user) do update set vote='still',at=excluded.at",
        alertId,
        user,
        now,
      );
      await run(
        "delete from alert_checks where alert in (select id from alerts where expiresAt<?)",
        now - 7 * 86400000,
      );
      await run("delete from alerts where expiresAt<?", now - 7 * 86400000);
      return send({
        id: alertId,
        campus: input.campus,
        place: input.place,
        lat: input.p[0],
        lon: input.p[1],
        kind: input.kind,
        delay: input.delay,
        note: input.note || undefined,
        author,
        createdAt: now,
        lastConfirmedAt: now,
        expiresAt,
        stillCount: 1,
        clearedCount: 0,
        myVote: "still",
      });
    }
    case "alertcheck": {
      const input = z
        .object({
          id,
          vote: z.enum(["still", "cleared"]),
        })
        .parse(b);
      const a = await get(
        "select id,user,createdAt,expiresAt,lastConfirmedAt,status from alerts where id=?",
        input.id,
      );
      if (!a || a.status !== "active" || a.expiresAt <= now)
        return fail("Alert already expired or cleared.");
      const prevVote = (
        await get(
          "select vote from alert_checks where alert=? and user=?",
          a.id,
          user,
        )
      )?.vote;
      await run(
        "insert into alert_checks(alert,user,vote,at) values(?,?,?,?) on conflict(alert,user) do update set vote=excluded.vote,at=excluded.at",
        a.id,
        user,
        input.vote,
        now,
      );
      const counts = await get(
        "select sum(case when vote='still' then 1 else 0 end) as stillCount, sum(case when vote='cleared' then 1 else 0 end) as clearedCount from alert_checks where alert=?",
        a.id,
      );
      const stillCount = Number(counts?.stillCount || 0);
      const clearedCount = Number(counts?.clearedCount || 0);
      let status: "active" | "cleared" = "active";
      let expiresAt = Number(a.expiresAt);
      let lastConfirmedAt = Number(a.lastConfirmedAt);
      // Only a NEW independent confirmation (non-author, not already 'still') extends expiry.
      if (
        input.vote === "still" &&
        user !== a.user &&
        prevVote !== "still"
      ) {
        expiresAt = Math.min(
          Number(a.createdAt) + ALERT_MAX_TTL_MS,
          now + DELAY_TTL_MS,
        );
        lastConfirmedAt = now;
        await run(
          "update alerts set lastConfirmedAt=?,expiresAt=? where id=?",
          now,
          expiresAt,
          a.id,
        );
      } else if (
        input.vote === "cleared" &&
        clearedCount >= 2 &&
        clearedCount >= stillCount
      ) {
        status = "cleared";
        await run("update alerts set status='cleared' where id=?", a.id);
      }
      return send({
        id: a.id,
        status,
        expiresAt,
        lastConfirmedAt,
        stillCount,
        clearedCount,
        myVote: input.vote,
      });
    }
    case "feedback": {
      const author = parseFeedbackProfile(
        (await get("select profile from users where id=?", user))?.profile,
      );
      if (!author)
        return fail(
          "Add your name and academic year in Profile before submitting route feedback.",
        );
      const input = z
        .object({
          journey: id,
          campus,
          legs: z.array(feedbackLeg).min(1).max(8),
          affected: z.array(z.int().min(0).max(7)).max(8).optional(),
          rating: z.int().min(1).max(5),
          verdict: z.enum(FEEDBACK_VERDICTS),
          tags: z.array(z.enum(FEEDBACK_TAGS)).max(5).optional(),
          note: z.string().trim().max(400).optional(),
        })
        .parse(b);
      const affected = [
        ...new Set(
          (input.affected ?? []).filter((idx) => idx < input.legs.length),
        ),
      ];
      const tags = [...new Set(input.tags ?? [])];
      const trip = await get(
        "select id,status from trips where id=? and user=?",
        input.journey,
        user,
      );
      if (!trip || trip.status !== "Arrived")
        return fail(
          "Mark your trip as arrived before submitting route feedback.",
        );
      const existing = await get(
        "select id from feedback where user=? and journey=?",
        user,
        input.journey,
      );
      if (existing)
        return fail("Feedback already submitted for this trip.", 409);
      const recentOne = await get(
        "select 1 from feedback where user=? and at>?",
        user,
        now - 60000,
      );
      if (recentOne)
        return fail("Wait a minute between feedback submissions.", 429);
      const dailyCount = Number(
        (
          await get(
            "select count(*) as n from feedback where user=? and at>?",
            user,
            now - 86400000,
          )
        )?.n || 0,
      );
      if (dailyCount >= 10)
        return fail("Daily feedback limit reached. Try again tomorrow.", 429);
      const routeKey = routeKeyOf(input.legs);
      const routeLabel = routeLabelOf(input.legs);
      const inserted = await get(
        "insert into feedback(user,journey,campus,routeKey,routeLabel,legs,affected,rating,verdict,tags,note,authorName,authorYear,at) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?) on conflict(user,journey) do nothing returning id",
        user,
        input.journey,
        input.campus,
        routeKey,
        routeLabel,
        JSON.stringify(input.legs),
        JSON.stringify(affected),
        input.rating,
        input.verdict,
        JSON.stringify(tags),
        input.note ? input.note : null,
        author.name,
        author.year,
        now,
      );
      if (!inserted)
        return fail("Feedback already submitted for this trip.", 409);
      const rows = await all(
        "select user,rating,verdict,tags,at from feedback where routeKey=? and campus=? and at>? order by at desc limit 500",
        routeKey,
        input.campus,
        now - 180 * 86400000,
      );
      return send({
        id: Number(inserted.id),
        routeKey,
        routeLabel,
        summary: summarizeFeedback(
          routeKey,
          rows.map((r: any) => ({
            user: r.user,
            rating: r.rating,
            verdict: r.verdict,
            tags: parseJsonArray<string>(r.tags),
            at: r.at,
          })),
          now,
        ),
      });
    }
    case "report": {
      const key = service.parse(b.service);
      const kind = z
        .enum(["Arrived", "Delayed", "Crowded", "Skipped stop"])
        .default("Arrived")
        .parse(b.kind);
      const ref = z.object({ route: str, from: str }).optional().parse(b.ref);
      const delay =
        kind === "Delayed" && b.delay != null
          ? z.int().min(1).max(180).parse(b.delay)
          : null;
      const inserted = await get(
        `insert into arrivals(user,service,at,kind,routeId,stopId,tripId,delay,nearby)
        select ?,?,?,?,?,?,?,?,? where not exists(select 1 from arrivals where user=? and
        (at>? or (kind=? and service=? and at>?))) returning at`,
        user,
        key,
        now,
        kind,
        ref?.route ?? null,
        ref?.from ?? null,
        b.tripId ? str.parse(b.tripId) : null,
        delay,
        +z.boolean().default(false).parse(b.nearby),
        user,
        now - 60000,
        kind,
        key,
        now - 300000,
      );
      if (!inserted)
        return fail(
          "Wait a minute between reports and five minutes for the same update.",
        );
      await run("delete from arrivals where at<?", now - 2419200000);
      break;
    }
    case "start": {
      const eta = b.eta
        ? z
            .int()
            .min(now)
            .max(now + 86400000)
            .parse(b.eta)
        : null;
      await run(
        "update trips set status='Ended',token=null,gpsKey=null,location=null,located=null,expires=null where user=? and status not in ('Ended','Arrived')",
        user,
      );
      return send({
        id: Number(
          (
            await run(
              "insert into trips(eta,user,status,at) values(?,?,'On trip',?)",
              eta,
              user,
              now,
            )
          ).lastInsertRowid,
        ),
      });
    }
    default: {
      const t = await get(
        "select * from trips where id=? and user=? and status not in ('Ended','Arrived')",
        ...own,
      );
      if (!t) return fail("No active trip");
      if (k === "share") {
        const key = token();
        if (
          !(await get(
            "update trips set token=?,expires=?,gpsKey=null,location=null,located=null where id=? and status not in ('Ended','Arrived') returning id",
            digest(key),
            now + 7200000,
            t.id,
          ))
        )
          return fail("No active trip");
        return send({ token: key });
      }
      if (k === "publish" && t.token && t.expires > now) {
        const key = token();
        await run(
          "update trips set gpsKey=? where id=? and token=? and expires>?",
          digest(key),
          t.id,
          t.token,
          now,
        );
        return send({ key });
      }
      if (
        k === "locate" &&
        t.token &&
        t.expires > now &&
        t.gpsKey &&
        digest(str.parse(b.key)) === t.gpsKey
      )
        await run(
          "update trips set location=?,located=? where id=? and token=? and gpsKey=? and expires>?",
          JSON.stringify(point.parse(b.p)),
          now,
          t.id,
          t.token,
          t.gpsKey,
          Date.now(),
        );
      else if (k === "unlocate")
        await run(
          "update trips set gpsKey=null,location=null,located=null where id=?",
          t.id,
        );
      else if (k === "check")
        await run(
          "update trips set status='Checked in',at=? where id=? and status not in ('Ended','Arrived')",
          now,
          t.id,
        );
      else if (["end", "arrive", "revoke"].includes(k))
        await run(
          "update trips set token=null,gpsKey=null,expires=null,location=null,located=null,status=?,at=? where id=? and status not in ('Ended','Arrived')",
          k === "end" ? "Ended" : k === "arrive" ? "Arrived" : t.status,
          now,
          t.id,
        );
      else return fail("Sharing inactive");
    }
  }
  return send();
}
