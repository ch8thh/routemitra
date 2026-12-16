// Deliberately restricted to the disposable local Wrangler instance.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const origin = "http://127.0.0.1:8787/api/";
let cookie = "";
async function post(action, body = {}, expected = 200) {
  const res = await fetch(origin + action, {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, expected, action);
  cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie;
  return res.json();
}
assert.equal((await post("config")).browser, true);
const credentials = {
  email: randomUUID() + "@example.org",
  password: randomUUID(),
};
await post("register", credentials);
await post("logout");
await post("login", credentials);
const campus = "MSRIT",
  service = ["Test", "Direction", "Board"];
await post("profile", {
  name: "Test student",
  branch: "CS",
  year: 2,
  publish: true,
  review: true,
  modes: ["Walk", "Bus"],
  classes: Array(7).fill(""),
  budget: 25000,
  buffer: 10,
  evening: "20:00",
});
await post("save", { campus, home: { name: "Test", p: [13, 77.5] }, service });
await post("tip", { campus, topic: "Campus", body: "Test advice" });
await post("report", { service, kind: "Crowded" });
await post("report", { service, kind: "Crowded" }, 400);
const trip = await post("start");
const link = await post("share", trip);
const consent = await post("publish", trip);
await post("locate", { ...trip, ...consent, p: [13, 77.5] });
await post("unlocate", trip);
assert.equal((await post("shared", link)).location, null);
await post("arrive", trip);
await post("shared", link, 400);
const cost = { day: "2025-01-01", mode: "Bus", paise: 1000, journey: trip.id };
await post("expense", cost);
await post("expense", cost, 400);
const me = await post("me");
assert.equal(me.expenses.length, 1);
assert.equal(me.profile.budget, 25000);
assert.equal(me.pref.campus, campus);
cookie = "";
assert.equal(
  (await post("observations", { services: [service] }))[0].reports[0].kind,
  "Crowded",
);
const author = JSON.parse((await post("tips", { campus }))[0].author);
assert.equal(author.verified, 0);
assert.equal(author.email, undefined);
assert.equal(author.home, undefined);
console.log(
  "Local D1 account, community, trip sharing and expense checks passed",
);
