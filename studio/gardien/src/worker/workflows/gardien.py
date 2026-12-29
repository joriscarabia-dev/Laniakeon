"""Gardien Laniakeon : validation des PR et journal du certificateur.

Deux modes d'appel :
- Trigger GitHub (webhook) : l'entrée est la requête brute du fournisseur ;
  `pull_request` (opened/synchronize) -> validation de la PR,
  `push` sur main touchant `poesie-xxe/data/` -> publication du journal.
- Appel direct (depuis Vibe ou Studio) : {"mode": "valider_pr", "pr": 86}
  ou {"mode": "publier_journal"}.
"""

from __future__ import annotations

import json
import os
import re
import unicodedata
from datetime import datetime, timedelta, timezone
from typing import Any

import mistralai.workflows as workflows
from mistralai.workflows.plugins.triggers import github

REPO = os.environ.get("GARDIEN_REPO", "joriscarabia-dev/Laniakeon")
JOURNAL_TITLE = "Journal Laniakeon"
RAW_BASE = "https://raw.githubusercontent.com/" + REPO
API = "https://api.github.com"

SECRET_PATTERNS = [
    (re.compile(r"ghp_[A-Za-z0-9]{20,}"), "jeton GitHub (ghp_…)"),
    (re.compile(r"github_pat_[A-Za-z0-9_]{20,}"), "jeton fin GitHub (github_pat_…)"),
    (re.compile(r"gho_[A-Za-z0-9]{20,}"), "jeton OAuth GitHub (gho_…)"),
    (re.compile(r"sk-[A-Za-z0-9]{20,}"), "clé API (sk-…)"),
    (re.compile(r"AKIA[0-9A-Z]{16}"), "clé AWS (AKIA…)"),
]
UNWANTED_FILE_RE = re.compile(r"(\.csv$|\.log$|rapport-auteurs|removals\.local|__pycache__|\.pyc$)")
VERSION_RE = re.compile(r"APP_VERSION\s*=\s*'v(\d+)'")
CACHE_RE = re.compile(r"const CACHE\s*=\s*'poetes-xxe-v(\d+)'")


def gh_token() -> str:
    for key in ("laniakeon_gh_token", "LANIAKEON_GH_TOKEN", "GARDIEN_GH_TOKEN"):
        value = (os.environ.get(key) or "").strip()
        if value:
            return value
    raise RuntimeError(
        "Secret GitHub absent : creez le secret d'espace de travail laniakeon_gh_token dans Studio "
        "puis liez-le au deploiement (deploy_workflow_deployment, secrets)."
    )


def gh_headers(token: str) -> dict:
    return {
        "Authorization": "Bearer " + token,
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "gardien-laniakeon",
    }


async def gh_json(client: httpx.AsyncClient, token: str, path: str) -> Any:
    res = await client.get(API + path, headers=gh_headers(token))
    res.raise_for_status()
    return res.json()


async def gh_raw(client: httpx.AsyncClient, sha: str, path: str) -> str:
    res = await client.get(f"{RAW_BASE}/{sha}/{path}")
    res.raise_for_status()
    return res.text


def scan_secrets(patch: str) -> list:
    hits = []
    for pattern, label in SECRET_PATTERNS:
        if pattern.search(patch):
            hits.append(label)
    return hits


def extract_version(html: str, pattern: re.Pattern) -> int:
    m = pattern.search(html)
    return int(m.group(1)) if m else 0


