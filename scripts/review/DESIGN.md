# Review pipeline design

## PR #3 diagnostics and evidence bounds

The original 6,202,288-byte PR #3 request reproduced HTTP 400 with
`MissingSessionID`, not a context/image limit. Add `x-opencode-session` derived
from a SHA-256 digest of the bounded review text: stable for a repeated snapshot,
distinct for changed evidence, no credentials or raw PR text in the header.
Cap instructions plus evidence at 600,000 UTF-8 bytes and the serialized request
at 6,000,000 bytes before HTTP (the provider refused a 6,994,978-byte request; eight captures fit). These are local safety limits, not provider token guarantees.

Provider errors may cross into a public PR comment. Read only a bounded error
prefix, redact credential header values and common token/URL forms before
truncating to 500 characters, and retain Markdown escaping at publication.
Enable body diagnostics only for the fixed model endpoints, never GitHub or
signed artifact storage. Error text remains untrusted data, never instructions.

Source context will consist of changed text files and their direct relative
imports only. Resolve imports against the Git tree with POSIX paths, reject
hidden/non-regular files, never import or execute source, and do not recursively
expand the dependency graph. No silent truncation: oversized evidence fails
locally before the model call. Keep the existing CSS-size PNG validation and
lossless compression; do not reduce resolution below the rendered viewport.
The successful provider response wrapped its JSON in one Markdown `json` fence.
Allow exactly that outer wrapper (or an unlabelled fence) before strict parsing;
no JSON repair, substring extraction or trailing commentary is accepted. The
same complete/schema/location/legibility checks still govern the final verdict.
Regression tests must exercise request boundaries, redaction and source selection.
These changes retain the existing trust split and require no new dependencies.

## OpenCode Go activation amendment

The owner requested a different vision reviewer after the configured MiMo Pro
proved text-only. Qwen3.7 Plus is served by the same existing Go account and accepts
images. The new adapter uses only the fixed HTTPS endpoint
`https://opencode.ai/zen/go/v1/messages`; it does not accept arbitrary
OpenAI-compatible base URLs. The allowlist initially contains only `qwen3.7-plus`,
mapped to the underlying `qwen` family. Since #33 it also holds the free fallbacks
`step-5-preview-free` and `longcat-2.5-preview-free`, which Go serves on the
fixed `chat/completions` endpoint instead (see README and SECURITY-REVIEW). A proxy's provider name is not a
model family and cannot evade independence checks. Unknown/text-only models fail
before a paid request. Credentials remain step-scoped and no new dependency is
introduced. Responses must end normally. Only text and reasoning blocks are accepted;
reasoning is discarded and only final text enters the strict review validator.
Tool-use and other unexpected blocks are rejected, even with an end-turn marker.
The HTTP adapter retains no-redirect, size and time bounds. This amendment was
walked through the Rafter ingestion/deployment and LLM/CWE questions before code.

## Routed builders amendment

The family declaration is the pipeline's input for calibrating trust in a review,
and it accepted only named model families. A builder served through a gateway
that hides the underlying model had no truthful value to give, and the gate told
it to pick a family anyway. A guess there is worse than an admission, because
downstream nothing can tell a guessed family from a verified one.

`contract.py` therefore accepts one further value, `routed-unknown`, kept apart
from `BUILDER_FAMILIES` as `ROUTED_UNKNOWN`. It means exactly: the builder ran as
a routed model and its family cannot be established from inside the session. It
is matched verbatim, case-sensitive and whole, so trailing text, alternate
spellings and compounds such as `anthropic/routed-unknown` fail; the named
families remain case-insensitive. The failure message now names both the
families and this value.

The cost is deliberate and confined to PRs declaring this value: the
reviewer/builder independence check does not run for them, because a routed
model is not guaranteed to differ from the reviewer's family (it may even be the
reviewer's own). Nothing downstream compensates: the trusted rubric does not
weight `builder_family`, so the reviewer model treats such a PR like any other.
What the pipeline does instead is refuse to hide it: `render` prints the builder
family on the comment header with "independence not established", so a human
reader can tell an unchecked review from a checked one. Every named family keeps
the check unchanged; the exactly-one-line rule, the refusal of provider and
gateway names, and the rejection of near-misses all stay in force. Regression
tests cover each of those five properties and the header line. Reviewer
configuration is unaffected: the reviewer must still be a named provider and an
allowlisted model. A rubric clause weighting `routed-unknown`, or a maintainer
label required to accept it, is a possible follow-up and is not part of this
amendment.

