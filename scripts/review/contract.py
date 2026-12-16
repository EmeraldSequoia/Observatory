"""Boundaries for model output and untrusted screenshot artifacts; no I/O."""
import io
import json
import re
import struct
from typing import NamedTuple
import zipfile

# Day 4's three states, then the two other views of the same instrument
# (DEC-038): the Planets ledger with its second row chosen (which lights the
# ring on the shared dial, as Day 4's own second row did), and a
# constellation chart. The phone carries every state; the tablet carries the
# three views only, because the provider refuses requests near 6 MB and the
# tablet's Day 4 captures are the heaviest images.
STATES = ('loaded', 'month', 'tonight', 'planets', 'constellations')
DEVICES = {'phone': ((390, 844), STATES), 'tablet': ((820, 1180), ('loaded', 'planets', 'constellations'))}
IMAGES = {f'{device}-{state}.png': size for device, (size, states) in DEVICES.items() for state in states}
CANON = {'DEC-026', 'DEC-027', 'DEC-035', 'DEC-036', 'DEC-038', 'REQ-011'}
# Reviewer model id -> the underlying model family, which is what the
# independence check compares against the builder's declaration. The two
# free-tier models stay usable after the Go account's weekly usage limit;
# OpenCode calls them unlimited "for a limited time", so they may be withdrawn.
OPENCODE_GO_MODELS = {'qwen3.7-plus': 'qwen', 'step-5-preview-free': 'stepfun', 'longcat-2.5-preview-free': 'meituan'}
# Real model families a builder may declare, matched case-insensitively. A
# proxy or gateway vendor (OpenCode Go, OpenRouter, Bedrock...) is not a family:
# routing through a different gateway does not establish independence.
BUILDER_FAMILIES = ('openai', 'anthropic', 'google', 'qwen', 'glm')
# The one honest declaration for a builder served through a gateway whose
# underlying model cannot be identified from inside the session. Matched
# verbatim (case-sensitive, no prefix, suffix or compound), unlike the families
# above, so it is typed on purpose rather than reached by a near-miss. Cost, for
# PRs declaring this value only: the reviewer/builder independence check cannot
# run, because a routed model is not guaranteed to differ from the reviewer's
# family. Nothing downstream compensates; the published comment names the
# builder family so the skipped check is visible rather than silent.
ROUTED_UNKNOWN = 'routed-unknown'
# Manual mode (DEC-054): with REVIEW_PROVIDER set to MANUAL_PROVIDER the reporter
# calls no model and reads no key. It publishes a pending status, and the
# verdict arrives later through review-manual.yml. MANUAL_MARK is part of every
# manual verdict's status description, which is how the reporter recognises one
# on a commit and leaves it standing.
MANUAL_PROVIDER = 'manual'
MANUAL_MARK = '(manual)'


class Reviewer(NamedTuple):
    """A manual reviewer: a model the owner reaches through a session of their own, with no API key."""
    family: str  # What the independence check compares the builder's family against.
    model: str
    name: str  # As a person reads it, in statuses and comments.
    via: str  # The owner's session that reaches the model.

    @property
    def id(self):
        """`family/model`: the one spelling used in the evidence, the reply and the dispatch input."""
        return f'{self.family}/{self.model}'

    @property
    def label(self):
        return f'{self.model} (manual, via {self.via})'

    def description(self, state):
        """The commit status description for `state`: pending, success or failure. At most 140 characters."""
        return {'pending': f'Awaiting {self.name} review; see the review comment.',
                'success': f'{self.name} review passed {MANUAL_MARK}; see the review comment.',
                'failure': f'{self.name} review found blocking findings {MANUAL_MARK}; see the review comment.'}[state]