async def run_checks(pr_number: int) -> dict:
    import httpx

    token = gh_token()
    findings = []
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        pr = await gh_json(client, token, f"/repos/{REPO}/pulls/{pr_number}")
        files = []
        page = 1
        while True:
            chunk = await gh_json(client, token, f"/repos/{REPO}/pulls/{pr_number}/files?per_page=100&page={page}")
            files.extend(chunk)
            if len(chunk) < 100:
                break
            page += 1
        head_sha = pr["head"]["sha"]
        base_sha = pr["base"]["sha"]

        touched_names = [f["filename"] for f in files]
        for f in files:
            patch = f.get("patch") or ""
            for label in scan_secrets(patch):
                findings.append(f"Donnee sensible ({label}) detectee dans {f['filename']} — retirez-la et REVOQUEZ le jeton.")
        for name in touched_names:
            if UNWANTED_FILE_RE.search(name):
                findings.append(f"Fichier parasite committe : {name}")

        if "poesie-xxe/index.html" in touched_names or "poesie-xxe/sw.js" in touched_names:
            try:
                head_index = await gh_raw(client, head_sha, "poesie-xxe/index.html")
                head_sw = await gh_raw(client, head_sha, "poesie-xxe/sw.js")
                base_index = await gh_raw(client, base_sha, "poesie-xxe/index.html")
                v_head = extract_version(head_index, VERSION_RE)
                v_base = extract_version(base_index, VERSION_RE)
                c_head = extract_version(head_sw, CACHE_RE)
                if not v_head or not c_head:
                    findings.append("Version introuvable : APP_VERSION (index.html) ou CACHE (sw.js) absent.")
                if v_head and c_head and v_head != c_head:
                    findings.append(f"Versions desynchronisees : APP_VERSION v{v_head} != CACHE v{c_head} (sw.js).")
                if v_head and v_base and v_head <= v_base:
                    findings.append(f"Version non bumpee : v{v_head} <= v{v_base} de main — montez APP_VERSION et CACHE.")
            except httpx.HTTPStatusError as e:
                findings.append(f"Fichier version illisible ({e.response.status_code}).")

        if pr.get("mergeable_state") == "dirty":
            findings.append("Conflits avec main — fusionnez main dans la branche ou resoudre via l'editeur web.")

    return {
        "pr": pr_number,
        "title": pr.get("title", ""),
        "draft": pr.get("draft", False),
        "head": pr.get("head", {}).get("ref", ""),
        "head_sha": pr.get("head", {}).get("sha", ""),
        "ok": not findings,
        "findings": findings,
        "files": touched_names,
    }


def review_body(checks: dict) -> str:
    if checks["ok"]:
        lines = ["🤖 **Gardien Laniakeon — vérifications mécaniques : ✅ rien à signaler.**", ""]
        if not checks.get("draft"):
            lines.append("⚡ **Fusion automatique** : cette PR est fusionnée dans main par le Gardien, sans intervention humaine.")
            lines.append("")
    else:
        lines = ["🤖 **Gardien Laniakeon — vérifications mécaniques : ⚠️ problèmes détectés.**", ""]
        for f in checks["findings"]:
            lines.append(f"- ⚠️ {f}")
        lines.append("")
    lines.append("Fichiers touchés : " + (", ".join("`" + n + "`" for n in checks["files"][:15]) or "aucun"))
    lines.append("")
    lines.append("_Vérifications : secrets/jetons dans le diff, fichiers parasites, cohérence des versions APP_VERSION/CACHE, conflits avec main._")
    return "\n".join(lines)


def alerte_marker(checks: dict) -> str:
    return f"[gardien:pr:{checks['pr']}:{checks.get('head_sha') or 'sans-sha'}]"


def alerte_body(checks: dict) -> str:
    lines = [
        f"🤖 **Gardien Laniakeon — correction demandée pour la PR #{checks['pr']}**",
        alerte_marker(checks),
        "",
        f"- PR : [#{checks['pr']}](https://github.com/{REPO}/pull/{checks['pr']})",
        f"- Branche : `{checks.get('head', '')}`",
        f"- Commit : `{checks.get('head_sha', '')}`",
        "- Problèmes détectés :",
    ]
    lines.extend(f"  - {finding}" for finding in checks["findings"])
    lines.extend([
        "",
        "Corrigez la branche de cette PR et poussez le correctif ; le Gardien la revalidera automatiquement.",
    ])
    return "\n".join(lines)


async def trouver_ou_creer_journal(client, token: str) -> dict:
    issues = await gh_json(client, token, f"/repos/{REPO}/issues?state=open&per_page=100")
    for issue in issues:
        if JOURNAL_TITLE in (issue.get("title") or "") and "pull_request" not in issue:
            return issue
    created = await client.post(
        f"{API}/repos/{REPO}/issues",
        headers=gh_headers(token),
        json={"title": "📒 " + JOURNAL_TITLE, "body": "Journal publié automatiquement par le Gardien Laniakeon."},
    )
    created.raise_for_status()
    return created.json()