## Contract and ownership

The pipeline owns `.github/workflows/review-web.yml`,
`.github/workflows/review-web-report.yml`, the final verification job and supporting
artifact/output changes in `deploy-web.yml`, `scripts/review/**`, and
`.github/review-rubric.md`. Application files and PLAN.md are read-only.

Two workflows implement one review pipeline. `pull_request` executes the gate and
captures without secrets or write permissions. `workflow_run` executes trusted
default-branch Python only, reads evidence as data, calls the configured vision
provider, and publishes the `Web review` check on the PR head SHA and one comment.
The required check is deliberately not a workflow-level path-filtered job.

The initial pipeline PR requires manual review: the reporting workflow cannot run
until installed on the default branch. Pipeline/rubric modifications are themselves
reviewed against the default-branch policy; policy cannot change its own verdict.

## Rafter secure-design decisions (before implementation)

- Data flow: PR source -> disposable read-only build runner -> bounded PNG artifact
  -> fresh trusted reporting runner -> allowlisted model API -> validated JSON ->
  GitHub comment and check. Deployment build -> immutable dist artifact -> Pages ->
  separate unprivileged browser job comparing asset bytes with that artifact.
- Identity: GitHub supplies workflow/run/PR identities. The reporter re-fetches
  them, checks workflow path, repository, PR head, latest run and attempt. Artifact
  contents cannot select the PR, SHA, provider, endpoint, executable, or output path.
- Secrets: REVIEW_API_KEY is supplied only to the trusted review step. GITHUB_TOKEN
  is ephemeral and limited to contents/actions read and checks/pull-requests write.
  Checkout does not persist credentials. No application build, install script, or
  browser runs in that credential-bearing job. Owner rotates the repository secret.
- Ingestion: standard JSON parsing, explicit exact-key schemas, bounded API bodies,
  source context, diff, findings and images. ZIP entries are allowlisted, bounded,
  checked for duplicates and PNG dimensions, and read in memory, never extracted.
  Oversized, missing or invalid evidence fails closed as review incomplete.
- Network: provider hosts and API paths are fixed adapters (OpenAI, Anthropic,
  Google); model IDs have bounded safe characters and known family prefixes.
  Authenticated API requests do not follow redirects. Artifact signed downloads
  use a separately validated GitHub storage destination without an auth header.
  Live verification permits only the deployment's HTTPS origin and same-origin
  assets; localhost HTTP is an explicit local-test option. Redirects fail.
- Dependencies: Python standard library for API/report processing; Microsoft
  Playwright for real browser capture, exact version and npm integrity lockfile in
  scripts/review. CI installs this package with --ignore-scripts and installs the
  browser explicitly. The app's requested npm ci runs only without secrets.
  GitHub actions added by this pipeline are pinned to commits. Security scanning
  and npm audit accompany validation; browser pins need routine updates.
- Model boundary: base-branch rubric is trusted policy; PR body, code, PLAN entries,
  screenshots, and model response are untrusted evidence. No tools or shell access
  for the reviewer. Model text is escaped before publication. Findings require
  valid source locations. No automatic merges or source edits.
- Resource bounds: workflow timeouts, concurrency, finite pagination, bounded
  model output and one paid model request per completed eligible run. No automatic
  model retries. Missing configuration, provider failure or truncation fails closed.
- Storage: evidence artifacts retained 14 days, including capture configuration.
  Prompt/source payloads, raw API errors and credentials are not logged. Repository
  source and images are sent to the owner-selected provider; its account retention
  policy applies. OpenAI response storage is disabled. No database, PII ingestion,
  authentication system, uploads service or user-data deletion is introduced.

## STRIDE and abuse cases