# The two manual reviewers, and which one reviews which builder (DEC-061).
# A reviewer may never share the builder's family, and the reviewer is derived
# from the builder's declaration alone: nobody dispatching a verdict chooses it.
# GPT-6.1 Sol reviews every build it is independent of, as it has since
# DEC-054; Claude Fable 5.2 reviews the one family Sol cannot, openai. A
# routed-unknown builder goes to Sol as before, with independence reported as
# not established. Sol's descriptions are unchanged from DEC-054, so a verdict
# already standing on a commit is still recognised.
SOL = Reviewer('openai', 'gpt-6.1-sol', 'GPT-6.1 Sol', 'Codex')
FABLE = Reviewer('anthropic', 'claude-fable-5-2', 'Claude Fable 5.2', 'Claude Code')
MANUAL_REVIEWERS = (SOL, FABLE)
MANUAL_ROUTES = {'openai': FABLE}  # Builder family -> reviewer; every other declaration goes to MANUAL_DEFAULT.
MANUAL_DEFAULT = SOL
# GitHub caps a workflow_dispatch payload at 65,535 characters; the review input
# is bounded below that before it is parsed.
MANUAL_REVIEW_LIMIT = 64_000


class Incomplete(Exception):
    """Safe to publish: pipeline diagnostics or bounded, redacted provider error excerpts."""


def require(condition, message):
    if not condition:
        raise Incomplete(message)


def opencode_go_family(model):
    """The model family behind an approved OpenCode Go reviewer; any other id fails before a request."""
    require(model in OPENCODE_GO_MODELS,
            'OpenCode Go reviewer must be an approved vision model: ' + ', '.join(OPENCODE_GO_MODELS) + '.')
    return OPENCODE_GO_MODELS[model]


def object_schema(properties):
    return {'type': 'object', 'properties': properties, 'required': list(properties),
            'additionalProperties': False}


def string_schema(limit=1000):
    return {'type': 'string', 'minLength': 1, 'maxLength': limit}


def builder_family(body):
    """The builder family a PR body declares: an allowlisted constant, never raw PR text.

    Exactly one Builder-Model-Family line, naming a real family (matched
    case-insensitively, returned lower-case) or exactly ROUTED_UNKNOWN.
    """
    declarations = re.findall(r'^Builder-Model-Family:[ \t]*([^\r\n]*)\r?$', body, re.M | re.I)
    require(len(declarations) == 1, 'PR body must contain exactly one Builder-Model-Family line.')
    declared = declarations[0].strip()
    if declared == ROUTED_UNKNOWN:
        return declared
    builder = declared.lower()
    require(builder in BUILDER_FAMILIES,
            f'Builder-Model-Family must be {", ".join(BUILDER_FAMILIES[:-1])} or {BUILDER_FAMILIES[-1]} '
            f'(not a proxy provider), or exactly {ROUTED_UNKNOWN} when a gateway hides the builder model.')
    return builder


def manual_reviewer(body):
    """(reviewer, builder family) for a PR body in manual mode (DEC-061).

    The reporter, the prepare helper and the publisher all ask here, so they
    cannot disagree about who reviews a PR. The route is looked up, and then
    the independence it is meant to give is checked rather than assumed: a
    route that would hand a builder to its own family is refused, so a wrong
    edit to the table fails closed instead of approving same-family review.
    """
    builder = builder_family(body)
    reviewer = MANUAL_ROUTES.get(builder, MANUAL_DEFAULT)
    require(reviewer in MANUAL_REVIEWERS and builder != reviewer.family,
            'Reviewer and builder must use different model families; no manual reviewer is assigned to this builder family.')
    return reviewer, builder


SCHEMA = object_schema({
    'complete': {'type': 'boolean'},
    'summary': string_schema(1500),
    'findings': {'type': 'array', 'maxItems': 30, 'items': object_schema({
        'severity': {'type': 'string', 'enum': ['BLOCKING', 'ADVISORY']},
        'category': {'type': 'string', 'enum': ['spec', 'architecture', 'visual', 'security']},
        'file': string_schema(250), 'line': {'type': 'integer', 'minimum': 1},
        'title': string_schema(160), 'evidence': string_schema(1200), 'fix': string_schema(500),
    })},
    'screenshots': {'type': 'array', 'minItems': len(IMAGES), 'maxItems': len(IMAGES), 'items': object_schema({
        'file': {'type': 'string', 'enum': list(IMAGES)},
        'legibility': {'type': 'string', 'enum': ['LEGIBLE', 'ILLEGIBLE', 'UNCERTAIN']},
        'reason': string_schema(700),
    })},
})


