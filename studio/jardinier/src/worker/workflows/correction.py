from __future__ import annotations

import base64
import io
import json
import re
import subprocess
import tarfile
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import mistralai.workflows as workflows
from mistralai.workflows.plugins.mistralai import (
    ChatCompletionRequest,
    SystemMessage,
    UserMessage,
    mistralai_chat_complete,
)
from mistralai.workflows.plugins.triggers import github

from .jardinier import (
    API,
    FICHIER_VERSION,
    MODEL,
    REPO,
    SECRET_PATTERNS,
    gh_headers,
    gh_json,
    gh_token,
    node_check,
)

JOURNAL_ISSUE = 86
NOTES_FILE = "outils/certificateur/notes-patch.md"
VERSION_FILES = ("poesie-xxe/index.html", "poesie-xxe/sw.js")
MAX_FICHIERS = 4
MAX_REPLACEMENTS = 8
ALERT_RE = re.compile(r"\[gardien:pr:(?P<pr>\d+):(?P<sha>[0-9a-fA-F]{7,40}|sans-sha)\]")
RESULT_RE = re.compile(
    r"\[jardinier-correction:pr:(?P<pr>\d+):(?P<sha>[0-9a-fA-F]{7,40}|sans-sha):(?P<state>ok|fail|blocked)\]"
)
UNWANTED_RE = re.compile(r"(\.csv$|\.log$|rapport-auteurs|removals\.local|__pycache__|\.pyc$|cache-verdicts\.json$)")
AUTO_DELETE_RE = re.compile(r"(\.log$|rapport-auteurs|removals\.local|__pycache__|\.pyc$|cache-verdicts\.json$)")
VERSION_RE = re.compile(r"APP_VERSION\s*=\s*'v(\d+)'")
CACHE_RE = re.compile(r"const CACHE\s*=\s*'poetes-xxe-v(\d+)'")
CONFLICT_RE = re.compile(r"^(<<<<<<<|=======|>>>>>>>)", re.MULTILINE)


def masquer_texte(value: Any) -> str:
    text = str(value or "")
    for pattern in SECRET_PATTERNS:
        text = pattern.sub("[jeton masqué]", text)
    return text


def secret_detecte(value: Any) -> bool:
    text = str(value or "")
    return any(pattern.search(text) for pattern in SECRET_PATTERNS)


def parse_alerte(body: str) -> dict | None:
    match = ALERT_RE.search(body or "")
    if not match:
        return None
    return {"pr": int(match.group("pr")), "sha": match.group("sha")}


def marqueur_resultat(pr: int, sha: str, state: str) -> str:
    return f"[jardinier-correction:pr:{pr}:{sha}:{state}]"


def deja_traite(comments: list, alerte: dict) -> bool:
    for comment in comments:
        for match in RESULT_RE.finditer(comment.get("body") or ""):
            if int(match.group("pr")) == alerte["pr"] and match.group("sha") == alerte["sha"]:
                return True
    return False


def selection_alerte(comments: list, comment_id: int) -> dict:
    comment = next((item for item in comments if item.get("id") == comment_id), None)
    if not comment:
        return {"status": "ignored", "reason": "commentaire introuvable"}
    alerte = parse_alerte(comment.get("body") or "")
    if not alerte:
        return {"status": "ignored", "reason": "commentaire sans alerte Gardien"}
    if deja_traite(comments, alerte):
        return {"status": "already", "alerte": alerte}
    return {"status": "ready", "alerte": alerte, "comment": comment}


def fichier_autorise(path: str) -> bool:
    if path in VERSION_FILES or path in (NOTES_FILE, "outils/certificateur/README.md"):
        return True
    if not path.startswith("outils/certificateur/") or not path.endswith(".js"):
        return False
    name = path.rsplit("/", 1)[-1]
    return not name.startswith("test") and name != "cache-verdicts.json"


def fichier_metadonnees(path: str) -> bool:
    return path in (FICHIER_VERSION, NOTES_FILE)


def extraire_json(text: str) -> dict:
    start = text.find("{")
    if start < 0:
        raise ValueError("JSON absent de la réponse du modèle")
    value, _ = json.JSONDecoder().raw_decode(text[start:])
    if not isinstance(value, dict):
        raise ValueError("réponse du modèle non objet")
    return value