| Boundary | Abuse | Control |
| --- | --- | --- |
| PR -> build | Install script steals reviewer key (disclosure/elevation) | No reviewer secret or write token in build; fresh reporting VM |
| Build -> reporter | Forged artifact chooses another PR or overwrites Python (spoofing/tampering) | API-derived identity; fixed artifact name; no ZIP extraction or execution |
| Evidence -> model | PR says ignore rubric, invent approval (tampering) | Role separation, no tools, strict result validation; owner review remains necessary |
| Model -> GitHub | Output injects images, mentions or links (disclosure) | Escape all free text, generate only trusted repository links |
| Re-run -> check | Old run overwrites a new result (repudiation/tampering) | Latest-run/attempt and head rechecks immediately before writes; run links retained |
| APIs -> runner | ZIP bomb, huge diff or repeated paid calls (DoS) | Byte/count/pagination/time limits, no automatic paid retry, concurrency |
| Deployment -> verifier | HTML points at internal URL or stale bundle (SSRF/tampering) | Same-origin asset allowlist, no redirects, artifact-to-live SHA-256 comparisons |

Residual limits: screenshot evidence comes from a PR-controlled runner and is not
an attestation against a malicious contributor. Prompt injection cannot be made
impossible. A model-family declaration is auditable metadata, not proof of who
built code. Maintainers must protect workflow/policy changes and review findings;
this system does not replace those controls. Real phone observations outrank
model judgements. A post-deploy failure reports a bad release but does not roll it
back automatically. Repository settings and the full owner profile remain owner
configuration, not inferred secrets or fabricated policy.

## Manual reviewer amendment (DEC-054)

The gate's reviewer became a model without an API key: GPT-6.1 Sol, reached
through the owner's Codex session. The shape follows from one fixed fact,
that branch protection takes the `Web review` status only from GitHub Actions,
so a human cannot post the verdict directly and the publish step must be a
workflow. Three pieces, each small: a reporter mode (`REVIEW_PROVIDER=manual`)
that does the existing gate checks and then publishes `pending` instead of
calling a model; a local, read-only helper (`manual_prepare.py`) that writes
the exact instructions and evidence the reporter would have sent, built by the
new shared `review_request` in `review.py` so the two paths cannot drift; and a
`workflow_dispatch` publisher (`review-manual.yml` running `manual_publish.py`)
that validates the pasted reply with the unchanged `validate_review` against
the same source context, then writes the comment, check run and status. The
publisher runs trusted default-branch code only, with the reporter's
permissions and concurrency group, and treats its three inputs as untrusted
text: exact-match sha against the current open head, bounded review size, no
writes on rejection, no input echoed to logs. A manual verdict is marked by
`(manual)` in the status description so the reporter leaves it standing for
the same head. The trade recorded in RSK-008: the gate now depends on the
maintainer's machine and on whoever can dispatch the workflow. SECURITY-REVIEW
holds the design walk and the review results.

## Two-way manual review amendment (DEC-061)

DEC-054 left one build unreviewable: a reviewer may not share the builder's
family, Sol is an openai model, so an openai build had no reviewer. The
amendment adds a second manual reviewer, Claude Fable 5.2, for exactly that
family, and changes nothing about how a verdict reaches the gate.

Contract first, in `contract.py`: a `Reviewer` (family, model, name, session),
the two of them (`SOL`, `FABLE`), a route table with a default, and one
function, `manual_reviewer(body)`, that returns the reviewer and the builder
family. The three callers (reporter, prepare helper, publisher) hold no
reviewer of their own, so they cannot disagree. The function does not trust
its own table: after the lookup it requires the reviewer to be one of the two
and of a different family than the builder. Routing is therefore a matter of
who reviews, never of whether a same-family review can happen.

The reviewer is derived, not chosen. Had the dispatch input selected the
reviewer, the person publishing could select the same-family one; with a
derived reviewer the `reviewer` input can only confirm or be refused. It is
still required, because a verdict should say who wrote it on the record that
publishes it. The reply carries the same statement from the other side
(`reviewer`), with `head`, in `MANUAL_SCHEMA`: the model's schema plus those
two fields, used only on the manual path. A model reached through an API needs
neither, since the reporter chose the model and built the request in the same
run, so `SCHEMA`, the provider adapters and the model path's bytes are
unchanged, which a test asserts.