async def commentaire_existant(client, token: str, issue_number: int, marker: str) -> bool:
    for page in range(1, 11):
        comments = await gh_json(
            client, token, f"/repos/{REPO}/issues/{issue_number}/comments?per_page=100&page={page}"
        )
        if any(marker in (comment.get("body") or "") for comment in comments):
            return True
        if len(comments) < 100:
            return False
    return False


async def publier_alerte_pr(checks: dict) -> dict:
    if checks.get("ok") or checks.get("draft"):
        return {"sent": False, "reason": "aucune_alerte_requise"}
    import httpx

    token = gh_token()
    marker = alerte_marker(checks)
    async with httpx.AsyncClient(timeout=60) as client:
        target = await trouver_ou_creer_journal(client, token)
        if await commentaire_existant(client, token, target["number"], marker):
            return {"sent": False, "issue": target["number"], "reason": "alerte_deja_publiee"}
        res = await client.post(
            f"{API}/repos/{REPO}/issues/{target['number']}/comments",
            headers=gh_headers(token),
            json={"body": alerte_body(checks)},
        )
        res.raise_for_status()
    return {"sent": True, "issue": target["number"], "marker": marker}


@workflows.activity(start_to_close_timeout=timedelta(minutes=6), retry_policy_max_attempts=3)
async def valider_pr_impl(pr_number: int) -> dict:
    import httpx

    checks = await run_checks(pr_number)
    token = gh_token()
    event = "COMMENT"
    merge_status = "non tentée (brouillon)" if checks["draft"] else "non tentée (problèmes détectés)"
    async with httpx.AsyncClient(timeout=60) as client:
        await client.post(
            f"{API}/repos/{REPO}/pulls/{pr_number}/reviews",
            headers=gh_headers(token),
            json={"event": event, "body": review_body(checks)},
        )
        if checks["ok"] and not checks["draft"]:
            merge_res = await client.put(
                f"{API}/repos/{REPO}/pulls/{pr_number}/merge",
                headers=gh_headers(token),
                json={"merge_method": "merge"},
            )
            if merge_res.status_code == 200:
                merge_status = "fusionnée ✅"
            elif merge_res.status_code in (405, 409):
                merge_status = "en attente (PR non fusionnable pour le moment)"
            else:
                merge_res.raise_for_status()
    checks["review"] = event
    checks["merge"] = merge_status
    checks["alert"] = None
    if not checks["ok"] and not checks["draft"]:
        checks["alert"] = await publier_alerte_pr(checks)
    return checks


def norm_titre(value: str) -> str:
    text = str(value or "").lower().replace("œ", "oe").replace("Œ", "OE")
    text = unicodedata.normalize("NFD", text)
    text = "".join(char for char in text if not unicodedata.combining(char))
    text = re.sub(r"[^a-z0-9]+", " ", text).strip()
    return re.sub(r"^(le|la|les|l|un|une|du|de la|des|d) ", "", text)


def certified_work_count(author: dict) -> int:
    certifications = {norm_titre(key): value for key, value in (author.get("workCert") or {}).items()}
    traces = {norm_titre(key): value for key, value in (author.get("workCertTrace") or {}).items()}
    seen = set()
    total = 0
    for work in author.get("works") or []:
        key = norm_titre(work)
        if not key or key in seen:
            continue
        seen.add(key)
        value = certifications.get(key)
        if not value:
            continue
        if value in {"fiable", "admin", "wd", "ol", "gb"}:
            total += 1
            continue
        if value != "bnf":
            continue
        trace = traces.get(key) or {}
        if trace.get("sourceCode") == "bnf" and trace.get("verdict") == "poetic" and trace.get("proofType") in {"subject", "genre"}:
            total += 1
    return total


