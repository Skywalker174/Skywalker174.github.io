import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

SOURCE = Path(__file__).resolve().parents[1] / "projects" / "model-relay"
SPEC = importlib.util.spec_from_file_location("relay", SOURCE / "relay.py")
relay = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(relay)


class RelayTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.args = SimpleNamespace(plan=False, state=Path(directory.name), answer=None, allow_remote=[])
        self.recipe = json.loads((SOURCE / "example.json").read_text(encoding="utf-8-sig"))

    def run_recipe(self):
        relay.run_workflow(self.args, self.recipe, "test-digest")

    def state(self):
        return json.loads((self.args.state / "state.json").read_text(encoding="utf-8"))

    def import_outline(self):
        self.run_recipe()
        answer = self.args.state / "answer.txt"
        answer.write_text("Check commas, quotes, and Unicode.", encoding="utf-8")
        self.args.answer = ["outline", str(answer)]
        self.run_recipe()
        self.args.answer = None

    @patch.object(relay, "invoke")
    @patch.object(relay, "ready", return_value="adapter")
    def test_manual_handoff_remote_opt_in_and_resume(self, ready, invoke):
        self.import_outline()
        self.run_recipe()
        invoke.assert_not_called()
        self.args.allow_remote = ["codex", "claude"]
        invoke.side_effect = [("Draft implementation", {"input_tokens": 10}), ("Review result", {})]
        self.run_recipe()
        self.run_recipe()
        self.assertEqual(invoke.call_count, 2)
        first, second = [call.args[2] for call in invoke.call_args_list]
        self.assertIn("Check commas", first)
        self.assertIn("Draft implementation", second)
        self.assertNotIn("Check commas", second)
        self.assertEqual(self.state()["calls"], {"codex": 1, "claude": 1})
        self.assertEqual(self.state()["results"]["implement"]["usage"], {"input_tokens": 10})

    @patch.object(relay, "invoke", side_effect=ValueError("provider failed"))
    @patch.object(relay, "ready", return_value="adapter")
    def test_failed_attempt_exhausts_budget_without_retry(self, ready, invoke):
        self.import_outline()
        self.args.allow_remote = ["codex", "claude"]
        with self.assertRaisesRegex(ValueError, "provider failed"):
            self.run_recipe()
        with self.assertRaisesRegex(ValueError, "budget exhausted"):
            self.run_recipe()
        self.assertEqual(invoke.call_count, 1)

    def test_private_dependency_never_reaches_web_via_intermediate_step(self):
        self.recipe["tasks"] = [
            {"id": "private", "provider": "ollama", "prompt": "test", "local_only": True},
            {"id": "intermediate", "provider": "ollama", "prompt": "test", "needs": ["private"]},
            {"id": "web", "provider": "gemini-web", "prompt": "test", "needs": ["intermediate"]},
        ]
        with self.assertRaisesRegex(ValueError, "local-only result"):
            relay.validate(self.recipe)

    def test_oversized_handoff_is_blocked(self):
        task = {"id": "review", "prompt": "x" * 3900, "needs": ["one", "two"]}
        results = {key: {"text": "z" * 2400} for key in task["needs"]}
        with self.assertRaisesRegex(ValueError, "handoff exceeds"):
            relay.prompt_for(task, results)


if __name__ == "__main__":
    unittest.main()
