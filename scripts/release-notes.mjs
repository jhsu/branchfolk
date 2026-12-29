import { existsSync, readFileSync, readdirSync } from "node:fs";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const pending = readdirSync(".changeset").filter(name => name.endsWith(".md") && name !== "README.md");
if (pending.length) {
  throw new Error("Unreleased changesets remain. Run bun run release:version before publishing.");
}

const changelog = existsSync("CHANGELOG.md") ? readFileSync("CHANGELOG.md", "utf8") : "";
const [, latest] = changelog.split(/^## /m);
const [heading, ...lines] = latest?.split(/\r?\n/) ?? [];
const notes = lines.join("\n").trim();
if (heading !== version || !notes) {
  throw new Error(`Expected the latest CHANGELOG.md entry to contain notes for ${version}.`);
}

// The public downloads repository may differ from the source repository.
console.log(notes.replace(/^- [a-f0-9]{7}: /gm, "- "));
console.log("\nApple silicon · macOS 15 or later. Open the DMG and drag Branchfolk into Applications.");