def journal_from_data(base: dict, removals: dict, commits: list) -> dict:
    authors = base.get("authors", [])
    statuses = {}
    works_total = 0
    works_cert = 0
    for author in authors:
        status = (author.get("authorCert") or {}).get("status") or "sans statut"
        statuses[status] = statuses.get(status, 0) + 1
        works_total += len(author.get("works") or [])
        works_cert += certified_work_count(author)
    last = (commits or [{}])[0]
    commit_date = ((last.get("commit") or {}).get("committer") or {}).get("date", "?")
    removed_authors = removals.get("ecartes", []) or []
    removed_works = removals.get("oeuvres", []) or []

    lines = [
        "🤖 **Journal du certificateur — " + datetime.now(timezone.utc).strftime("%d/%m/%Y %H:%M UTC") + "**",
        "",
        f"- Base publiée le : **{commit_date}**",
        f"- Auteurs : **{len(authors)}** — " + ", ".join(f"{key}: {value}" for key, value in sorted(statuses.items())),
        f"- Œuvres recensées : **{works_total}** — certifiées : **{works_cert}**",
        f"- Journal des écartés : {len(removed_authors)} auteur(s), {len(removed_works)} œuvre(s) retirée(s) au total",
    ]
    for entry in removed_authors[-5:]:
        if isinstance(entry, dict):
            name = entry.get("nom") or entry.get("auteur") or entry.get("name") or "?"
        else:
            name = str(entry)
        lines.append(f"  - auteur écarté : {name}")
    for entry in removed_works[-5:]:
        if isinstance(entry, dict):
            author = entry.get("auteur") or entry.get("author") or "?"
            work = entry.get("oeuvre") or entry.get("work") or "?"
            lines.append(f"  - œuvre retirée : {author} — {work}")
        else:
            lines.append(f"  - œuvre retirée : {entry}")
    return {"markdown": "\n".join(lines), "stats": {"authors": len(authors), "statuses": statuses, "works": works_total, "works_certified": works_cert}}


async def build_journal() -> dict:
    import httpx

    token = gh_token()
    async with httpx.AsyncClient(timeout=120, follow_redirects=True) as client:
        base_res = await client.get(f"{RAW_BASE}/main/poesie-xxe/data/base.json")
        base_res.raise_for_status()
        base = base_res.json()
        removals_res = await client.get(f"{RAW_BASE}/main/poesie-xxe/data/removals.json")
        removals = removals_res.json() if removals_res.status_code == 200 else {}
        commits = await gh_json(client, token, f"/repos/{REPO}/commits?path=poesie-xxe/data/base.json&per_page=1")

    return journal_from_data(base, removals, commits)


@workflows.activity(start_to_close_timeout=timedelta(minutes=10), retry_policy_max_attempts=3)
async def publier_journal_impl() -> dict:
    import httpx

    journal = await build_journal()
    token = gh_token()
    async with httpx.AsyncClient(timeout=60) as client:
        target = await trouver_ou_creer_journal(client, token)
        res = await client.post(
            f"{API}/repos/{REPO}/issues/{target['number']}/comments",
            headers=gh_headers(token),
            json={"body": journal["markdown"]},
        )
        res.raise_for_status()
    return {"issue": target["number"], "stats": journal["stats"]}


@workflows.workflow.define(name="gardien-laniakeon")
class GardienLaniakeon:
    @workflows.workflow.entrypoint
    async def run(self, event: github.Event) -> dict:
        match event:
            case github.PullRequestOpened(body=body) | github.PullRequestSynchronize(body=body) | github.PullRequestReopened(body=body):
                if body.pull_request.draft:
                    return {"ignored": "PR en brouillon — le Gardien validera au passage en prête."}
                result = await valider_pr_impl(body.number)
                return {"event": "pull_request", **{k: result.get(k) for k in ("pr", "ok", "findings", "review", "merge", "alert")}}
            case github.Push(body=body):
                touched = any(
                    any(p.startswith("poesie-xxe/data/") for p in list(c.modified or []) + list(c.added or []))
                    for c in body.commits
                )
                if body.ref.endswith("/main") and touched:
                    result = await publier_journal_impl()
                    return {"event": "push", "journal_issue": result["issue"]}
                return {"ignored": "push sans impact sur la base"}
            case _:
                return {"ignored": type(event).__name__}


@workflows.workflow.define(name="gardien-commandes")
class GardienCommandes:
    @workflows.workflow.entrypoint
    async def run(self, input: dict) -> dict:
        data = input or {}
        mode = data.get("mode")
        if mode == "valider_pr":
            return await valider_pr_impl(int(data["pr"]))
        if mode == "publier_journal":
            return await publier_journal_impl()
        return {"ignored": "entree non reconnue — modes : valider_pr, publier_journal"}