# What a manual reviewer returns: the same review, plus the two statements that
# bind it (DEC-061). `reviewer` is the model's own account of what it is, as
# Reviewer.id; `head` is the commit it read from the evidence. A model reached
# through an API needs neither: the reporter itself chose the model and built
# the request, in one run.
MANUAL_SCHEMA = object_schema({'reviewer': string_schema(100), 'head': string_schema(40), **SCHEMA['properties']})


def validate_schema(value, schema):
    kind = schema['type']
    expected = {'object': dict, 'array': list, 'string': str, 'integer': int, 'boolean': bool}[kind]
    require(type(value) is expected, 'Reviewer response has an invalid field type.')
    if kind == 'object':
        require(set(value) == set(schema['properties']), 'Reviewer response has missing or unknown fields.')
        for key, child in schema['properties'].items():
            validate_schema(value[key], child)
    elif kind == 'array':
        require(schema.get('minItems', 0) <= len(value) <= schema['maxItems'], 'Reviewer response has an invalid array size.')
        for item in value:
            validate_schema(item, schema['items'])
    elif kind == 'string':
        require(schema.get('minLength', 1) <= len(value) <= schema.get('maxLength', 1000), 'Reviewer text exceeds field limits.')
    elif kind == 'integer':
        require(value >= schema['minimum'], 'Reviewer line number is invalid.')
    if 'enum' in schema:
        require(value in schema['enum'], 'Reviewer response has an unknown enum value.')


def strict_json(raw):
    def pairs(items):
        result = {}
        for key, value in items:
            require(key not in result, 'Duplicate JSON keys in evidence or response.')
            result[key] = value
        return result
    try:
        return json.loads(raw, object_pairs_hook=pairs,
                          parse_constant=lambda _: require(False, 'Non-finite JSON number.'))
    except (ValueError, RecursionError, UnicodeError) as error:
        raise Incomplete('Evidence or reviewer returned invalid JSON.') from error


def validate_review(raw, sources, binding=None):
    """The review in `raw`, validated; an Incomplete says why it cannot be published.

    binding is None for a model's reply. For a manual reply it is (reviewer,
    head): the reply must then follow MANUAL_SCHEMA, name that very reviewer
    and that very head commit, before anything else in it is considered.
    """
    # Some Messages providers fence JSON despite the prompt. Remove only one
    # whole-response wrapper; never search for a JSON substring or repair it.
    if type(raw) is str:
        fenced = re.fullmatch(r'```(?:json)?[ \t]*\r?\n(.*?)\r?\n```', raw.strip(), re.S)
        if fenced:
            raw = fenced[1]
    review = strict_json(raw)
    validate_schema(review, SCHEMA if binding is None else MANUAL_SCHEMA)
    if binding is not None:
        reviewer, head = binding
        require(review['reviewer'] == reviewer.id,
                f'The reply does not name {reviewer.id}, the reviewer assigned to this PR, as its author.')
        require(review['head'] == head, 'The reply was written for a different head commit than the one under review.')
    require(review['complete'], 'The model could not complete its review.')
    require({item['file'] for item in review['screenshots']} == set(IMAGES), 'Every screenshot needs exactly one judgement.')
    require(all(item['legibility'] != 'UNCERTAIN' for item in review['screenshots']), 'The model could not assess screenshot legibility.')
    for finding in review['findings']:
        require(finding['file'] in sources, 'A finding cites a file outside the supplied source context.')
        require(finding['line'] <= len(sources[finding['file']].splitlines()), 'A finding cites a nonexistent line.')
    for shot in review['screenshots']:
        if shot['legibility'] == 'ILLEGIBLE':
            require(any(f['severity'] == 'BLOCKING' and f['category'] == 'visual'
                        and shot['file'] in f['evidence'] for f in review['findings']),
                    'An illegible screenshot requires a located BLOCKING visual finding.')
    review['findings'].sort(key=lambda item: item['severity'] != 'BLOCKING')
    return review


