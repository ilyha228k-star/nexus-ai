# Optional private owner mode (disabled by default)

This is a deployment option for a personal SIRENA instance, **not a live change**.
Leave `SIRENA_PRIVATE_OWNER_UID` unset to keep the existing public/guest routes.
An explicitly bound blank, malformed or incorrect UID denies model generation; it
does not silently reopen the service. Store the real Firebase UID as a server-side
Worker binding only, never in the frontend, repository, URLs or public metadata.

## Server coverage
All existing costly routes are checked before parsing generation payload or
contacting an upstream provider: POST `/chat` (including video plan, visual review
and manual Kimi reserve), POST `/chat-stream`, POST `/multi-chat`,
POST `/multi-chat-stream`, GET upgrade `/multi-chat-ws` and POST `/mcp/proxy`.
GET `/debug` is owner-only in private mode as well. Existing allowed-origin and
IP-rate-limit checks remain. Public GET `/providers` returns just a
`private_mode` boolean in addition to existing metadata; it performs no
inference. Health and CORS preflight remain public.

Mode does not trust client assertions or signed-in UI state. The existing
Firebase Identity Toolkit HTTPS account lookup validates the bearer token and
requires exactly one returned `localId` equal to the configured owner UID.
The lookup has a bounded timeout; failed/missing token, wrong owner, network
failure or cancellation fails closed before calling a model. The browser sends
the token only in the HTTPS Authorization header to the exact SIRENA Worker;
the Worker uses the existing official Identity Toolkit JSON token lookup, never
passes the token to any model/provider, and does not log or persist it. The
Firebase SDK continues to manage its own authentication session as before.
Existing manual Kimi reserve retains its independent owner UID binding and
strict free provider route.

## Supported client workflows
- Ordinary explicit and Auto chat, attachments supported by normal chat, and
  direct Animations JSON planning/review authenticate using the current account.
  The client verifies the same account namespace before and after token
  acquisition, bounds the wait, cancels on Stop/account change, and preserves
  the draft for guest/private-mode preflight.
- The client does not acquire or transmit an ID token for ordinary public
  generation when private mode is off.
- A stale/missing metadata flag is not an authorization bypass: the server
  denies unauthenticated generation. Refresh the provider list to get the
  current mode; there is no automatic resubmission.
- Browser Multi-AI currently requires a bidirectional WebSocket and local tool
  bridge. WebSocket is intentionally **disabled** in private mode rather than
  leaking a bearer in its URL or silently losing tools. Authenticated HTTP
  team routes remain available to explicit compatible clients; a future
  authenticated HTTP UI needs separate tool semantics and QA.
- Legacy ORIGIN teacher UI is intentionally blocked in private mode pending
  account-scoped storage/lifecycle. Existing public behavior is unchanged.

## Before activation
1. Verify the correct Firebase project account, authorized domain for the
   actual SIRENA Pages origin, login and account isolation. Do not guess the
   owner UID or use an email address as the UID.
2. Verify the exact owner UID through an authenticated, authorized admin
   workflow. Keep existing provider free/entitlement constraints.
3. Test candidate on a private staging Worker, with the explicit setting:
   guest and other account cannot access any costly route, owner ordinary
   SSE/JSON and direct Animations work, Stop/account switch are safe, no
   credential reaches provider logs/requests. Browser team/ORIGIN explain the
   limitation. Confirm provider metadata remains non-inference.
4. Only then consider enabling the binding on production. Activating it may
   interrupt guests/nonowners and will disable current browser Multi-AI.
   Existing open requests or an already-upgraded socket cannot be magically
   retroactively revoked by a later deployment; allow old sessions to end and
   check old deployments/access routes before making quota-protection claims.

Tests in `tests/private-mode.spec.js` use mocked Identity Toolkit and provider
traffic. No actual owner account, binding, domain, provider availability,
quota allowance or live private-mode deployment is verified by those tests.
