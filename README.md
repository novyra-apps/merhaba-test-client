# Merhaba test peer

A single-page WebRTC peer for testing the Merhaba call flow from a desktop browser.
It talks to the same signaling server the app uses: it authenticates with a refresh token passed in the URL fragment, receives the ICE servers from the server's ready message, and then either matches at random or rings a friend.

Nothing secret is in this page: the refresh token and the friend id arrive in the URL fragment (#rt=...&to=...), which is never sent to any server.
