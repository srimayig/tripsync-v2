import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LocalDate } from "@/components/ui/local-date";
import { useLocalToday } from "./use-local-today";

function Probe() {
  return createElement("input", { type: "date", min: useLocalToday() ?? undefined });
}

describe("server render of time-zone-dependent dates", () => {
  it("renders no date minimum on the server, so hydration can't disagree", () => {
    const html = renderToString(createElement(Probe));
    expect(html).toBe('<input type="date"/>');
  });

  it("renders timestamps without a server-chosen day", () => {
    const html = renderToString(createElement(LocalDate, { iso: "2027-03-20T03:30:00Z" }));
    expect(html).toBe('<time dateTime="2027-03-20T03:30:00Z"></time>');
  });
});
