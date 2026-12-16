import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Settings, Reports } from "../src/client/Commute.tsx";
import { Spending, Tips, Trip } from "../src/client/ui.tsx";
import { JourneyOptions } from "../src/client/Journey.tsx";
import { route } from "../src/shared/core.ts";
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
  return renderToStaticMarkup(
    createElement(
      "main",
      null,
      <Settings />,
      <Reports user service={["", "", ""]} />,
      <Spending rows={[]} budget={50000} />,
      <Tips user campus="MSRIT" />,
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
