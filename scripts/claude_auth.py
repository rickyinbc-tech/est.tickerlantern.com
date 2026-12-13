#!/usr/bin/env python3
"""Claude API credentials for the site's scripts, with no API key stored anywhere.

In GitHub Actions (GITHUB_ACTIONS=true) the scripts sign in with workload identity
federation: GitHub signs a short-lived identity token for the run, and the Claude API
swaps it for an access token of the TickerLantern service account (Claude Console ->
Workload identity). The access token lasts minutes, is fetched again when it runs low,
and is charged to the TickerLantern workspace and its monthly spend limit. Nothing is
kept in the repository, so there is no key to leak, replace or let expire.

The workflow needs `permissions: id-token: write` and four repository variables. They are
identifiers, not secrets: the federation rule accepts only GitHub-signed runs of this
repository's main branch.
  ANTHROPIC_FEDERATION_RULE_ID  fdrl_...
  ANTHROPIC_ORGANIZATION_ID     the organization's UUID
  ANTHROPIC_SERVICE_ACCOUNT_ID  svac_...
  ANTHROPIC_WORKSPACE_ID        wrkspc_... (the TickerLantern workspace)

In GitHub Actions an ANTHROPIC_API_KEY is ignored on purpose, so the site never runs on a
personal key. Outside GitHub Actions (a local test run) ANTHROPIC_API_KEY is used.
Standard library only.
"""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request

AUDIENCE = 'https://api.anthropic.com'
TOKEN_URL = 'https://api.anthropic.com/v1/oauth/token'
GRANT = 'urn:ietf:params:oauth:grant-type:jwt-bearer'
IDS = ('ANTHROPIC_FEDERATION_RULE_ID', 'ANTHROPIC_ORGANIZATION_ID', 'ANTHROPIC_SERVICE_ACCOUNT_ID', 'ANTHROPIC_WORKSPACE_ID')
FIELDS = {'ANTHROPIC_FEDERATION_RULE_ID': 'federation_rule_id', 'ANTHROPIC_ORGANIZATION_ID': 'organization_id',
          'ANTHROPIC_SERVICE_ACCOUNT_ID': 'service_account_id', 'ANTHROPIC_WORKSPACE_ID': 'workspace_id'}
REFRESH_MARGIN = 120  # seconds: sign in again when less than this is left on the access token
HISTORY = 'Claude Console > Workload identity > History shows the reason'


class AuthError(RuntimeError):
    """No usable credentials; the message says what is missing (never a token)."""


class ApiKey:
    """A local run with ANTHROPIC_API_KEY."""

    def __init__(self, key: str):
        self._key = key

    def headers(self) -> dict:
        return {'x-api-key': self._key}


class Federated:
    """Workload identity in GitHub Actions: a fresh GitHub token is swapped for each access token."""

    def __init__(self, env):
        self.ids = {name: env[name].strip() for name in IDS}
        self._request_url = env['ACTIONS_ID_TOKEN_REQUEST_URL']
        self._request_token = env['ACTIONS_ID_TOKEN_REQUEST_TOKEN']
        self._token, self._expires = '', 0.0

    def headers(self) -> dict:
        if not self._token or time.time() > self._expires - REFRESH_MARGIN:
            identity = github_identity_token(self._request_url, self._request_token)
            self._token, lifetime = exchange(identity, self.ids)
            self._expires = time.time() + lifetime
        return {'authorization': 'Bearer ' + self._token}


def credentials(env=None):
    """ApiKey or Federated for this environment; AuthError says what is missing."""
    env = os.environ if env is None else env
    if env.get('GITHUB_ACTIONS') == 'true':
        missing = [name for name in IDS if not env.get(name, '').strip()]
        if missing:
            raise AuthError('Claude sign-in is not set up: repository variables ' + ', '.join(missing) + ' are missing '
                            '(Settings > Secrets and variables > Actions > Variables).')
        if not env.get('ACTIONS_ID_TOKEN_REQUEST_URL') or not env.get('ACTIONS_ID_TOKEN_REQUEST_TOKEN'):
            raise AuthError('The workflow needs "permissions: id-token: write" to sign in to the Claude API.')
        return Federated(env)
    key = env.get('ANTHROPIC_API_KEY', '').strip()
    if key:
        return ApiKey(key)
    raise AuthError('No Claude credentials: set ANTHROPIC_API_KEY to run this locally.')


def github_identity_token(request_url: str, request_token: str) -> str:
    """A GitHub OIDC token for this run with the Claude API as its audience (single use, about 5 minutes)."""
    joiner = '&' if '?' in request_url else '?'
    url = request_url + joiner + 'audience=' + urllib.parse.quote(AUDIENCE, safe='')
    request = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + request_token, 'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            value = json.load(response).get('value', '')
    except urllib.error.HTTPError as error:
        raise AuthError(f'GitHub refused the identity token request (HTTP {error.code}).') from None
    except (urllib.error.URLError, TimeoutError, ValueError) as error:
        raise AuthError(f'Could not get an identity token from GitHub ({type(error).__name__}).') from None
    if not value:
        raise AuthError('GitHub returned no identity token.')
    return value


def exchange(identity: str, ids: dict) -> tuple[str, float]:
    """Swap a GitHub identity token for a Claude access token; returns (token, seconds it lasts)."""
    body = {'grant_type': GRANT, 'assertion': identity, **{FIELDS[name]: ids[name] for name in IDS}}
    request = urllib.request.Request(TOKEN_URL, data=json.dumps(body).encode(), method='POST',
                                     headers={'content-type': 'application/json', 'accept': 'application/json'})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            data = json.load(response)
    except urllib.error.HTTPError as error:
        raise AuthError(f'The Claude API refused the sign-in (HTTP {error.code}); {HISTORY}.') from None
    except (urllib.error.URLError, TimeoutError, ValueError) as error:
        raise AuthError(f'Could not reach the Claude API to sign in ({type(error).__name__}).') from None
    token = data.get('access_token') or ''
    if not token:
        raise AuthError(f'The Claude API sign-in returned no access token; {HISTORY}.')
    try:
        lifetime = float(data.get('expires_in') or 0)
    except (TypeError, ValueError):
        lifetime = 0.0
    return token, max(lifetime, 60.0)
