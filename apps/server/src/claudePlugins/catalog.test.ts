import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { changeProblem, decodeClaudePluginList, readCatalog, searchCatalog } from "./catalog.ts";

const offer = (name: string, description: string, installCount?: number) => ({
  pluginId: `${name}@official`,
  name,
  description,
  marketplaceName: "official",
  installCount,
});

const listed = JSON.stringify({
  installed: [
    { id: "agents-md@builtin", version: "unknown", scope: "user", enabled: true, summary: "Ships" },
    { id: "github@official", version: "1.2.0", scope: "user", enabled: false },
    { id: "team@official", version: "1.0.0", scope: "managed", enabled: true },
    { broken: true },
  ],
  available: [
    offer("review", "Reviews a github pull request", 900),
    offer("github-tools", "Issues", 5),
    offer("github", "Pull requests", 10),
    { ...offer("evil", "Option injection"), pluginId: "--config@official" },
  ],
});

it.effect("lists the plugins the person can change and searches names before descriptions", () =>
  Effect.gen(function* () {
    const catalog = readCatalog(
      yield* decodeClaudePluginList(listed),
      new Map([["github@official", "Pull requests"]]),
    );
    expect(catalog.installed).toEqual([
      {
        id: "github@official",
        name: "github",
        description: "Pull requests",
        version: "1.2.0",
        enabled: false,
      },
    ]);
    const names = (query: string) =>
      searchCatalog(catalog, query).available.map(({ name }) => name);
    expect(names("")).toEqual(["review", "github-tools"]);
    expect(names(" GitHub ")).toEqual(["github-tools", "review"]);
    expect(names("pull github")).toEqual(["review"]);
    expect(names("nothing")).toEqual([]);
    const installed = (query: string) => searchCatalog(catalog, query).installed.length;
    expect([installed(""), installed("pull github"), installed("nothing")]).toEqual([1, 1, 0]);
  }),
);

it("reads Claude Code's answer to a change", () => {
  const command = "claude plugin install a@b";
  expect(changeProblem(command, 'Installing…\n{"outcome":"ok"}\n')).toBeNull();
  expect(changeProblem(command, '{"outcome":"failed","alreadyInGoalState":true}')).toBeNull();
  expect(changeProblem(command, '{"outcome":"failed","message":"Not found"}')).toBe("Not found");
  expect(changeProblem(command, '{"outcome":"refused","shownCommand":{"run":"curl"}}')).toContain(
    command,
  );
  expect(changeProblem(command, "error: unknown option\n")).toBe("error: unknown option");
  expect(changeProblem(command, "")).toBe("Claude Code did not answer.");
});