def appliquer_replacements(fichiers: dict, replacements: list) -> dict:
    if not isinstance(replacements, list) or not replacements or len(replacements) > MAX_REPLACEMENTS:
        raise ValueError("patch vide ou trop volumineux")
    resultat = dict(fichiers)
    for replacement in replacements:
        path = str(replacement.get("file") or "")
        old = str(replacement.get("old") or "")
        new = str(replacement.get("new") or "")
        if not fichier_autorise(path) or path not in resultat:
            raise ValueError("fichier hors périmètre : " + path)
        if not old or len(old) > 4000 or len(new) > 30000:
            raise ValueError("remplacement hors bornes")
        if resultat[path].count(old) != 1:
            raise ValueError("ancien texte non unique dans " + path)
        if secret_detecte(new) or CONFLICT_RE.search(new):
            raise ValueError("le remplacement introduit un secret ou un marqueur de conflit")
        resultat[path] = resultat[path].replace(old, new)
    if resultat == fichiers:
        raise ValueError("patch sans effet")
    return resultat


def version_extrait(pattern: re.Pattern, text: str) -> int | None:
    match = pattern.search(text or "")
    return int(match.group(1)) if match else None


def versions_valides(index: str, sw: str, base_index: str = "") -> bool:
    version = version_extrait(VERSION_RE, index)
    cache = version_extrait(CACHE_RE, sw)
    if version is None or cache is None or version != cache:
        return False
    base_version = version_extrait(VERSION_RE, base_index)
    return base_version is None or version > base_version


async def commentaires_issue(client, token: str, issue: int = JOURNAL_ISSUE) -> list:
    comments = []
    for page in range(1, 11):
        chunk = await gh_json(client, token, f"/repos/{REPO}/issues/{issue}/comments?per_page=100&page={page}")
        comments.extend(chunk)
        if len(chunk) < 100:
            break
    return comments


async def fichiers_pr(client, token: str, pr: int) -> list:
    files = []
    for page in range(1, 11):
        chunk = await gh_json(client, token, f"/repos/{REPO}/pulls/{pr}/files?per_page=100&page={page}")
        files.extend(chunk)
        if len(chunk) < 100:
            break
    return files


async def fichier_texte(client, token: str, path: str, ref: str) -> str | None:
    res = await client.get(
        f"{API}/repos/{REPO}/contents/{path}", headers=gh_headers(token), params={"ref": ref}
    )
    if res.status_code == 404:
        return None
    res.raise_for_status()
    data = res.json()
    return base64.b64decode(data.get("content") or "").decode("utf-8")


def resume_pr(pr: dict) -> dict:
    return {
        "number": pr["number"],
        "head": pr["head"]["ref"],
        "head_sha": pr["head"]["sha"],
        "base_sha": pr["base"]["sha"],
        "url": pr.get("html_url") or f"https://github.com/{REPO}/pull/{pr['number']}",
        "dirty": pr.get("mergeable_state") == "dirty",
    }


