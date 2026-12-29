# Release notes

Include a Changeset with each user-facing change. Run `bun run changeset --patch branchfolk -m "Public summary"` for fixes, or use `--minor` for features and `--major` for breaking changes. Commit the generated Markdown file with the change. Keep family data out of release notes. Skip internal-only changes and avoid duplicate notes for follow-up commits. Run `bun run release:version` only when preparing a release.
