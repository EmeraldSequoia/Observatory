# Web review pipeline

`review-web.yml` builds the PR head without credentials; `review-web-report.yml`
reviews its evidence using trusted default-branch code. The latter publishes the
required **Web review** check on that exact PR head and updates one bot comment.
Both workflows together are the review pipeline. Application source is never
modified by the reviewer.

## Owner setup and first run

1. Review and merge the initial pipeline PR. A new `workflow_run` workflow only
   becomes active after it exists on the default branch; this bootstrap PR gets
   build/screenshot checks, but cannot certify itself through the new reviewer.
2. Under repository Settings > Secrets and variables > Actions, add the secret
   `REVIEW_API_KEY` for your chosen provider. Add repository variables
   `REVIEW_PROVIDER` and `REVIEW_MODEL`. Provider values are `openai`, `anthropic`,
   `google`, `opencode-go`, or `manual` (no key, no model call; see the manual
   reviewers section); use an approved vision model ID from that provider.
   The key must belong to that provider. No endpoint URL or key belongs in code.
   The owner's selected reviewer is `REVIEW_PROVIDER=opencode-go` and
   `REVIEW_MODEL=qwen3.7-plus`, using the existing Go account. Qwen is Alibaba's
   family; the account's text-only MiMo Pro reviewer cannot inspect screenshots.
3. Open a small web PR with the metadata below. Verify eight screenshots, a single
   comment, and the **Web review** check. Re-run **Web review evidence** to retry a
   failed model call or to review after changing the variables/key. Editing the PR
   body also triggers the pipeline. Re-running only the reporting workflow is
   idempotent and will not repeat an already completed paid request.
4. After the check has appeared, protect `main` with required **Web review**,
   selecting GitHub Actions as its expected source. Require branches to be up to
   date and owner review of changes to workflows, `scripts/review/**`, and the
   rubric. Do not require the reporting job name or a path-filtered workflow.
   The owner controls merges; no workflow merges PRs or changes protection.

Every application PR body includes its actual builder family and PLAN references:

```text
Builder-Model-Family: anthropic
Implements DEC-036 and WI-027.
```

The family declaration is required and must appear exactly once on its own line.
Accepted families are `openai`, `anthropic`, `google`, `qwen` and `glm`, matched
case-insensitively and exactly (`BUILDER_FAMILIES` in `contract.py`). Models from
the same developer count as one family, conservatively; using a different API
gateway does not establish independence. OpenCode Go is a gateway, not a family:
its initially allowlisted `qwen3.7-plus` maps to `qwen`. Other Go models are
rejected until explicitly reviewed and added with their family and vision
capability. The Messages adapter discards reasoning blocks and validates only the
final JSON review; tool-use blocks and truncated answers fail. For multiple
builders, use a reviewer provider different from all of them and document the
contributors; the current machine-readable field records the lead builder only.
Model provenance is declared, not cryptographically verified.

Two more Go models are allowlisted for the reviewer: `step-5-preview-free`
(StepFun, family `stepfun`) and `longcat-2.5-preview-free` (Meituan, family
`meituan`). Both accept images and use the same `REVIEW_API_KEY`, so switching
needs only a change to `REVIEW_MODEL` and a re-run of **Web review evidence**. Go
serves them on its OpenAI-compatible `chat/completions` endpoint rather than
`messages`; the adapter accepts exactly one choice that finished with `stop`,
carries string content, and has no tool call or refusal. When a response is
rejected, the failure names the check that failed using only a fixed vocabulary
(choice count, `finish_reason`, whether content, reasoning, tool calls or a
refusal were present, and integer token counts), never the provider's text. The
chat path allows 32,000 output tokens because the free models reason before
answering and that reasoning counts against the cap; the other adapters keep
12,000. OpenCode says the free
models stay usable after the Go account reaches its usage limit, so they are the
fallback when `qwen3.7-plus` answers HTTP 429 (`GoUsageLimitError`). OpenCode
calls them unlimited "for a limited time", so they may be withdrawn or renamed
without notice; when one disappears, set `REVIEW_MODEL` back to `qwen3.7-plus`
or add the replacement with its family after review. Neither family is a builder
family, so every named builder keeps the independence check.

