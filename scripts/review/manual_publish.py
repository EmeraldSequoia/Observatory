"""Publish a manual reviewer's verdict from inside GitHub Actions (DEC-054, DEC-061).

Runs from review-manual.yml on the default branch with GITHUB_TOKEN. Branch
protection accepts the required `Web review` status only from GitHub Actions,
which is why a maintainer cannot post the verdict with a personal token.

Everything in the dispatch inputs is untrusted text, even when the maintainer
pasted it: `pr` and `sha` are matched exactly against the open PR's current
head, and `review` is bounded, parsed with strict_json and validated by the
same validate_review, against the same source context, that gates a model's
reply. Nothing is written to GitHub until every check has passed, and no input
is echoed to the log: failures print the pipeline's own fixed messages.

Who reviewed is never the dispatcher's choice (DEC-061). The PR's builder line
assigns the reviewer; `reviewer` must name that reviewer, and the reply must
name it as its author and name the head it judged. Three statements, one
answer, or nothing is published. None of them is proof of which model wrote
the reply: they are the maintainer's and the reply's own account, checked for
agreement, and the published comment says so.
"""
import os
from pathlib import Path
import re
import sys
from urllib.parse import quote

from api import GitHub
from contract import (Incomplete, MANUAL_REVIEWERS, MANUAL_REVIEW_LIMIT, manual_reviewer, require, safe_text,
                      strict_json, validate_review)
from manual_prepare import changed_files, open_pr
from review import CHECK, evidence_run, publish_status, render, source_context, update_comment


def validated_inputs(inputs):
    """(pr number, sha, reviewer id, review text) from the dispatch inputs, or an Incomplete naming the field."""
    require(type(inputs) is dict, 'Dispatch inputs are missing.')
    number = inputs.get('pr')
    require(type(number) is str and re.fullmatch(r'[1-9][0-9]{0,6}', number) is not None,
            'Input pr must be the pull request number.')
    sha = inputs.get('sha')
    require(type(sha) is str and re.fullmatch('[0-9a-f]{40}', sha) is not None,
            'Input sha must be the 40-hex PR head commit the review judged.')
    named = inputs.get('reviewer')
    known = [reviewer.id for reviewer in MANUAL_REVIEWERS]
    require(type(named) is str and named in known,
            'Input reviewer must name the reviewer that wrote the reply: ' + ' or '.join(known) + '.')
    review = inputs.get('review')
    require(type(review) is str and 0 < len(review.encode('utf-8')) <= MANUAL_REVIEW_LIMIT,
            f'Input review must be the JSON reply, at most {MANUAL_REVIEW_LIMIT:,} UTF-8 bytes.')
    return int(number), sha, named, review


def publish(github, inputs, run_url, actor=''):
    number, sha, named, raw = validated_inputs(inputs)
    pr = open_pr(github, number)
    require(pr['head']['sha'] == sha, 'Input sha is not the current PR head; prepare and review the current head.')
    body = pr.get('body') or ''
    reviewer, builder = manual_reviewer(body)
    require(named == reviewer.id,
            f'This PR is assigned to {reviewer.id} by its builder family; a review by another reviewer is not published.')
    changed = changed_files(github, pr)
    run = evidence_run(github, pr)
    evidence_url = f'https://github.com/{github.repo}/actions/runs/{run["id"]}/attempts/{run["run_attempt"]}'
    # The same context the helper prepared under, so findings validate against it.
    sources = source_context(github, pr, changed, 'manual')
    review = validate_review(raw, sources, (reviewer, sha))
    conclusion = 'failure' if any(f['severity'] == 'BLOCKING' for f in review['findings']) else 'success'
    message = render(review, github.repo, sha, reviewer.family, reviewer.label, evidence_url, pr['base']['sha'], builder)
    # The actor is GitHub's own login for the dispatcher, bounded and escaped like
    # any other free text; it names who published, beside the run that did. The
    # reviewer id is a contract constant. The sentence says what was checked and
    # no more: agreement between three statements, not the model's identity.
    message += (f'\n\nPublished through `review-manual.yml` by `{safe_text(str(actor)[:60])}` ([publish run]({run_url})). '
                f'Reviewer `{reviewer.id}` is the one assigned to builder family `{builder}`; the reply and the '
                'dispatcher both name it. That is their statement, which the publisher cannot verify.')
    require(len(message) <= 60000, 'Formatted review exceeds GitHub comment limits.')
    fresh = github.call(f'/pulls/{number}')
    require(fresh['state'] == 'open' and fresh['head']['sha'] == sha and fresh['body'] == pr['body']
            and fresh['base']['sha'] == pr['base']['sha'],
            'PR head, base or body changed while validating; dispatch again against the current head.')
    # The evidence can move too: a re-run of the evidence workflow that fails while
    # this publish validates must not be overtaken by a success built on the older
    # attempt (found by an independent review of this change). Re-resolve it last,
    # immediately before any write, and require the very run and attempt judged.
    latest = evidence_run(github, pr)
    require((latest['id'], latest['run_attempt']) == (run['id'], run['run_attempt']),
            'The evidence run changed while validating; prepare and review again.')
    update_comment(github, pr, message)
    # Complete the reporter's waiting check run when there is one, else create
    # the check run the reporter would have completed. Branch protection reads
    # the status below; the check run carries the comment into the checks tab.
    checks = github.pages(f'/commits/{sha}/check-runs?check_name={quote(CHECK)}&filter=all', 'check_runs')
    waiting = [c for c in checks if c.get('app', {}).get('slug') == 'github-actions' and c.get('status') != 'completed']
    completion = {'status': 'completed', 'conclusion': conclusion,
                  'output': {'title': f'{CHECK} (manual)', 'summary': message}}
    if waiting:
        github.call(f'/check-runs/{waiting[0]["id"]}', completion, 'PATCH')
    else:
        github.call('/check-runs', {'name': CHECK, 'head_sha': sha, 'details_url': run_url,
                                    'external_id': f'day4-manual:{os.environ.get("GITHUB_RUN_ID", "local")}', **completion})
    require(publish_status(github, sha, conclusion, reviewer.description(conclusion), run_url),
            'The commit status could not be published; the comment and check run are in place. Re-run this workflow.')
    print(f'{CHECK}: {conclusion} (manual) published on {sha}')
    return 0 if conclusion == 'success' else 1


if __name__ == '__main__':
    try:
        event = strict_json(Path(os.environ['GITHUB_EVENT_PATH']).read_bytes())
        run_url = f'https://github.com/{os.environ["GITHUB_REPOSITORY"]}/actions/runs/{int(os.environ["GITHUB_RUN_ID"])}'
        github = GitHub(os.environ['GITHUB_REPOSITORY'], os.environ['GITHUB_TOKEN'])
        sys.exit(publish(github, event.get('inputs') if type(event) is dict else None, run_url, os.environ.get('GITHUB_ACTOR', '')))
    except Incomplete as error:
        print(f'Manual review not published: {error}', file=sys.stderr)
        sys.exit(1)
    except Exception:
        print('Manual review not published: unexpected input, evidence or API shape.', file=sys.stderr)
        sys.exit(1)