@workflows.activity(start_to_close_timeout=timedelta(minutes=8), retry_policy_max_attempts=2)
async def analyser_correction_impl(comment_id: int) -> dict:
    import httpx

    token = gh_token()
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        comments = await commentaires_issue(client, token)
        selection = selection_alerte(comments, comment_id)
        if selection["status"] != "ready":
            return selection
        alerte = selection["alerte"]
        pr = await gh_json(client, token, f"/repos/{REPO}/pulls/{alerte['pr']}")
        if pr.get("state") != "open" or pr.get("draft") or pr.get("merged"):
            return {"status": "ignored", "reason": "PR fermée, fusionnée ou brouillon", "alerte": alerte}
        if pr["head"]["sha"] != alerte["sha"]:
            return {"status": "ignored", "reason": "alerte obsolète", "alerte": alerte}
        body = selection["comment"].get("body") or ""
        files = await fichiers_pr(client, token, pr["number"])
        if secret_detecte(body) or "donnee sensible" in body.lower():
            return {"status": "blocked", "reason": "donnée sensible : revue humaine requise", "alerte": alerte}
        if any(secret_detecte(item.get("patch") or "") for item in files):
            return {"status": "blocked", "reason": "secret détecté dans le diff : revue humaine requise", "alerte": alerte}
        names = [item["filename"] for item in files]
        if any(UNWANTED_RE.search(name) and not AUTO_DELETE_RE.search(name) and not name.startswith("poesie-xxe/data/") for name in names):
            return {"status": "blocked", "reason": "fichier CSV ou donnée à revue humaine", "alerte": alerte}
        retraits = [
            name for name in names
            if AUTO_DELETE_RE.search(name) and not name.startswith("poesie-xxe/data/")
        ]
        candidats = [name for name in names if fichier_autorise(name)]
        if len(candidats) > MAX_FICHIERS:
            return {"status": "blocked", "reason": "trop de fichiers pour une correction automatique", "alerte": alerte}
        if pr.get("mergeable_state") == "dirty" and not candidats:
            return {"status": "blocked", "reason": "conflit hors périmètre automatique", "alerte": alerte}
        if not candidats and not retraits:
            return {"status": "blocked", "reason": "aucune correction automatique possible", "alerte": alerte}
        main_ref = await gh_json(client, token, f"/repos/{REPO}/git/ref/heads/main")
        fichiers = {}
        base_fichiers = {}
        for path in candidats:
            content = await fichier_texte(client, token, path, pr["head"]["sha"])
            if content is None:
                return {"status": "blocked", "reason": "fichier absent de la branche : " + path, "alerte": alerte}
            fichiers[path] = content
            base_fichiers[path] = await fichier_texte(client, token, path, main_ref["object"]["sha"]) or ""
        if any(path in VERSION_FILES for path in candidats):
            for path in VERSION_FILES:
                if path not in fichiers:
                    fichiers[path] = await fichier_texte(client, token, path, pr["head"]["sha"]) or ""
                    base_fichiers[path] = await fichier_texte(client, token, path, main_ref["object"]["sha"]) or ""
        return {
            "status": "ready",
            "alerte": alerte,
            "pr": resume_pr(pr),
            "fichiers": fichiers,
            "base_fichiers": base_fichiers,
            "retraits": retraits,
            "findings": body[:12000],
        }


async def appel_modele(messages: list) -> str:
    request = ChatCompletionRequest(model=MODEL, temperature=0, max_tokens=12000, messages=messages)
    response = await mistralai_chat_complete(request)
    return (response.choices[0].message.content or "").strip()


@workflows.activity(start_to_close_timeout=timedelta(minutes=10), retry_policy_max_attempts=2)
async def proposer_patch_impl(analyse: dict) -> dict:
    if analyse.get("status") != "ready":
        return analyse
    if not analyse.get("fichiers"):
        analyse["patch"] = {"fichiers": {}, "replacements": [], "retraits": analyse.get("retraits", []), "resume": "Suppression de fichiers parasites"}
        return analyse
    contexte = {
        "findings": analyse.get("findings", ""),
        "files": [
            {"path": path, "head": content[:24000], "main": analyse["base_fichiers"].get(path, "")[:24000]}
            for path, content in analyse["fichiers"].items()
        ],
    }
    system = (
        "Tu corriges une pull request GitHub existante du dépôt joriscarabia-dev/Laniakeon. "
        "Réponds STRICTEMENT en JSON : {\"replacements\":[{\"file\":\"<chemin\",\"old\":\"<texte exact du head\",\"new\":\"<remplacement>\"}]}, "
        "\"summary\":\"<résumé court>\". Maximum 8 remplacements. "
        "Pour un conflit, fusionne les changements de head et de main en conservant les deux intentions. "
        "N'utilise que les fichiers fournis, n'ajoute aucun commentaire, ne touche jamais poesie-xxe/data/, "
        "ne modifie jamais les tests et n'introduis aucun secret. "
        "Rappels du projet : Dewey 841/841.91 et le titre ne certifient pas une œuvre ; exiger une preuve BnF explicite de genre (Genre, 245 $e ou 655) ou de sujet 606/608 ; "
        "conserver les invalidations manuelles et les certifications fiable/admin."
    )
    erreur = ""
    for _ in range(2):
        user = "CONTEXTE JSON :\n" + json.dumps(contexte, ensure_ascii=False)[:120000]
        if erreur:
            user += "\n\nERREUR DU PASSAGE PRÉCÉDENT, CORRIGE-LA :\n" + erreur[:1500]
        try:
            text = await appel_modele([SystemMessage(content=system), UserMessage(content=user)])
            patch = extraire_json(text)
            replacements = patch.get("replacements")
            fichiers = appliquer_replacements(analyse["fichiers"], replacements)
            analyse["patch"] = {
                "fichiers": fichiers,
                "replacements": replacements,
                "retraits": analyse.get("retraits", []),
                "resume": masquer_texte(patch.get("summary") or "Correction automatique de la PR")[:500],
            }
            return analyse
        except Exception as exc:
            erreur = masquer_texte(exc)
    analyse["status"] = "fail"
    analyse["reason"] = "patch du modèle invalide : " + erreur[:500]
    return analyse


