"""Local compatibility and bounded-inference tests; no models or packages needed."""
import importlib.util
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("ava_local_tts", ROOT / "scripts/avatars/local_tts.py")
RUNNER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(RUNNER)


class LocalSpeechCompatibilityTests(unittest.TestCase):
    def test_old_voice_uses_its_trained_composed_ipa_token(self):
        self.assertEqual(RUNNER.model_phonemes(["ɪ", "c", "̧"], {"ɪ": [1], "c": [2], "ç": [3]}), ["ɪ", "ç"])

    def test_new_voice_keeps_its_supported_decomposed_tokens(self):
        self.assertEqual(RUNNER.model_phonemes(["c", "̧"], {"c": [1], "̧": [2], "ç": [3]}), ["c", "̧"])

    def test_unmapped_phonemes_do_not_create_fake_id_or_padding_time(self):
        self.assertEqual(RUNNER.model_phonemes(["a", "?unknown", "m"], {"a": [1], "m": [2]}), ["a", "m"])

    def test_long_text_stays_bounded_without_losing_spoken_characters(self):
        text = ("Wir planen deine Zukunft.\nGemeinsam finden wir den passenden nächsten Schritt! ") * 70
        chunks = list(RUNNER.text_chunks(text))
        self.assertTrue(all(0 < len(chunk) <= 800 for chunk in chunks))
        self.assertEqual(re.sub(r"\s", "", "".join(chunks)), re.sub(r"\s", "", text))

    def test_single_long_token_is_fully_retained(self):
        text = "a" * 4000
        chunks = list(RUNNER.text_chunks(text))
        self.assertEqual(len(chunks), 5)
        self.assertEqual("".join(chunks), text)


if __name__ == "__main__":
    unittest.main()
