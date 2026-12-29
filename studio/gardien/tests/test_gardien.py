import asyncio
import importlib.util
import sys
import types
import unittest
from pathlib import Path


def load_gardien():
    workflows = types.ModuleType("mistralai.workflows")

    def decorator(*args, **kwargs):
        return lambda obj: obj

    workflows.activity = decorator
    workflows.workflow = types.SimpleNamespace(define=decorator, entrypoint=lambda fn: fn)
    plugins = types.ModuleType("mistralai.workflows.plugins")
    triggers = types.ModuleType("mistralai.workflows.plugins.triggers")
    triggers.github = types.SimpleNamespace(
        Event=object,
        PullRequestOpened=object,
        PullRequestSynchronize=object,
        PullRequestReopened=object,
        Push=object,
    )
    sys.modules.update({
        "mistralai": types.ModuleType("mistralai"),
        "mistralai.workflows": workflows,
        "mistralai.workflows.plugins": plugins,
        "mistralai.workflows.plugins.triggers": triggers,
    })
    path = Path(__file__).parents[1] / "src" / "worker" / "workflows" / "gardien.py"
    spec = importlib.util.spec_from_file_location("gardien_test", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


gardien = load_gardien()


class GardienAlertTests(unittest.TestCase):
    def checks(self):
        return {
            "pr": 197,
            "head": "vibe/deux-journaux-da7110",
            "head_sha": "48c309c0fe21835488bb6b1287568f82f5f6211f",
            "ok": False,
            "draft": False,
            "findings": ["Conflits avec main"],
            "files": ["outils/certificateur/interface.js"],
        }

    def test_alerte_contient_le_resultat_et_la_cible(self):
        body = gardien.alerte_body(self.checks())
        self.assertIn("PR #197", body)
        self.assertIn("vibe/deux-journaux-da7110", body)
        self.assertIn("48c309c0fe21835488bb6b1287568f82f5f6211f", body)
        self.assertIn("Conflits avec main", body)
        self.assertIn("[gardien:pr:197:48c309c0fe21835488bb6b1287568f82f5f6211f]", body)

    def test_marqueur_change_avec_le_commit(self):
        first = self.checks()
        second = self.checks()
        second["head_sha"] = "another-sha"
        self.assertNotEqual(gardien.alerte_marker(first), gardien.alerte_marker(second))

    def test_commentaire_existant_detecte_le_marqueur(self):
        marker = gardien.alerte_marker(self.checks())

        async def fake_gh_json(client, token, path):
            self.assertIn("/issues/86/comments", path)
            return [{"body": "ancien rapport\n" + marker}]

        original = gardien.gh_json
        gardien.gh_json = fake_gh_json
        try:
            found = asyncio.run(gardien.commentaire_existant(object(), "token", 86, marker))
        finally:
            gardien.gh_json = original
        self.assertTrue(found)


if __name__ == "__main__":
    unittest.main()