def ajouter_note(notes: str, version: int, pr: int, summary: str) -> str:
    date = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    entry = f"## V{version} — {date} (Jardinier, correction PR #{pr})\n- {summary}\n- Tests automatiques exécutés avant publication.\n\n"
    if notes.startswith("# "):
        first, rest = notes.split("\n", 1)
        return first + "\n\n" + entry + rest.lstrip("\n")
    return entry + notes


@workflows.activity(start_to_close_timeout=timedelta(minutes=20), retry_policy_max_attempts=1)
async def valider_correction_impl(analyse: dict) -> dict:
    if analyse.get("status") != "ready":
        return analyse
    patch = analyse.get("patch") or {}
    if not patch.get("fichiers") and not patch.get("retraits"):
        analyse["status"] = "fail"
        analyse["reason"] = "aucune modification à valider"
        return analyse
    import httpx

    token = gh_token()
    try:
        async with httpx.AsyncClient(timeout=300, follow_redirects=True) as client:
            if any(path.startswith("outils/certificateur/") and path.endswith(".js") for path in patch["fichiers"]):
                head_version = await fichier_texte(client, token, FICHIER_VERSION, analyse["pr"]["head_sha"]) or "0"
                main_version = await fichier_texte(client, token, FICHIER_VERSION, "main") or "0"
                version = max(int(head_version.strip() or "0"), int(main_version.strip() or "0")) + 1
                patch["fichiers"][FICHIER_VERSION] = str(version) + "\n"
                notes = patch["fichiers"].get(NOTES_FILE)
                if notes is None:
                    notes = await fichier_texte(client, token, NOTES_FILE, analyse["pr"]["head_sha"])
                if notes is None:
                    notes = await fichier_texte(client, token, NOTES_FILE, "main") or ""
                patch["fichiers"][NOTES_FILE] = ajouter_note(notes, version, analyse["pr"]["number"], patch.get("resume", "Correction automatique"))
            res = await client.get(f"{API}/repos/{REPO}/tarball/{analyse['pr']['head_sha']}", headers=gh_headers(token))
            res.raise_for_status()
            with tempfile.TemporaryDirectory(prefix="jardinier-correction-") as tmp:
                with tarfile.open(fileobj=io.BytesIO(res.content), mode="r:gz") as archive:
                    archive.extractall(tmp, filter="data")
                roots = [item for item in Path(tmp).iterdir() if item.is_dir()]
                repo_dir = roots[0] if len(roots) == 1 else Path(tmp)
                for path, content in patch["fichiers"].items():
                    if not (fichier_autorise(path) or fichier_metadonnees(path)):
                        raise ValueError("fichier hors périmètre : " + path)
                    target = (repo_dir / path).resolve()
                    if not target.is_relative_to(repo_dir.resolve()):
                        raise ValueError("chemin invalide")
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_text(content, encoding="utf-8")
                for path in patch.get("retraits", []):
                    target = (repo_dir / path).resolve()
                    if not target.is_relative_to(repo_dir.resolve()) or not AUTO_DELETE_RE.search(path):
                        raise ValueError("suppression non autorisée : " + path)
                    if target.exists():
                        target.unlink()
                tests_done = []
                for path, content in patch["fichiers"].items():
                    if path.endswith(".js") and fichier_autorise(path):
                        error = node_check(True, content, path)
                        if error:
                            raise ValueError(error)
                if any(path in VERSION_FILES for path in analyse["fichiers"]):
                    index = patch["fichiers"].get("poesie-xxe/index.html") or (repo_dir / "poesie-xxe/index.html").read_text(encoding="utf-8")
                    sw = patch["fichiers"].get("poesie-xxe/sw.js") or (repo_dir / "poesie-xxe/sw.js").read_text(encoding="utf-8")
                    if not versions_valides(index, sw, analyse["base_fichiers"].get("poesie-xxe/index.html", "")):
                        raise ValueError("versions APP_VERSION/CACHE incohérentes")
                if any(path.startswith("outils/certificateur/") and path.endswith(".js") for path in patch["fichiers"]):
                    tests = [
                        "outils/certificateur/test-controleur.js",
                        "outils/certificateur/test-authorites.js",
                        "outils/certificateur/test-pipeline.js",
                        "outils/certificateur/test-preuves.js",
                        "outils/certificateur/test.js",
                    ]
                    for test in tests:
                        if not (repo_dir / test).exists():
                            continue
                        proc = subprocess.run(["node", test], cwd=repo_dir, capture_output=True, text=True, timeout=240)
                        if proc.returncode != 0:
                            raise ValueError(test + " : " + masquer_texte((proc.stderr or proc.stdout)[-1200:]))
                        tests_done.append(test)
                analyse["validation"] = {"tests": tests_done}
                return analyse
    except Exception as exc:
        analyse["status"] = "fail"
        analyse["reason"] = masquer_texte(exc)[:800]
        return analyse


