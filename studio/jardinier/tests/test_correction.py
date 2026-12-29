import asyncio
import base64
import io
import sys
import tarfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch


def install_stubs():
    workflows = types.ModuleType("mistralai.workflows")

    def decorator(*args, **kwargs):
        return lambda obj: obj

    workflows.activity = decorator
    workflows.workflow = types.SimpleNamespace(define=decorator, entrypoint=lambda fn: fn)
    github = types.ModuleType("mistralai.workflows.plugins.triggers.github")
    github.Event = object
    github.IssueCommentCreated = type("IssueCommentCreated", (), {})
    triggers = types.ModuleType("mistralai.workflows.plugins.triggers")
    triggers.github = github
    plugins = types.ModuleType("mistralai.workflows.plugins")
    plugins.triggers = triggers
    mistral = types.ModuleType("mistralai.workflows.plugins.mistralai")

    class Request:
        def __init__(self, **kwargs):
            self.__dict__.update(kwargs)

    mistral.ChatCompletionRequest = Request
    mistral.SystemMessage = Request
    mistral.UserMessage = Request

    async def chat_complete(request):
        raise AssertionError("appel modèle inattendu")

    mistral.mistralai_chat_complete = chat_complete
    sys.modules.update({
        "mistralai": types.ModuleType("mistralai"),
        "mistralai.workflows": workflows,
        "mistralai.workflows.plugins": plugins,
        "mistralai.workflows.plugins.triggers": triggers,
        "mistralai.workflows.plugins.triggers.github": github,
        "mistralai.workflows.plugins.mistralai": mistral,
    })
    src = Path(__file__).parents[1] / "src"
    sys.path.insert(0, str(src))


install_stubs()
from worker.workflows import correction
from worker.workflows import jardinier


class FakeResponse:
    def __init__(self, status=200, data=None, content=b""):
        self.status_code = status
        self._data = data or {}
        self.content = content

    def json(self):
        return self._data

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError("HTTP " + str(self.status_code))