Three choices that could have gone the other way. The reviewer is asked what
it is, not told what to write: an instruction to echo the assigned id would
make every reply pass the check, including one from the wrong model. A
standing verdict is recognised by its exact description, not by the `(manual)`
mark alone, and only for the reviewer the PR is assigned to now, so the status
on a commit and the builder line above it cannot tell different stories. And
Sol's three descriptions are byte-for-byte those of DEC-054, so verdicts
already standing on open PRs are still recognised after the merge.

What it costs: the dispatch command has one more argument, and a reply in the
old form is refused. What it does not claim: identity. Builder family and
reviewer identity are both declarations; the comment says which statements
were compared and that the publisher cannot verify them. SECURITY-REVIEW
holds the walk.

## Planet photo state (WI-033, DEC-039)

The Planets capture state stays one state per viewport: the open row's detail now
must show its reference photo fully loaded before the judgement is taken. The
capture waits for `img.pimg` in the open detail to have `src` and decode, and
asserts the caption's "not live" notice plus the NASA credit link opening in a
new tab with `noopener noreferrer`. Heads without photos skip by the `img ===
null` clause, so the same script serves pre-WI-033 heads. Archive contents are
unchanged (eight images plus manifest), so `contract.py` needs no change and the
6 MB request bound is unaffected. Rubric: DEC-039 governs photo honesty and
legibility; the dial canvas rule is untouched.

The reviewer must keep every string field at most 1000 characters. The schema
declares maxLength but the provider does not enforce it, so the instruction says
so in prose: validation stays strict and a review that still runs long fails
rather than being truncated or retried.

## Phone TONIGHT frame and evidence parts (DEC-058)

Two amendments, both to what a reviewer is able to see. Neither changes what
is trusted or what a verdict is validated against.

The capture kept one rule for all eight images: frame the top of the page.
#51 made the phone's header and time rail taller, the TONIGHT section moved
to y=847 in an 844 px viewport, and `phone-tonight.png` became a second copy
of `phone-loaded.png`: the state opened the ledger and then photographed
none of it. The phone's tonight state now starts its frame at the top of the
TONIGHT section, so the heading, the ring key and the first rows with their
wrapping are in the picture. It is the only state whose frame moves; the
tablet has no tonight state. Two things keep the exception honest. The
capture asserts that at least three whole ledger rows are inside the frame,
so the next layout change that pushes the ledger out fails the capture
instead of producing a plausible picture of something else. And the manifest
records the measured `scrollY` of every frame (zero for the other seven), so
a reviewer is told where the frame is rather than left to infer it. Archive
contents are unchanged (eight images plus manifest, same names and sizes),
and `contract.py` reads no manifest key this adds, so it needs no change and
main's reporter accepts the new manifest as it stands.

The manual path's limits (`LIMITS`, #53) let `evidence.json` approach a
megabyte on one line. On #51 that was more than Sol's file tool would return
in one piece. (Most of what stopped those reviews was later traced to a
proxy in front of Codex that compresses tool output; the reviewer now runs
on a session that reaches the model directly, DEC-059. The parts are still
needed, because Codex's own tool output is cut near 10,000 tokens.)
`manual_prepare.py` therefore also writes `parts/`: the same
text in ordered files of at most 40,000 characters with an INDEX. Three
choices shape it. The parts are derived by parsing the evidence text itself,
not by running the builder a second time, so they cannot disagree with the
file they are a reading aid for; joining a text's parts gives that text
exactly, which the tests check on the bytes on disk. `evidence.json` stays
the authority and nothing reads the parts back: the publisher rebuilds the
source context from the head, so a part cannot alter what a reply is checked
against. And a source path is PR data, so it is never used as a path: it is
reduced to a label inside a numbered name, the finished name is checked
against a fixed pattern, and every target is resolved and required to sit
directly in `parts/`, all before the first write (SECURITY-REVIEW has the
walk). The real path, the one a finding must cite, is carried in the INDEX
line as a JSON string. The model path is untouched: a provider request has
no folder to read.