async def publier_resultat_impl(analyse: dict, state: str, reason: str = "", new_sha: str = "") -> dict:
    alerte = analyse.get("alerte") or {}
    if not alerte:
        return {"status": "ignored", "reason": "alerte absente"}
    import httpx

    token = gh_token()
    marker = marqueur_resultat(alerte["pr"], alerte["sha"], state)
    async with httpx.AsyncClient(timeout=60) as client:
        comments = await commentaires_issue(client, token)
        if any(marker in (comment.get("body") or "") for comment in comments):
            return {"status": state, "deja_publie": True}
        pr = analyse.get("pr") or {}
        lines = [
            "🌿 **Jardinier — correction automatique PR #" + str(alerte["pr"]) + "**",
            marker,
            "",
            "- Branche : `" + str(pr.get("head", "")) + "`",
            "- PR : " + str(pr.get("url", "")),
            "- État : **" + state + "**",
        ]
        if new_sha:
            lines.append("- Commit : `" + new_sha + "`")
        if reason:
            lines.append("- Détail : " + masquer_texte(reason)[:1000])
        if state == "ok":
            tests = (analyse.get("validation") or {}).get("tests") or []
            lines.append("- Tests : " + (", ".join(tests) if tests else "contrôles syntaxiques et versions validés"))
        lines.append("- Le Gardien revalidera la PR automatiquement.")
        res = await client.post(
            f"{API}/repos/{REPO}/issues/{JOURNAL_ISSUE}/comments",
            headers=gh_headers(token),
            json={"body": "\n".join(lines)},
        )
        res.raise_for_status()
    return {"status": state}


