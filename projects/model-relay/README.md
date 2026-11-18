# Model Relay

A Python 3.9+ local CLI for short, resumable handoffs between models.
It sends only the task and its named dependency results. It does not import
a chat history, crawl a repository, apply model-generated patches, or submit
messages to browser sessions.

## Automatic workflow (PowerShell, repository root)

With GEMINI_API_KEY set and both CLIs authenticated:

    $run = Join-Path $env:LOCALAPPDATA 'ModelRelay\csv-auto'
    python projects/model-relay/relay.py projects/model-relay/automatic.json --plan
    python projects/model-relay/relay.py projects/model-relay/automatic.json --state $run --allow-remote gemini --allow-remote codex --allow-remote claude

Gemini Flash-Lite writes the checklist, Codex drafts the implementation,
and Claude reviews it. No browser step. Each provider gets one automatic
attempt; the results and reported usage go to state.json in the run folder.
The Gemini model is set in automatic.json. Use a model your API project can
access. The preview command does not call any model.

## Manual web handoff (optional)

    $relay = 'projects/model-relay/relay.py'
    $recipe = 'projects/model-relay/example.json'
    $run = Join-Path $env:LOCALAPPDATA 'ModelRelay\csv-demo'
    python $relay --detect
    python $relay $recipe --plan
    python $relay $recipe --state $run

The first task exports outline.handoff.txt. Paste it into ChatGPT and save the
reply as outline.txt outside the portfolio. Then:

    python $relay $recipe --state $run --answer outline 'C:\path\to\outline.txt'
    python $relay $recipe --state $run --allow-remote codex --allow-remote claude

The second command requires separately installed, authenticated CLIs. Codex
runs in a temporary directory with its read-only sandbox; Claude's tools are
disabled. Their deliverables are text for you to review. Substitute
codex-manual or claude-web in your recipe for copy-and-paste handoffs.
A recipe change requires a new run directory.

## Route the small work

- For Ollama, start the local server and use provider ollama. Choose an installed
  model with the task's model field or RELAY_OLLAMA_MODEL. With exactly one
  installed model, selection is automatic. No model is downloaded for you.
- For Gemini API use provider gemini, set GEMINI_API_KEY and RELAY_GEMINI_MODEL
  (or set the task's model), and pass --allow-remote gemini. Gemini API usage
  is separate from Gemini web. Use gemini-web for manual handoffs.
- Use chatgpt-web for small tasks you want to paste into ChatGPT yourself.
- Put Codex or Claude on implementation drafts and targeted review.
- Mark sensitive Ollama tasks local_only: true. Their results cannot flow to
  remote or manual tasks, including through other local tasks. Review prompts
  yourself before sharing; this is not a secret detector.

## What the budget controls

max_calls is a per-run limit on automatic attempts for each remote provider.
Attempts count even when they fail; a failure does not cause retries or a
more expensive fallback. On resume, completed tasks are skipped. Each handoff
has a 6,500-character input cap and each saved result has a 2,400-character cap.
Gemini and Ollama also receive generation limits. The CLI records usage when
returned by the provider. Character caps and attempt counts do not guarantee
a token, price, or subscription limit, and the tool cannot read remaining web
or subscription quotas.

Run folders hold prompts and responses in plaintext. Keep them outside the
website repository. Each run uses a local lock to prevent duplicate calls if
two terminals try to resume the same workflow.
