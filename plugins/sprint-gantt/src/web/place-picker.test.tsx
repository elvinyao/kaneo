// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { PlacePicker } from "./place-picker.js";

afterEach(cleanup);

const options = [
  { group: "Sprint 1", value: "s1", label: "Sprint 1 (top level)" },
  { group: "Sprint 1", value: "p", label: "Sub-task of Payment" },
  { group: "No Sprint", value: "none", label: "No Sprint" },
  { group: "No Sprint", value: "q", label: "Sub-task of Query" },
];

function renderPicker(value = "s1") {
  const onChange = vi.fn();
  render(
    <div>
      <PlacePicker
        label="Put in"
        searchLabel="Find a Sprint or task"
        noMatch="Nothing matches"
        value={value}
        options={options}
        onChange={onChange}
      />
      <button type="button">elsewhere</button>
    </div>,
  );
  const open = () =>
    fireEvent.click(screen.getByRole("button", { name: "Put in" }));
  const search = () =>
    screen.getByRole("textbox", { name: "Find a Sprint or task" });
  return { onChange, open, search };
}

const shown = () =>
  [...document.querySelectorAll(".ksg-picker-option")].map(
    (o) => o.textContent,
  );

describe("PlacePicker", () => {
  it("lists places under their Sprint and narrows them as you type", () => {
    const { open, search } = renderPicker();
    expect(screen.getByRole("button", { name: "Put in" }).textContent).toBe(
      "Sprint 1 (top level)",
    );
    open();
    expect(
      [...document.querySelectorAll(".ksg-picker-group")].map(
        (g) => g.textContent,
      ),
    ).toEqual(["Sprint 1", "No Sprint"]);
    expect(
      screen.getByRole("button", {
        name: "Sprint 1 (top level)",
        pressed: true,
      }),
    ).toBeTruthy();
    // The Sprint's name matches every place under it.
    fireEvent.change(search(), { target: { value: "no sprint" } });
    expect(shown()).toEqual(["No Sprint", "Sub-task of Query"]);
    fireEvent.change(search(), { target: { value: "zzz" } });
    expect(screen.getByText("Nothing matches")).toBeTruthy();
    // Enter with nothing shown picks nothing.
    fireEvent.keyDown(search(), { key: "Enter" });
    expect(search()).toBeTruthy();
  });

  it("picks with the keyboard, and closes on Escape", () => {
    const { onChange, open, search } = renderPicker();
    open();
    fireEvent.change(search(), { target: { value: "sub" } });
    fireEvent.keyDown(search(), { key: "ArrowDown" });
    fireEvent.keyDown(search(), { key: "ArrowDown" });
    fireEvent.keyDown(search(), { key: "ArrowUp" });
    fireEvent.keyDown(search(), { key: "ArrowUp" });
    fireEvent.keyDown(search(), { key: "ArrowDown" });
    expect(document.querySelector(".ksg-active")?.textContent).toBe(
      "Sub-task of Query",
    );
    fireEvent.keyDown(search(), { key: "a" });
    fireEvent.keyDown(search(), { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("q");
    expect(screen.queryByRole("textbox")).toBeNull();

    open();
    fireEvent.keyDown(search(), { key: "Escape" });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("picks with a click, and closes on a second click or when focus leaves", () => {
    const { onChange, open, search } = renderPicker("gone");
    expect(screen.getByRole("button", { name: "Put in" }).textContent).toBe("");
    open();
    fireEvent.pointerDown(
      screen.getByRole("button", { name: "Sub-task of Payment" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Sub-task of Payment" }),
    );
    expect(onChange).toHaveBeenCalledWith("p");

    open();
    open();
    expect(screen.queryByRole("textbox")).toBeNull();

    open();
    // Focus moving inside the picker keeps it open; leaving it closes it.
    fireEvent.blur(search(), {
      relatedTarget: screen.getByRole("button", { name: "Put in" }),
    });
    expect(search()).toBeTruthy();
    fireEvent.blur(search(), {
      relatedTarget: screen.getByRole("button", { name: "elsewhere" }),
    });
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