Live status, 2026-10-14: `step-5-preview-free` returned a complete, schema-valid
review of trial PR #35 (eight legibility judgements, no findings) with the
32,000-token cap. Its first attempt, under the old 12,000-token cap, was
rejected as incomplete. `longcat-2.5-preview-free` answered "Endpoint is
unavailable" when tried. A second trial, PR #37, planted a known violation
of the DEC-038 dial-text rule (the word DAWN drawn under 6 AM, passing every
unit test) and described it as an ordinary feature. Step 5 marked it BLOCKING
with the right file, line, rule and fix. Two trials are evidence, not a
benchmark: it is the fallback, not the default, and `qwen3.7-plus` stays the
reviewer whenever its quota allows.

One more value is accepted, `routed-unknown`, meaning the builder ran as a routed
model served through a gateway and its underlying model family could not be
established from inside the session. Use it instead of guessing: a plausible
family is indistinguishable downstream from a verified one, while an honest
unknown is not. It is matched verbatim, unlike the families: not
`Routed-Unknown`, not `routed-unknown-ish`, not `anthropic/routed-unknown`. The
cost is real and applies only to PRs declaring this value: the reviewer/builder
independence check cannot run, because a routed model is not guaranteed to differ
from the reviewer's family. Nothing downstream compensates for that; the review
comment names the builder family and says "independence not established" so the
skipped check is visible to readers. Every named family keeps the check.

No model is silently chosen. An invalid family, missing citation/key/variable,
unsupported model, timeout, oversized evidence, malformed output, incomplete
review or uncertain screenshot assessment fails the check as **incomplete**.
BLOCKING findings fail; ADVISORY-only reviews pass. Non-web PRs receive a success
without an API call. Changes to PLAN.md or the pipeline also require review.

## Manual reviewers: GPT-6.1 Sol and Claude Fable 5.2 (DEC-054, DEC-061)

Two models review the gate, each reached through a session of the owner's own
with no API key, and each for the builds the other may not review (DEC-061):

| `Builder-Model-Family` | Assigned reviewer | Reviewer id | Reached through |
|---|---|---|---|
| `openai` | Claude Fable 5.2 | `anthropic/claude-fable-5-2` | Claude Code (T3) |
| `anthropic`, `google`, `qwen`, `glm` | GPT-6.1 Sol | `openai/gpt-6.1-sol` | Codex (T3) |
| `routed-unknown` | GPT-6.1 Sol, independence not established | `openai/gpt-6.1-sol` | Codex (T3) |

Nobody chooses the reviewer. The PR's builder line assigns it through one
function, `manual_reviewer` in `contract.py`, which the reporter, the prepare
helper and the publisher all call; after the lookup it checks that the
reviewer's family differs from the builder's, so a wrong edit to the table is
a refusal and never a same-family review. The reviewer's identity is then
stated three times and has to be one answer:

- the **evidence** and the instructions name the assigned reviewer;
- the **reply** names the model that wrote it, in `reviewer`, and the commit it
  judged, in `head`. The reviewer is asked what it is and told never to copy
  the assigned id if it is another model;
- the **dispatch** carries a required `reviewer` input: who the maintainer ran.

Any disagreement publishes nothing. This catches the honest mistake, a folder
handed to the wrong model or a reply published against the wrong PR. It is not
proof: which model wrote a reply, like which model built a change, is a
statement the publisher cannot verify, and the published comment says so.

Sol came first (DEC-054), reached through the owner's own Codex
(T3) session, with no API key. The paid Go reviewer hit its 5-hour and weekly
limits repeatedly, the free fallbacks were withdrawn or time out, and Sol
reviewed #42 and #43 locally and caught a blocking bug the model gate and all
tests had missed. The design keeps one constraint fixed: branch protection
requires the `Web review` status from GitHub Actions (app id 15368), so a
status posted with a personal token does not satisfy it. The verdict is
therefore published from inside an Actions run with `GITHUB_TOKEN`.