def read_artifact(data):
    require(len(data) <= 16 * 1024 * 1024, 'Screenshot archive too large.')
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            require(len(entries) == len(IMAGES) + 1 and {e.filename for e in entries} == set(IMAGES) | {'manifest.json'},
                    'Screenshot archive has missing, duplicate or unexpected entries.')
            require(sum(e.file_size for e in entries) <= 16 * 1024 * 1024, 'Expanded screenshot archive too large.')
            require(all(e.file_size <= (100000 if e.filename == 'manifest.json' else 2 * 1024 * 1024)
                        and not e.is_dir() for e in entries), 'Invalid screenshot archive entry size.')
            images = {name: archive.read(name) for name in IMAGES}
            manifest = strict_json(archive.read('manifest.json'))
    except (zipfile.BadZipFile, RuntimeError, OSError) as error:
        raise Incomplete('Invalid screenshot archive.') from error
    for name, image in images.items():
        require(len(image) >= 24 and image[:8] == b'\x89PNG\r\n\x1a\n' and image[12:16] == b'IHDR', 'Invalid PNG screenshot.')
        require(struct.unpack('>II', image[16:24]) == IMAGES[name], 'Screenshot dimensions do not match CSS viewport.')
    require(type(manifest) is dict and manifest.get('version') == 1 and manifest.get('scale') == 'css', 'Invalid capture manifest.')
    require(manifest.get('time') == '2026-09-02T23:00:00.000Z'
            and manifest.get('timezone') == 'America/New_York'
            and manifest.get('station') == {'lat': 40, 'lon': -74}, 'Capture fixture changed; update trusted policy first.')
    shots = manifest.get('screenshots')
    require(type(shots) is list and len(shots) == len(IMAGES) and all(type(s) is dict for s in shots), 'Incomplete capture manifest.')
    require({s.get('file') for s in shots} == set(IMAGES), 'Capture manifest does not match images.')
    for shot in shots:
        require(shot.get('errors') == [], 'Browser errors were recorded during capture.')
        width, height = IMAGES[shot['file']]
        require(shot.get('viewport') == {'width': width, 'height': height}, 'Manifest viewport mismatch.')
    return images, manifest


def provider_config(provider, model, body):
    require(provider in ('openai', 'anthropic', 'google', 'opencode-go'),
            'Set REVIEW_PROVIDER to openai, anthropic, google or opencode-go.')
    require(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,99}', model or ''), 'Set REVIEW_MODEL to a valid vision model ID.')
    prefixes = {'openai': r'(?:gpt-|o[1-9])', 'anthropic': r'claude-', 'google': r'gemini-'}
    if provider == 'opencode-go':
        family = opencode_go_family(model)
    else:
        require(re.match(prefixes[provider], model), 'REVIEW_MODEL does not match the configured provider family.')
        family = provider
    builder = builder_family(body)
    # routed-unknown has no family to compare against the reviewer's: independence
    # is unknown, not established.
    require(builder == ROUTED_UNKNOWN or builder != family, 'Reviewer and builder must use different model families.')
    return builder


def plan_entries(plan, body):
    cited = set(re.findall(r'\b(?:DEC|REQ|WI|CHK|SEAM)-\d{3}\b', body))
    require(cited, 'PR body must cite at least one PLAN.md entry.')
    wanted = cited | CANON
    lines = plan.splitlines()
    selected = {}
    for index, line in enumerate(lines):
        match = re.match(r'^- ((?:DEC|REQ|WI|CHK|SEAM)-\d{3})\b', line)
        if match and match[1] in wanted:
            end = index + 1
            while end < len(lines) and not re.match(r'^(?:- [A-Z]+-\d{3}\b|## )', lines[end]):
                end += 1
            selected[match[1]] = '\n'.join(f'{i + 1}: {lines[i]}' for i in range(index, end)).strip()
    require(wanted <= set(selected), 'One or more cited/standing PLAN.md entries are missing.')
    return selected