@workflows.activity(start_to_close_timeout=timedelta(minutes=12), retry_policy_max_attempts=1)
async def publier_correction_impl(analyse: dict) -> dict:
    if analyse.get("status") != "ready":
        return analyse
    import httpx

    token = gh_token()
    patch = analyse["patch"]
    try:
        async with httpx.AsyncClient(timeout=120, follow_redirects=True) as client:
            pr = await gh_json(client, token, f"/repos/{REPO}/pulls/{analyse['pr']['number']}")
            if pr["head"]["sha"] != analyse["pr"]["head_sha"] or pr["head"]["ref"] == "main":
                analyse["status"] = "fail"
                analyse["reason"] = "branche modifiée ou protégée depuis l'alerte"
                return analyse
            for path, content in patch["fichiers"].items():
                if not (fichier_autorise(path) or fichier_metadonnees(path)):
                    raise ValueError("fichier hors périmètre : " + path)
                if secret_detecte(content) or CONFLICT_RE.search(content):
                    raise ValueError("secret ou marqueur de conflit dans " + path)
            branch = pr["head"]["ref"]
            ref = await gh_json(client, token, f"/repos/{REPO}/git/ref/heads/{branch}")
            if ref["object"]["sha"] != analyse["pr"]["head_sha"]:
                raise ValueError("la branche a avançé pendant la correction")
            commit = await gh_json(client, token, f"/repos/{REPO}/git/commits/{ref['object']['sha']}")
            entries = []
            for path, content in patch["fichiers"].items():
                blob = await client.post(
                    f"{API}/repos/{REPO}/git/blobs",
                    headers=gh_headers(token),
                    json={"content": content, "encoding": "utf-8"},
                )
                blob.raise_for_status()
                entries.append({"path": path, "mode": "100644", "type": "blob", "sha": blob.json()["sha"]})
            for path in patch.get("retraits", []):
                if path.startswith("poesie-xxe/data/") or not AUTO_DELETE_RE.search(path):
                    raise ValueError("suppression non autorisée : " + path)
                entries.append({"path": path, "mode": "100644", "type": "blob", "sha": None})
            if not entries:
                raise ValueError("arbre vide")
            tree = await client.post(
                f"{API}/repos/{REPO}/git/trees",
                headers=gh_headers(token),
                json={"base_tree": commit["tree"]["sha"], "tree": entries},
            )
            tree.raise_for_status()
            new_commit = await client.post(
                f"{API}/repos/{REPO}/git/commits",
                headers=gh_headers(token),
                json={"message": f"Jardinier — correction automatique PR #{analyse['pr']['number']}", "tree": tree.json()["sha"], "parents": [ref["object"]["sha"]]},
            )
            new_commit.raise_for_status()
            new_sha = new_commit.json()["sha"]
            update = await client.patch(
                f"{API}/repos/{REPO}/git/refs/heads/{branch}",
                headers=gh_headers(token),
                json={"sha": new_sha, "force": False},
            )
            update.raise_for_status()
            await publier_resultat_impl(analyse, "ok", patch.get("resume", ""), new_sha)
            analyse["status"] = "ok"
            analyse["new_sha"] = new_sha
            return analyse
    except Exception as exc:
        analyse["status"] = "fail"
        analyse["reason"] = masquer_texte(exc)[:800]
        return analyse


@workflows.workflow.define(name="jardinier-correction-pr")
class JardinierCorrectionPR:
    @workflows.workflow.entrypoint
    async def run(self, event: github.Event) -> dict:
        comment_id = None
        if isinstance(event, github.IssueCommentCreated):
            if event.body.issue.number != JOURNAL_ISSUE:
                return {"ignored": "issue " + str(event.body.issue.number)}
            comment_id = event.body.comment.id
        elif isinstance(event, dict) and event.get("issue") and event.get("comment"):
            if event["issue"].get("number") != JOURNAL_ISSUE:
                return {"ignored": "issue " + str(event["issue"].get("number"))}
            comment_id = event["comment"].get("id")
        elif isinstance(event, dict) and isinstance(event.get("body"), dict) and event["body"].get("issue") and event["body"].get("comment"):
            body = event["body"]
            if body["issue"].get("number") != JOURNAL_ISSUE:
                return {"ignored": "issue " + str(body["issue"].get("number"))}
            comment_id = body["comment"].get("id")
        elif isinstance(event, dict) and event.get("comment_id"):
            comment_id = event["comment_id"]
        if not comment_id:
            return {"ignored": type(event).__name__}
        analyse = None
        try:
            analyse = await analyser_correction_impl(int(comment_id))
            if analyse.get("status") != "ready":
                if analyse.get("status") in ("blocked", "fail"):
                    await publier_resultat_impl(analyse, analyse["status"], analyse.get("reason", ""))
                return analyse
            analyse = await proposer_patch_impl(analyse)
            if analyse.get("status") == "fail":
                await publier_resultat_impl(analyse, "fail", analyse.get("reason", ""))
                return analyse
            analyse = await valider_correction_impl(analyse)
            if analyse.get("status") == "fail":
                await publier_resultat_impl(analyse, "fail", analyse.get("reason", ""))
                return analyse
            result = await publier_correction_impl(analyse)
            if result.get("status") == "fail":
                await publier_resultat_impl(result, "fail", result.get("reason", ""))
            return result
        except Exception as exc:
            reason = masquer_texte(exc)[:800]
            if analyse and analyse.get("alerte"):
                await publier_resultat_impl(analyse, "fail", reason)
            return {"status": "fail", "reason": reason}