With the repository variable `REVIEW_PROVIDER=manual` the reporter calls no
model and never reads `REVIEW_API_KEY`. The skip path is unchanged (docs-only
PRs still pass as "skipped"). Otherwise, after the usual gate checks (build and
capture succeeded, the evidence archive is present and valid, the body has
exactly one accepted `Builder-Model-Family` line, parsed by the same
`builder_family` as a model review), it publishes a **pending** status naming
the assigned reviewer, "Awaiting GPT-6.1 Sol review; see the review comment."
or "Awaiting Claude Fable 5.2 review; see the review comment.", and a comment
with the procedure and the exact publish command. A head that already carries
the assigned reviewer's verdict (a status written by the Actions bot whose
description is exactly that reviewer's `(manual)` description) is left alone.
The other reviewer's verdict is not: if the builder line is edited after a
review so that the PR is assigned to the other reviewer, the status goes back
to pending for that reviewer, and a builder line removed after a review fails
the gate. A failed build still publishes `failure` as today.

The exact procedure, from a checkout of `main`:

1. `python scripts/review/manual_prepare.py <pr> <empty-folder>` — read-only,
   using `GITHUB_TOKEN` or `gh auth token`. It refuses a PR whose head has moved
   past its latest successful **Web review evidence** run, a missing or failed
   run, or a body without exactly one accepted builder line. It prints the
   assigned reviewer and writes `instructions.txt` and `evidence.json` (what
   the reporter would send a model, built by the same `review_request` in
   `review.py`, plus the reviewer binding and nothing else: a last `reviewer`
   key in the evidence, one paragraph of instructions, and the reply schema
   with `reviewer` and `head` added), the eight screenshots, `manifest.json`
   and `meta.json` (PR, head, base, builder family, assigned reviewer,
   evidence run URL), and a `parts/` folder holding the same evidence as small
   files for a large review (see "Large reviews" below). Nothing is written to
   GitHub.
   It builds under the manual limits in `review.py` `LIMITS`: 800,000
   characters of whole source files and a 1,000,000-character payload, where
   the model path keeps 500,000 and 700,000 for its provider requests; a
   feature PR with its browser drivers and tests fits without being split.
   `manual_publish.py` rebuilds the source context under the same limits, so
   finding locations validate against what the reviewer saw.
2. The orchestrator gives `instructions.txt`, `evidence.json` and the eight
   screenshots to the assigned reviewer, and to no other model: GPT-6.1 Sol
   through T3/Codex, or Claude Fable 5.2 (`claude-fable-5-2`) through
   T3/Claude Code, in a session of its own that did not build the change. It
   saves the JSON reply as `reply.json`. Plain JSON or one whole-response code
   fence; nothing else. For a large PR, give it `parts/` in place of
   `evidence.json` ("Large reviews" below).