GENERATED_PREFIXES = ('web/public/',)


def is_generated(path):
    """Generated assets (chart data, PWA manifest, icons) are reviewed through
    their generator and tests, never as source or diff text."""
    return path.startswith(GENERATED_PREFIXES)


def strip_generated(diff):
    """Drop every file section of a unified diff whose path is generated. The
    sections keep their order; nothing else in the diff is touched."""
    sections = []
    for index, section in enumerate(diff.split('\ndiff --git ')):
        head = section if index == 0 else 'diff --git ' + section
        first = head.split('\n', 1)[0]
        path = first.removeprefix('diff --git a/').split(' b/', 1)[0] if first.startswith('diff --git a/') else ''
        if not is_generated(path):
            sections.append(head)
    return '\n'.join(sections)


# Files too large to send whole, whose changes the reviewer still needs in
# place. PLAN.md is ~160 KB: sent whole it overflowed the source limit on #46
# and forced its plan entries into a PR of their own (#47). The diff carries
# every changed line, plan_entries carries the cited and standing entries, and
# a PR that does not touch PLAN.md never received the whole file either; so an
# excerpt around the changed lines, at their real line numbers, loses nothing a
# reviewer was otherwise given.
EXCERPTED = ('PLAN.md',)
EXCERPT_CONTEXT = 3


def changed_lines(diff, path):
    """The new-file line numbers a unified diff adds to `path`, and the line at
    which each run of pure deletions lands, so a deletion is shown in place."""
    wanted = set()
    current, in_hunk, line = None, False, 0
    for text in diff.split('\n'):
        if text.startswith('diff --git '):
            current = text.split(' b/', 1)[1] if ' b/' in text else None
            in_hunk = False
            continue
        if current != path:
            continue
        hunk = re.match(r'^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@', text)
        if hunk:
            in_hunk, line = True, int(hunk[1])
            continue
        if not in_hunk:
            continue
        if text.startswith('+'):
            wanted.add(line)
            line += 1
        elif text.startswith('-'):
            wanted.add(max(line, 1))
        elif text.startswith(' '):
            line += 1
    return wanted


def excerpt(text, wanted, context=EXCERPT_CONTEXT):
    """`text` as numbered lines, keeping only those within `context` of a wanted
    line; each run left out is one marker naming the lines it stands for.
    Lines are split on newlines only, as git numbers them: splitlines() would
    also break on U+2028, form feeds and the like, and a PR could plant those
    to slide the excerpt off the lines its diff changes."""
    lines = text.split('\n')
    if lines and lines[-1] == '':
        lines.pop()
    keep = sorted({n for w in wanted for n in range(w - context, w + context + 1) if 1 <= n <= len(lines)})
    out, previous = [], 0
    for n in keep:
        if n != previous + 1:
            out.append(f'... lines {previous + 1}-{n - 1} unchanged, not shown')
        out.append(f'{n}: {lines[n - 1]}')
        previous = n
    if previous < len(lines):
        out.append(f'... lines {previous + 1}-{len(lines)} unchanged, not shown')
    return '\n'.join(out)


def relevant(path):
    return path.startswith(('web/', 'scripts/review/')) or path in {
        'PLAN.md', '.github/review-rubric.md', '.github/workflows/review-web.yml',
        '.github/workflows/review-web-report.yml', '.github/workflows/review-manual.yml',
        '.github/workflows/deploy-web.yml'}


def safe_text(value):
    # Backslash-escape Markdown, HTML and URL punctuation; suppress mention parsing.
    return re.sub(r'([\\`*_{}\[\]()<>#+\-.!|:/&])', r'\\\1', value).replace('@', '@\u200b').replace('\r', '').replace('\n', ' ')
