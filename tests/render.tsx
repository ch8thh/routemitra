import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Settings, Reports } from "../src/client/Commute.tsx";
import { Spending, Tips, Trip } from "../src/client/ui.tsx";
import { FeedbackForm, FeedbackSummaryBlock } from "../src/client/Feedback.tsx";
import { JourneyOptions } from "../src/client/Journey.tsx";
import { route, summarizeFeedback } from "../src/shared/core.ts";
export function markup() {
  const r = route(
    [
      {
        mode: "Bus",
        line: "500D",
        from: "Indiranagar",
        to: "Majestic",
        head: "Majestic",
        start: 0,
        end: 100000,
        path: [],
        meters: 100,
      },
    ],
    30,
    0,
    "test",
  );
  const summary = summarizeFeedback(
    "bus|500d|indiranagar|majestic",
    [1, 2, 3].map((user) => ({
      user,
      rating: 5,
      verdict: "Recommend" as const,
      tags: ["On time"],
      at: 1000,
    })),
    2000,
  );
  return renderToStaticMarkup(
    createElement(
      "main",
      null,
      <Settings standalone />,
      <Reports user service={["", "", ""]} />,
      <Spending rows={[]} budget={50000} />,
      <Tips user campus="MSRIT" />,
      <FeedbackSummaryBlock summary={summary} />,
      <FeedbackForm
        journey={{ id: 7, route: r, at: 1000, campus: "MSRIT" }}
        campus="MSRIT"
        onProfile={() => {}}
        onSubmitted={() => {}}
      />,
      <JourneyOptions
        options={[{ r, labels: "Fastest · Cheapest" }]}
        open
        selected={0}
        onSelect={() => {}}
        from="A"
        to="B"
      />,
      <Trip
        owner={1}
        trip={{ id: 1, status: "On trip" }}
        r={r}
        refresh={() => {}}
        report={() => {}}
        complete={() => {}}
      />,
    ),
  );
}