class FakeClient:
    calls = []

    def __init__(self, *args, **kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return None

    async def post(self, url, **kwargs):
        self.calls.append(("POST", url, kwargs.get("json")))
        if url.endswith("/git/blobs"):
            return FakeResponse(data={"sha": "blob-new"})
        if url.endswith("/git/trees"):
            return FakeResponse(data={"sha": "tree-new"})
        if url.endswith("/git/commits"):
            return FakeResponse(data={"sha": "commit-new"})
        return FakeResponse(status=201)

    async def patch(self, url, **kwargs):
        self.calls.append(("PATCH", url, kwargs.get("json")))
        return FakeResponse()


class TarClient(FakeClient):
    archive = b""

    async def get(self, url, **kwargs):
        return FakeResponse(content=self.archive)


class CorrectionTests(unittest.TestCase):
    def test_parse_alerte_valide(self):
        alerte = correction.parse_alerte("erreur\n[gardien:pr:202:88b1ac5adc56c6aaaefc1cf15b2b4d6a73b85197]")
        self.assertEqual(alerte, {"pr": 202, "sha": "88b1ac5adc56c6aaaefc1cf15b2b4d6a73b85197"})

    def test_parse_alerte_ignore_un_autre_commentaire(self):
        self.assertIsNone(correction.parse_alerte("rapport ordinaire"))

    def test_selection_ignore_un_commentaire_sans_alerte(self):
        result = correction.selection_alerte([{"id": 1, "body": "rapport"}], 1)
        self.assertEqual(result["status"], "ignored")

    def test_selection_detecte_un_resultat_deja_publie(self):
        alerte = {"pr": 202, "sha": "88b1ac5"}
        comments = [
            {"id": 1, "body": "[gardien:pr:202:88b1ac5]"},
            {"id": 2, "body": correction.marqueur_resultat(202, "88b1ac5", "ok")},
        ]
        self.assertEqual(correction.selection_alerte(comments, 1)["status"], "already")

    def test_marqueur_resultat_ne_reprend_pas_le_marqueur_gardien(self):
        marker = correction.marqueur_resultat(202, "88b1ac5", "ok")
        self.assertIn("jardinier-correction", marker)
        self.assertNotIn("[gardien:pr:", marker)

    def test_fichiers_sources_autorises(self):
        self.assertTrue(correction.fichier_autorise("outils/certificateur/certificateur.js"))
        self.assertTrue(correction.fichier_autorise("outils/certificateur/controleur.js"))
        self.assertTrue(correction.fichier_autorise("poesie-xxe/index.html"))
        self.assertTrue(correction.fichier_autorise(correction.NOTES_FILE))
        self.assertTrue(correction.fichier_autorise("outils/certificateur/README.md"))

    def test_fichiers_interdits(self):
        self.assertFalse(correction.fichier_autorise("poesie-xxe/data/base.json"))
        self.assertFalse(correction.fichier_autorise("outils/certificateur/test.js"))
        self.assertFalse(correction.fichier_autorise("outils/certificateur/cache-verdicts.json"))
        self.assertFalse(correction.fichier_autorise("studio/gardien/src/worker/workflows/gardien.py"))

    def test_metadonnees_seules_autorisees_pour_version_et_notes(self):
        self.assertTrue(correction.fichier_metadonnees(correction.FICHIER_VERSION))
        self.assertTrue(correction.fichier_metadonnees(correction.NOTES_FILE))
        self.assertFalse(correction.fichier_metadonnees("outils/certificateur/certificateur.js"))

    def test_detection_et_masquage_d_un_jeton_fictif(self):
        token = "ghp_" + "A" * 30
        self.assertTrue(correction.secret_detecte(token))
        self.assertNotIn(token, correction.masquer_texte(token))
        self.assertIn("jeton masqué", correction.masquer_texte(token))

    def test_replacements_exacts_appliques(self):
        files = {"outils/certificateur/certificateur.js": "avant unique après"}
        result = correction.appliquer_replacements(files, [{
            "file": "outils/certificateur/certificateur.js",
            "old": "avant unique",
            "new": "après corrigé",
        }])
        self.assertEqual(result["outils/certificateur/certificateur.js"], "après corrigé après")

    def test_replacement_refuse_une_ancienne_chaine_non_unique(self):
        files = {"outils/certificateur/certificateur.js": "repeat repeat"}
        with self.assertRaises(ValueError):
            correction.appliquer_replacements(files, [{
                "file": "outils/certificateur/certificateur.js", "old": "repeat", "new": "autre"
            }])

    def test_replacement_refuse_un_secret_ou_un_conflit(self):
        token = "ghp_" + "B" * 30
        files = {"outils/certificateur/certificateur.js": "old text unique"}
        for new in (token, "<<<<<<< HEAD"):
            with self.assertRaises(ValueError):
                correction.appliquer_replacements(files, [{
                    "file": "outils/certificateur/certificateur.js", "old": "old text unique", "new": new
                }])

    def test_replacement_refuse_un_fichier_hors_perimetre(self):
        with self.assertRaises(ValueError):
            correction.appliquer_replacements({"poesie-xxe/data/base.json": "{}"}, [{
                "file": "poesie-xxe/data/base.json", "old": "{}", "new": "[]"
            }])

    def test_extraire_json_accepte_des_accolades_dans_du_code(self):
        value = correction.extraire_json('{"replacements": [{"old": "{", "new": "}"}], "summary": "ok"}')
        self.assertEqual(value["replacements"][0]["new"], "}")

    def test_versions_coherentes(self):
        index = "const APP_VERSION = 'v92';"
        sw = "const CACHE = 'poetes-xxe-v92';"
        self.assertTrue(correction.versions_valides(index, sw, "const APP_VERSION = 'v91';"))
        self.assertFalse(correction.versions_valides(index, "const CACHE = 'poetes-xxe-v91';", ""))
        self.assertFalse(correction.versions_valides(index, sw, index))

    def test_suppressions_automatiques_limitees(self):
        self.assertIsNotNone(correction.AUTO_DELETE_RE.search("outils/certificateur/cache-verdicts.json"))
        self.assertIsNone(correction.AUTO_DELETE_RE.search("poesie-xxe/data/base.json"))
        self.assertIsNone(correction.AUTO_DELETE_RE.search("exemple.csv"))

    def test_routage_ignore_une_autre_issue(self):
        async def scenario():
            result = await correction.JardinierCorrectionPR().run({"issue": {"number": 110}, "comment": {"id": 1}})
            self.assertIn("ignored", result)
        asyncio.run(scenario())

    def test_routage_accepte_le_commentaire_du_journal(self):
        async def scenario():
            original = correction.analyser_correction_impl
            correction.analyser_correction_impl = lambda comment_id: asyncio.sleep(0, result={"status": "ignored", "id": comment_id})
            try:
                result = await correction.JardinierCorrectionPR().run({"issue": {"number": 86}, "comment": {"id": 42}})
                self.assertEqual(result["id"], 42)
            finally:
                correction.analyser_correction_impl = original
        asyncio.run(scenario())

    def test_routage_accepte_la_charge_http_github(self):
        async def scenario():
            original = correction.analyser_correction_impl
            correction.analyser_correction_impl = lambda comment_id: asyncio.sleep(0, result={"status": "ignored", "id": comment_id})
            try:
                event = {"body": {"issue": {"number": 86}, "comment": {"id": 84}}}
                result = await correction.JardinierCorrectionPR().run(event)
                self.assertEqual(result["id"], 84)
            finally:
                correction.analyser_correction_impl = original
        asyncio.run(scenario())

    def test_analyse_un_conflit_autorise(self):
        async def scenario():
            pr = {
                "number": 202,
                "state": "open",
                "draft": False,
                "mergeable_state": "dirty",
                "head": {"ref": "vibe/test", "sha": "88b1ac5"},
                "base": {"sha": "base-sha"},
                "html_url": "https://example.test/pr/202",
            }

            async def fake_comments(client, token):
                return [{"id": 1, "body": "[gardien:pr:202:88b1ac5]"}]

            async def fake_gh_json(client, token, path):
                if path.endswith("/pulls/202"):
                    return pr
                if path.endswith("/git/ref/heads/main"):
                    return {"object": {"sha": "main-sha"}}
                raise AssertionError(path)

            async def fake_files(client, token, number):
                return [{"filename": "outils/certificateur/certificateur.js", "patch": ""}]

            async def fake_text(client, token, path, ref):
                return ("head " if ref == "88b1ac5" else "main ") + path

            with patch.object(correction, "commentaires_issue", fake_comments), \
                 patch.object(correction, "gh_json", fake_gh_json), \
                 patch.object(correction, "fichiers_pr", fake_files), \
                 patch.object(correction, "fichier_texte", fake_text), \
                 patch.object(correction, "gh_token", lambda: "token"), \
                 patch("httpx.AsyncClient", FakeClient):
                result = await correction.analyser_correction_impl(1)
            self.assertEqual(result["status"], "ready")
            self.assertEqual(result["pr"]["head"], "vibe/test")
            self.assertIn("outils/certificateur/certificateur.js", result["fichiers"])
        asyncio.run(scenario())

    def test_publication_cree_un_commitAtomique_sans_force(self):
        async def scenario():
            FakeClient.calls = []
            pr = {
                "number": 202,
                "head": {"ref": "vibe/test", "sha": "88b1ac5"},
                "base": {"sha": "base-sha"},
                "html_url": "https://example.test/pr/202",
            }
            analysis = {
                "status": "ready",
                "alerte": {"pr": 202, "sha": "88b1ac5"},
                "pr": {"number": 202, "head": "vibe/test", "head_sha": "88b1ac5", "url": pr["html_url"]},
                "patch": {
                    "fichiers": {"outils/certificateur/certificateur.js": "new content"},
                    "retraits": ["outils/certificateur/cache-verdicts.json"],
                    "resume": "test",
                },
                "validation": {"tests": []},
            }

            async def fake_gh_json(client, token, path):
                if path.endswith("/pulls/202"):
                    return pr
                if "/git/ref/heads/" in path:
                    return {"object": {"sha": "88b1ac5"}}
                if "/git/commits/88b1ac5" in path:
                    return {"tree": {"sha": "tree-base"}}
                raise AssertionError(path)

            async def fake_result(*args, **kwargs):
                return {"status": "ok"}

            with patch.object(correction, "gh_json", fake_gh_json), \
                 patch.object(correction, "gh_token", lambda: "token"), \
                 patch.object(correction, "publier_resultat_impl", fake_result), \
                 patch("httpx.AsyncClient", FakeClient):
                result = await correction.publier_correction_impl(analysis)
            self.assertEqual(result["status"], "ok")
            self.assertEqual(result["new_sha"], "commit-new")
            tree_call = next(call for call in FakeClient.calls if call[1].endswith("/git/trees"))
            entries = tree_call[2]["tree"]
            self.assertTrue(any(entry["path"].endswith("cache-verdicts.json") and entry["sha"] is None for entry in entries))
            update_call = next(call for call in FakeClient.calls if call[0] == "PATCH")
            self.assertFalse(update_call[2]["force"])
        asyncio.run(scenario())

    def test_validation_extrait_larchive_et_controle_les_versions(self):
        async def scenario():
            buffer = io.BytesIO()
            with tarfile.open(fileobj=buffer, mode="w:gz") as archive:
                for path, content in {
                    "poesie-xxe/index.html": "const APP_VERSION = 'v93';",
                    "poesie-xxe/sw.js": "const CACHE = 'poetes-xxe-v93';",
                }.items():
                    data = content.encode()
                    info = tarfile.TarInfo("repo/" + path)
                    info.size = len(data)
                    archive.addfile(info, io.BytesIO(data))
            TarClient.archive = buffer.getvalue()
            analysis = {
                "status": "ready",
                "pr": {"number": 202, "head_sha": "88b1ac5"},
                "fichiers": {
                    "poesie-xxe/index.html": "const APP_VERSION = 'v92';",
                    "poesie-xxe/sw.js": "const CACHE = 'poetes-xxe-v92';",
                },
                "base_fichiers": {"poesie-xxe/index.html": "const APP_VERSION = 'v92';"},
                "patch": {
                    "fichiers": {
                        "poesie-xxe/index.html": "const APP_VERSION = 'v93';",
                        "poesie-xxe/sw.js": "const CACHE = 'poetes-xxe-v93';",
                    },
                    "retraits": [],
                },
            }
            with patch.object(correction, "gh_token", lambda: "token"), patch("httpx.AsyncClient", TarClient):
                result = await correction.valider_correction_impl(analysis)
            self.assertEqual(result["status"], "ready")
            self.assertEqual(result["validation"]["tests"], [])
        asyncio.run(scenario())

    def test_routage_http_ignore_une_autre_issue(self):
        async def scenario():
            event = {"body": {"issue": {"number": 110}, "comment": {"id": 85}}}
            result = await correction.JardinierCorrectionPR().run(event)
            self.assertIn("ignored", result)
        asyncio.run(scenario())


class JardinierBaseTests(unittest.TestCase):
    def test_normalisation_et_preuves_bnf(self):
        self.assertEqual(jardinier.norm_titre("L’Écriture poétique chinoise"), "ecriture poetique chinoise")
        author = {
            "works": ["L’Écriture poétique chinoise", "Les Ronces"],
            "workCert": {"ecriture poetique chinoise": "bnf", "ronces": "gb"},
            "workCertTrace": {
                "ecriture poetique chinoise": {"sourceCode": "bnf", "verdict": "poetic", "proofType": "genre"}
            },
        }
        self.assertEqual(jardinier.certified_work_count(author), 2)

    def test_verifier_base_reconnait_les_cles_normalisees(self):
        base = {"authors": [{
            "fullName": "François Cheng",
            "works": ["L’Écriture poétique chinoise", "Les Ronces"],
            "workCert": {"ecriture poetique chinoise": "bnf", "ronces": "gb", "disparue": "wd"},
            "workCertTrace": {
                "ecriture poetique chinoise": {"sourceCode": "bnf", "verdict": "poetic", "proofType": "genre"}
            },
            "authorCert": {"status": "certifie"},
            "owned": ["Les Ronces"],
        }]}
        findings = jardinier.verifier_base(base)
        orphans = [item for item in findings if item["type"].startswith("verdicts workCert")]
        self.assertEqual(len(orphans), 1)
        self.assertIn("disparue", orphans[0]["exemple"])
        self.assertFalse(any(item["type"].startswith("auteur certifie") for item in findings))
        self.assertFalse(any(item["type"].startswith("oeuvres possedees") for item in findings))


if __name__ == "__main__":
    unittest.main()
