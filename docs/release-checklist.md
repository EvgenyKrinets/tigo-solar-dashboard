# Required release checklist

Applies to every release, including bug fixes.

1. Inspect current main, latest release, relevant issues and tests. Check for unintended changes to saved mappings, history, permissions and storage.
2. Review all version references: manifest, backend module URL, active sidebar custom-element name, frontend constant, full Dashboard header, built-in Help, managed Lovelace resource URL and widget editor. Preserve legacy element aliases; only change storage or config-flow schema versions when migration is required. The README release badge is dynamic.
3. Review README, built-in Help (including archive Help), widget editor and all user-facing labels. Update Russian, English and Hebrew together; verify RTL and whether examples, screenshots and instructions need changes. JSON validity does not establish translation correctness.
4. Add a changelog entry for the new version with a `Documentation review:` bullet explaining what changed or why documentation is still current.
5. Run Python tests, Home Assistant integration tests, full JavaScript syntax check, frontend regression tests, HACS and hassfest. Where available, test actual installation/upgrade, desktop/mobile, three languages, sidebar and Lovelace; check archive retention and saved mappings. Disclose unavailable tests; never claim unrun tests passed.
6. Bump version references consistently, review the staged diff and rerun consistency checks. Use an atomic commit. Publish only after successful validation for the exact current main commit. Never rewrite released tags.
7. Verify stable release, notes and tag. In HACS after restart check header and Help version; open the sidebar as admin to refresh managed widget resources and reload Lovelace. Notify users only after confirming publication.

Automated checks detect version drift, missing documentation review entries, translation key mismatches and selected frontend regressions. They do not replace human documentation review or live physical-device tests.
