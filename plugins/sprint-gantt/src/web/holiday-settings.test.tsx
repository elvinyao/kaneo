// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { SAMPLE_ICS } from "../server/test-google-ics.js";
import { HolidaySettings } from "./holiday-settings.js";
import { JP_HOLIDAYS } from "./jp-holidays.js";
import { installDom } from "./test-dom.js";
import { fakeHost, renderWithQuery, WORKSPACE } from "./test-host.js";

beforeEach(() => installDom());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const H = `/workspaces/${WORKSPACE}/holidays`;
const section = (name: string) => screen.getByRole("region", { name });
const dates = (name: string) =>
  within(section(name))
    .queryAllByRole("listitem")
    .map((li) => li.firstChild?.textContent);
const csv = (text: string) =>
  new File([new TextEncoder().encode(text)], "holidays.csv", {
    type: "text/csv",
  });
const fileInput = () =>
  document.querySelector("input[type=file]") as HTMLInputElement;

async function openSettings(role: "owner" | "member") {
  const host = fakeHost({ role });
  renderWithQuery(<HolidaySettings workspaceId={WORKSPACE} />);
  await screen.findByRole("region", { name: "Company holidays" });
  return host;
}

describe("holiday settings", () => {
  it("lists the built-in public holidays for everyone, read-only for members", async () => {
    await openSettings("member");
    await waitFor(() =>
      expect(dates("Public holidays")).toHaveLength(JP_HOLIDAYS.length),
    );
    expect(
      within(section("Public holidays")).getByRole("heading").textContent,
    ).toBe(`Public holidays ${JP_HOLIDAYS.length}`);
    expect(screen.queryByRole("button", { name: /Upload/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Google/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
  });

  it("lets admins add, rename and remove company holidays", async () => {
    const host = await openSettings("owner");
    const company = section("Company holidays");
    const date = await within(company).findByLabelText("Date");
    fireEvent.change(date, { target: { value: "2026-12-28" } });
    fireEvent.click(within(company).getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(dates("Company holidays")).toEqual(["2026-12-28"]),
    );
    expect(within(company).getByText("Company holiday")).toBeTruthy();
    expect((date as HTMLInputElement).value).toBe("");

    fireEvent.change(date, { target: { value: "2026-12-28" } });
    fireEvent.change(within(company).getByLabelText("Name"), {
      target: { value: " 年末休暇 " },
    });
    fireEvent.click(within(company).getByRole("button", { name: "Add" }));
    await within(company).findByText("年末休暇");
    expect(dates("Company holidays")).toEqual(["2026-12-28"]);

    fireEvent.click(
      within(company).getByRole("button", { name: "Remove 2026-12-28" }),
    );
    await waitFor(() => expect(dates("Company holidays")).toEqual([]));
    const saved = await host.server.call("viewer", "GET", H);
    expect(saved.body.company).toEqual([]);
  });

  it("keeps the typed day when it cannot be saved", async () => {
    const host = await openSettings("owner");
    host.fail(`PUT ${H}/company`);
    const company = section("Company holidays");
    const date = await within(company).findByLabelText("Date");
    fireEvent.change(date, { target: { value: "2026-12-28" } });
    fireEvent.click(within(company).getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not save the change. Try again.",
      ),
    );
    expect((date as HTMLInputElement).value).toBe("2026-12-28");
  });

  it("replaces a set from an uploaded CSV, and the uploaded days can be removed", async () => {
    const host = await openSettings("owner");
    fireEvent.click(await screen.findByRole("button", { name: /Upload CSV/ }));
    fireEvent.change(fileInput(), {
      target: {
        files: [
          csv("国民の祝日・休日月日,国民の祝日・休日名称\n2028/1/1,元日\n"),
        ],
      },
    });
    await waitFor(() =>
      expect(host.toast.success).toHaveBeenCalledWith(
        "1 Public holidays saved",
      ),
    );
    expect(fileInput().value).toBe("");
    const statutory = section("Public holidays");
    expect(
      within(statutory).getByRole("button", { name: "Remove 2028-01-01" }),
    ).toBeTruthy();
    // Built-in days cannot be removed.
    expect(within(statutory).getAllByRole("button")).toHaveLength(1);
  });

  it("refuses an unknown file, ignores an empty pick and reports a failed save", async () => {
    const host = await openSettings("owner");
    await screen.findByRole("button", { name: /Upload CSV/ });
    fireEvent.change(fileInput(), { target: { files: [csv("hello\n")] } });
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Use YYYY/M/D or YYYY-MM-DD dates, one per line.",
      ),
    );
    fireEvent.change(fileInput(), { target: { files: [] } });

    host.fail(`PUT ${H}/company`);
    fireEvent.change(fileInput(), {
      target: { files: [csv("2026-12-28,年末休暇\n")] },
    });
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not save the change. Try again.",
      ),
    );
    expect(host.toast.success).not.toHaveBeenCalled();
  });

  it("lets admins replace the public holidays from Google Calendar", async () => {
    vi.stubGlobal("fetch", async () => new Response(SAMPLE_ICS));
    const host = await openSettings("owner");
    const button = await screen.findByRole("button", {
      name: "Update from Google Calendar",
    });
    fireEvent.click(button);
    await waitFor(() =>
      expect(host.toast.success).toHaveBeenCalledWith(
        "2 public holidays saved from Google Calendar",
      ),
    );
    expect(dates("Public holidays")).toContain("2027-03-22");
    expect(
      within(section("Public holidays")).getByText("春分の日 振替休日"),
    ).toBeTruthy();
    expect(button.hasAttribute("disabled")).toBe(false);

    vi.stubGlobal("fetch", async () => new Response("", { status: 503 }));
    fireEvent.click(button);
    await waitFor(() =>
      expect(host.toast.error).toHaveBeenCalledWith(
        "Could not read Google Calendar. Try again later, or upload the CSV.",
      ),
    );
  });
});