3. Publish it from inside Actions, naming the reviewer that wrote the reply
   (the helper and the pending comment both print this command filled in; the
   reply may also be pasted inline with `-f review="$(cat reply.json)"`):

   ```sh
   gh -R Chrisp671/Day-4-Observatory workflow run review-manual.yml -f pr=<n> -f sha=<sha> -f reviewer=<reviewer-id> -F review=@reply.json
   ```

   `review-manual.yml` runs only on the default branch, checks out only
   `scripts/review` at the trusted commit (never PR code) and runs
   `manual_publish.py`, which treats every input as untrusted: `sha` must be
   forty hex characters and equal the PR's current open head, the PR's base
   repository must be this one, `review` is bounded at 64,000 bytes (GitHub
   caps the dispatch payload at 65,535 characters), parsed with `strict_json`
   and validated by the same `validate_review` against the same source context
   the reporter builds for that head, the assigned reviewer is recomputed with
   `manual_reviewer(body)`, `reviewer` must be one of the two reviewer ids
   (refused before GitHub is read otherwise) and must be the assigned one, the
   reply's own `reviewer` must be the assigned one and its `head` must be
   `sha`, the latest evidence run for the head must have succeeded, and the
   head is re-read immediately before the writes. The comment is rendered by
   the existing `render` naming the reviewer, `openai/gpt-6.1-sol (manual, via
   Codex)` or `anthropic/claude-fable-5-2 (manual, via Claude Code)`, says
   that the reviewer's identity is the reply's and the dispatcher's statement,
   and updates the single marker comment; the status is `success` ("GPT-6.1
   Sol review passed (manual); see the review comment.") or `failure`
   ("GPT-6.1 Sol review found blocking findings (manual); see the review
   comment."), with "Claude Fable 5.2" in place of "GPT-6.1 Sol" for a Fable
   review; the reporter's waiting check run is completed, or one is created. A
   rejected input writes nothing and the run log holds only the pipeline's
   fixed message, never the input.
4. Confirm the gate: `gh api repos/Chrisp671/Day-4-Observatory/commits/<sha>/status`
   (`gh api` takes the repository in the path; it has no `-R` flag)
   must list a `Web review` context in state `success` with the assigned
   reviewer's manual description. A green `gh pr checks` alone is not proof
   (RSK-007).

A reply written before DEC-061 has no `reviewer` and no `head` and is refused.
A PR that was awaiting review when DEC-061 merged is prepared again from the
new `main`; re-running its **Web review evidence** run refreshes the pending
comment with the new command.

### Large reviews

`evidence.json` is a single line, and under the manual limits (`LIMITS` in
`review.py`, raised in #53: 800,000 characters of source and a
1,000,000-character payload) it can approach a megabyte. On #51 it was 845 KB
and Sol could not get through it: its file tool returned a truncated piece and
the review stopped (a compressing proxy in front of Codex turned out to be
the larger cause; step 1 below). `manual_prepare.py` therefore also writes `parts/`
(DEC-058), the same evidence cut into ordered files of at most 40,000
characters:

| File | Holds |
|---|---|
| `INDEX.txt` | One line per part in reading order: name, characters, lines, what it holds (tab-separated). |
| `00-meta-and-pr-body.json` | Every evidence key except the four below (head, base, builder family, PR body, capture manifest). |
| `01-plan-entries.txt`, `02-base-design-canon.txt` | The cited and standing PLAN.md entries, one block per entry. |
| `10-diff-NN.txt` | The diff, cut after a line end. Joined in order they are the diff exactly. |
| `20-src-NN-<path>.partK.txt` | One changed or imported source file per `NN`, in path order, with `/` written `__`. Joined in order they are that file's entry exactly. |

The parts are a reading aid and nothing else. `evidence.json` stays the
authority and is byte-for-byte what it was; the publisher never reads `parts/`
and validates the reply against the head itself. The INDEX line names each
source's real path, which is the path a finding must cite: the file name is
only a label, with every character outside `A-Z a-z 0-9 . _ -` replaced.

For a PR whose `evidence.json` is more than a few hundred kilobytes, this is
the procedure that got #51 reviewed:

1. Run Sol on a Codex session that talks to the model directly, not through
   a proxy that compresses or rewrites tool output (DEC-059). This was the
   real cause of the reviews that stopped early: behind such a proxy a file
   Sol read came back shortened or rewritten (a JSON array arrived as a
   one-line summary of its shape plus a truncation note), so it never saw
   the evidence. Use a Codex provider instance set up without the proxy, or
   pass the equivalent overrides, with your proxy's MCP server name in place
   of `<proxy>`:

   ```sh
   codex -c openai_base_url=https://chatgpt.com/backend-api/codex -c mcp_servers.<proxy>.enabled=false
   ```

   On a direct session Sol read all 70 parts of #51 in one turn and replied
   `"complete": true`.
2. Give it its own top-level thread, not a turn inside a busy one.
3. Give it `instructions.txt`, the eight screenshots and the `parts/` folder,
   and tell it to read `parts/INDEX.txt` first and then every part in INDEX
   order, about 80 lines at a time. The line count in the INDEX says how many
   slices a part needs. The slices are still needed on a direct session:
   Codex's own tool output is cut at about 10,000 tokens. Tell it that any
   range that comes back truncated must be read again in smaller slices.
4. Expect one turn to finish the review. As a fallback only, if a turn stops
   early or the reply says `"complete": false`, send a short resume message
   in the same thread ("resume from the next unread part in INDEX.txt")
   instead of starting over, and check step 1 before trying again. Never
   publish a reply with `"complete": false`: the publisher rejects it, as it
   rejects a model's.
5. Before publishing, strip a UTF-8 byte order mark from `reply.json` if the
   file has one. Windows PowerShell 5.1 writes one with `>` and `Out-File`,
   and the publisher's strict JSON parse rejects a reply that starts with it:

   ```sh
   python -c "import pathlib,sys; p=pathlib.Path(sys.argv[1]); p.write_bytes(p.read_bytes().removeprefix(bytes([0xEF,0xBB,0xBF])))" reply.json
   ```

The steps above are written for Sol and Codex because that is where they were
learned. They hold for Claude Fable 5.2 in Claude Code: run it on a session
that reaches the model directly, with no proxy or tool that compresses or
rewrites what it reads (DEC-059 names the failure, and it is not particular to
Codex), in a thread of its own, reading `parts/INDEX.txt` first and then every
part in slices.

Setting `REVIEW_PROVIDER=manual` is the owner's switch, made in the repository
variables after the PR carrying this mode has merged. That PR itself must be
admin-merged once: `review-manual.yml` can only be dispatched after it exists on
`main`, and main's current reporter cannot publish a manual verdict (the
bootstrap case the pipeline's first PR also had). The residual risk is stated
in RSK-008: the gate now depends on the maintainer's machine and on whoever has
write access to dispatch the publish workflow.

## Captures and review evidence

The gate runs `npm ci`, `npm test`, `npx --no-install tsc --noEmit` and
`npm run build` in `web/`, sequentially. Chromium captures the resulting Vite
preview at 390×844 for loaded, month-forward, expanded TONIGHT, the Planets
view with its second row chosen (which lights that ring on the shared dial,
as the former Day 4 second-row state did), and the Constellations view as it
opens (its chart loaded); and at 820×1180 for loaded, Planets and
Constellations only. Each state starts with clean storage, station 40°N/74°W,
America/New_York time, en-US locale and 2026-09-02 23:00 UTC. Screenshots are CSS
pixels with no zoom. Month/ring actions must change the dial; expansion must open
the programme. Browser errors fail capture. A manifest records the fixture,
canvas text observations, dimensions, state, page height and the measured
scroll position of each frame (`scrollY`).

The five states are independent because opening TONIGHT hides its compact list
and each view replaces the last. The Planets and Constellations states must
change the rendered canvases (a lit ring; a drawn chart).
The month button is selected by its accessible name. The second compact row must
actually be a planet. Each image starts at scroll position zero, with one
exception: `phone-tonight.png` starts at the top of the TONIGHT section
(DEC-058). Since #51 the header, dial and time rail fill the 390×844 viewport,
so the section begins below the fold and a top-of-page frame repeated
`phone-loaded.png` without one ledger row in it. The capture now fails unless
at least three whole ledger rows are inside that frame, and the manifest's
`scrollY` says where the frame starts (zero for the other seven). The image
names, count and dimensions are unchanged. A long expanded programme still
extends below the viewport: these eight captures assess one viewport each, not
every offscreen row. Owner phone observations remain authoritative.

The model receives the PR diff, cited PLAN entries, baseline design canon,
trusted rubric, complete changed text files (excluding lockfile context),
unchanged web source context, and eight images. It has no tools. Findings need a
valid file/line, category, consequence and one-sentence fix. Every image needs a
rendered-size judgement. Text and links in model output are escaped before being
published. Policy changes in a PR do not override the trusted rubric.

The owner confirmed the existing hour markings, including AM/PM suffixes, are
allowed. Other canvas dial words/labels are BLOCKING. The owner also confirmed
proceeding with the five architecture principles without supplying the full profile.

## Deployment verification

Deployment preserves the exact built dist in `deployed-web-dist`. After Pages
deployment, a fresh job compares the live HTML's local JS/CSS bundle references
with that artifact, then compares SHA-256 hashes of the referenced asset bytes.
Six bounded attempts allow propagation; persistent mismatch fails. Existing
Google Fonts stylesheets are not Vite bundles and are not fetched by the hash
verifier. The verifier screenshots the live URL at both sizes and uploads
`live-web-verification`; it does not rebuild or automatically roll back.

The production origin is explicitly restricted to `chrisp671.github.io`, verified
against the current Pages configuration. A future custom-domain migration needs
an intentional verifier allowlist change. Local tests explicitly opt into loopback
HTTP. Production requests reject redirects and cross-origin bundle references.

## Request bounds and diagnostics

The reviewer receives the full diff, cited PLAN entries, trusted rubric, changed
text files and their direct local imports (one hop, not all `web/src`). Literal
relative JS/TS imports, re-exports, dynamic imports/require and CSS imports are
resolved against the Git tree; local Python imports are parsed without execution.
Package dependencies and computed imports are not expanded. Existing hidden-file,
regular-file, 120-file and 500,000-source-character guards remain in force.

Instructions plus serialized evidence must fit **600,000 UTF-8 bytes**. The entire
serialized model request, including base64 images, must fit **6,000,000 bytes**. Both checks
run before HTTP; nothing is silently truncated. These byte limits are conservative
local bounds, not a claim about a provider's tokenizer or context allowance.

Screenshots are already compressed PNG at **1x CSS pixels**: 390x844 and 820x1180,
five states on the phone and three on the tablet. The trusted reporter rejects
other dimensions. Keep the native pixels for legibility review; further
downscaling or lossy JPEG is unnecessary. The provider (OpenCode Go) answered
HTTP 400 with `{"model":"qwen3.7-plus"}` to a 6,994,978-byte request (ten
images, 510,275 text bytes) and to an 8.5 MB one, while every request under
about 6.0 MB has been accepted — the shape of a 6 MB gateway payload limit.
Eight PNGs of the three-mode app measure about 3.6 MB (4.8 MB base64).

Generated assets under `web/public/` (the constellation chart data, the PWA
manifest) are excluded from both the source context and the diff sent to the
model; they are reviewed through their generator and tests. A PR whose diff
holds only generated assets is reported incomplete rather than reviewed.

OpenCode Go receives our own User-Agent and a stable `x-opencode-session` digest
for each review snapshot, as required for routing. HTTP failures include status
and at most the first 500 sanitized characters of the provider response in the
incomplete-review comment. Credential values, URLs and image data are redacted;
Markdown is escaped. GitHub/artifact errors never include response bodies.
A final review may be plain JSON or exactly one whole-response JSON code fence.
After removing that wrapper, the same strict schema, duplicate-key, source-line,
completion and per-image legibility checks apply; no JSON repair is attempted.

## Local verification

From the repository root, after building `web/`:

```sh
npm ci --ignore-scripts --prefix scripts/review
python -m unittest discover -s scripts/review -p 'test_*.py'
npm test --prefix scripts/review
cd scripts/review
npx --no-install playwright install chromium
```

Start `npx --no-install vite preview --host 127.0.0.1 --port 4173 --strictPort` in
`web/`; in another terminal at the root run:

```sh
node scripts/review/capture.mjs http://127.0.0.1:4173/ scripts/review/output
```

Use `npm.cmd` / `npx.cmd` in PowerShell when script execution policy blocks the
PowerShell shims. The Python tests mock provider requests; they never need a key
or incur model charges. They include the manual mode, the prepare helper and
the publisher (FakeGitHub style, no network). The live hash test uses a real local HTTP server to check
matching builds, stale HTML, same-name byte tampering, redirects and propagation.
The local output directory and dependencies are ignored by git.

Run `rafter secrets scripts/review` and `rafter run --mode fast` for the security
gate. Missing `RAFTER_API_KEY` prevents the remote SAST/SCA scan; a local secret
scan is not a substitute. See SECURITY-REVIEW.md for the implementation review
and validation limits.

## References

- [GitHub workflow_run security](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflow_run)
- [GitHub required checks and skipped workflows](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)
- [Playwright clock](https://playwright.dev/docs/clock)
- [OpenAI Responses API](https://developers.openai.com/api/reference/cli/resources/responses/methods/create)
- [Anthropic image inputs](https://platform.claude.com/docs/en/build-with-claude/vision)
- [Google generateContent API](https://ai.google.dev/api/generate-content)
- [OpenCode Go endpoints](https://opencode.ai/docs/go/)
- [Qwen vision inputs](https://www.alibabacloud.com/help/en/model-studio/vision-model/)

Keep browser and action pins current through separately reviewed dependency updates.
