// Proves: 9.1 (project layout builds and renders)
// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { App } from "../client/App";

describe("smoke", () => {
  it("renders the app", () => {
    render(<App />);
    expect(screen.getByText("Ghost Scribe")).toBeTruthy();
  });
});
