# Skills Repository

Public, installable Agent Skills for use across Amp, Claude Code, Codex, and
other harnesses that discover the shared `.agents/skills` convention. On Sammy's
Macs, `thesammykins/new-mac` installs these along with a separate private
skills repository; this repository works on its own too.

## Install

Clone the repository, then install every checked-in skill globally. The
installer needs Python 3.11 or newer (macOS's own `python3` is older), so run
it through mise, which pins the version in `mise.toml`:

```bash
mise exec -- python scripts/install-skills.py install
```

The installer copies complete skill directories into `~/.agents/skills`. It
only manages the named skills and never deletes unrelated skills or `.system`.
If an installed skill has local changes, installation stops rather than
overwriting it; inspect the difference and pass `--force` when replacement is
intentional.

Install one or more skills:

```bash
mise exec -- python scripts/install-skills.py install \
  --skill agent-change-verification \
  --skill dogfood
```

Install project-local skills into `./.agents/skills`:

```bash
mise exec -- python scripts/install-skills.py install --project
```

Use `--target PATH` for another harness-specific location. The installer copies
files only; it does not execute bundled scripts or install runtime dependencies.

### Install externally managed skills

Skills with maintained upstream equivalents are intentionally not vendored.
Preview the reviewed `npx skills` commands without downloading anything:

```bash
mise exec -- python scripts/install-skills.py external
```

Install those skills into the shared `~/.agents/skills` (the default agent in
`external-skills.toml`; Claude Code and opencode reach it through links):

```bash
mise exec -- python scripts/install-skills.py external --apply
```

Pass `--project` for a project-local install, or repeat `--agent NAME` to target
other harnesses. `--agent '*'` is refused: it would create a folder in your
home for every agent the CLI knows. `mise run check-cli` runs the real CLI in a
throwaway home and confirms the default only writes `~/.agents/skills`. `external-skills.toml` groups skills by verified source and
pins the Node and `skills` CLI versions. `--apply` fetches each source at its
reviewed revision and installs from that checkout, so an upstream change only
arrives once the recorded revision is bumped.

It records what it installed in `.external-skills.json` beside the skills. An
installed external skill is only replaced when it is unchanged since then; an
edited copy, or an older one installed some other way, is left alone and listed
with the `--force-skill NAME` that would replace it. `verify` checks external
skills against that record without using the network: a kept copy is a warning
naming that command, a missing one fails. `verify --checked-in-only` skips
external skills, for a freshly staged folder.

## OpenCode Desktop plugin

`opencode-plugins/swipe-review` shows decks from the `reviewing-ux-with-swipe-cards`
skill inside the OpenCode conversation. Submit sends the choices to the agent.
It is optional: without it, the skill opens decks in OpenCode's built-in browser.

```bash
mkdir -p ~/.config/opencode/plugins
cp -R opencode-plugins/swipe-review ~/.config/opencode/plugins/
```

Restart OpenCode Desktop and choose Enable. It asks again after each update.
The plugin requests `embeds` to draw the deck and `server-write` to send your
choices, which OpenCode describes as "Send actions and mutations to OpenCode
servers". It sends only when you press Submit.

The plugin was tested with OpenCode Desktop 2.7.0 on Linux. OpenCode's plugin
API is experimental, so a later version may break it. The mouse wheel does not
scroll the conversation while the pointer is over a deck.

## Release artifacts

Each tagged GitHub release contains:

- `<name>.skill` for every skill, with `SKILL.md` at the archive root;
- `skills-bundle.zip`, containing the complete catalog and installer; and
- `SHA256SUMS` for artifact verification.

After extracting `skills-bundle.zip`, run the same install command from its
root. Individual `.skill` archives can be imported by tools that support that
format directly.

## Repository layout

- `skills/<name>/` — canonical packaged skill source.
- `opencode-plugins/<id>/` — OpenCode Desktop plugins, installed by hand and
  not part of the release archives.
- `inventory.toml` — catalog and current provenance status.
- `external-skills.toml` — reviewed skills installed from upstream with
  `npx skills`.
- `scripts/install-skills.py` — validation, deterministic packaging,
  installation, external install preview, and verification.
- `.github/workflows/check.yml` — pull-request and branch validation.
- `.github/workflows/release.yml` — immutable releases for existing `v*` tags.
- `PROVENANCE.md` — source and ownership boundaries.

`mise run check` reports how many packaged and external skills there are.
`.system` is intentionally absent because it is managed by Codex and is
installation-specific.

## Develop and verify

```bash
mise exec -- python scripts/install-skills.py check
mise exec -- python -m unittest discover -s tests -v
mise exec -- python scripts/install-skills.py package
(cd dist && sha256sum --check SHA256SUMS)
```

Packaging is deterministic: identical source trees produce byte-identical
archives. To verify a global installation against this checkout:

```bash
mise exec -- python scripts/install-skills.py verify
```
