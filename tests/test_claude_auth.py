"""Checks for scripts/claude_auth.py and the AI workflows that use it (no network, no key)."""
import io
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'scripts'))
import claude_auth as ca  # noqa: E402

IDS = {'ANTHROPIC_FEDERATION_RULE_ID': 'fdrl_1', 'ANTHROPIC_ORGANIZATION_ID': '00000000-0000-0000-0000-000000000001',
       'ANTHROPIC_SERVICE_ACCOUNT_ID': 'svac_1', 'ANTHROPIC_WORKSPACE_ID': 'wrkspc_1'}
GHA = {'GITHUB_ACTIONS': 'true', 'ACTIONS_ID_TOKEN_REQUEST_URL': 'https://token.example/req?api-version=2.0',
       'ACTIONS_ID_TOKEN_REQUEST_TOKEN': 'gh-request-token', **IDS}


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


class Credentials(unittest.TestCase):
    def test_actions_ignores_a_personal_key_and_names_what_is_missing(self):
        env = {'GITHUB_ACTIONS': 'true', 'ANTHROPIC_API_KEY': 'sk-personal',
               'ACTIONS_ID_TOKEN_REQUEST_URL': 'https://token.example/req', 'ACTIONS_ID_TOKEN_REQUEST_TOKEN': 't'}
        with self.assertRaises(ca.AuthError) as caught:
            ca.credentials(env)
        self.assertIn('ANTHROPIC_FEDERATION_RULE_ID', str(caught.exception))
        self.assertNotIn('sk-personal', str(caught.exception))

    def test_actions_needs_the_id_token_permission(self):
        with self.assertRaises(ca.AuthError) as caught:
            ca.credentials({'GITHUB_ACTIONS': 'true', **IDS})
        self.assertIn('id-token: write', str(caught.exception))

    def test_a_local_run_uses_the_key(self):
        self.assertEqual(ca.credentials({'ANTHROPIC_API_KEY': ' sk-local '}).headers(), {'x-api-key': 'sk-local'})
        with self.assertRaises(ca.AuthError):
            ca.credentials({})


class Federation(unittest.TestCase):
    def test_swaps_a_fresh_github_token_and_reuses_the_access_token_until_it_runs_low(self):
        calls = []

        def fake_urlopen(request, timeout):
            calls.append(request)
            if request.full_url.startswith('https://token.example/'):
                return FakeResponse(json.dumps({'value': f'jwt-{len(calls)}'}).encode())
            return FakeResponse(json.dumps({'access_token': f'sk-ant-oat01-{len(calls)}', 'expires_in': 600, 'token_type': 'Bearer'}).encode())

        auth = ca.credentials(GHA)
        with mock.patch.object(ca.urllib.request, 'urlopen', fake_urlopen), mock.patch.object(ca.time, 'time', return_value=1000.0):
            first, again = auth.headers(), auth.headers()
        self.assertEqual(first, {'authorization': 'Bearer sk-ant-oat01-2'})
        self.assertEqual(again, first)
        self.assertEqual(len(calls), 2)
        identity, swap = calls
        self.assertEqual(identity.full_url, 'https://token.example/req?api-version=2.0&audience=https%3A%2F%2Fapi.anthropic.com')
        self.assertEqual(identity.get_header('Authorization'), 'Bearer gh-request-token')
        self.assertEqual(swap.full_url, ca.TOKEN_URL)
        self.assertEqual(json.loads(swap.data), {
            'grant_type': 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion': 'jwt-1', 'federation_rule_id': 'fdrl_1',
            'organization_id': '00000000-0000-0000-0000-000000000001', 'service_account_id': 'svac_1', 'workspace_id': 'wrkspc_1'})
        # 9 minutes on, less than REFRESH_MARGIN is left: a new GitHub token (each is single use) is swapped.
        with mock.patch.object(ca.urllib.request, 'urlopen', fake_urlopen), mock.patch.object(ca.time, 'time', return_value=1540.0):
            later = auth.headers()
        self.assertEqual(len(calls), 4)
        self.assertEqual(json.loads(calls[3].data)['assertion'], 'jwt-3')
        self.assertEqual(later, {'authorization': 'Bearer sk-ant-oat01-4'})

    def test_a_refused_sign_in_explains_without_leaking_tokens(self):
        def refuse(request, timeout):
            if request.full_url.startswith('https://token.example/'):
                return FakeResponse(b'{"value": "jwt-private"}')
            raise ca.urllib.error.HTTPError(request.full_url, 401, 'Unauthorized', {}, io.BytesIO(b'{"error": {"message": "Authentication failed"}}'))

        with mock.patch.object(ca.urllib.request, 'urlopen', refuse):
            with self.assertRaises(ca.AuthError) as caught:
                ca.credentials(GHA).headers()
        self.assertIn('HTTP 401', str(caught.exception))
        self.assertIn('Workload identity', str(caught.exception))
        self.assertNotIn('jwt-private', str(caught.exception))
        self.assertIsInstance(caught.exception, RuntimeError)  # the scripts' keep-the-last-file path catches it


class Workflows(unittest.TestCase):
    def test_ai_workflows_sign_in_with_workload_identity(self):
        for name in ('daily-brief.yml', 'market-commentary.yml'):
            text = (ROOT / '.github/workflows' / name).read_text()
            self.assertRegex(text, r'(?m)^  id-token: write\b', name)
            for var in ca.IDS:
                self.assertIn(f'{var}: ${{{{ vars.{var} }}}}', text, name)

    def test_no_workflow_hands_a_claude_api_key_to_a_job(self):
        for path in (ROOT / '.github/workflows').glob('*.yml'):
            self.assertNotIn('ANTHROPIC_API_KEY', path.read_text(), path.name)


if __name__ == '__main__':
    unittest.main()
