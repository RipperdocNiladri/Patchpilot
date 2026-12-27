# PatchPilot contributor workspace

Run npm ci, npm test, npm run type-check and npm run build, then npm start. Use the repository root as the Next.js project. Guests can use the public workflow without credentials. Never give the server GitHub token access to private repositories. Use a dedicated public-read-only token or leave GITHUB_TOKEN unset. Keep NEXT_PUBLIC_API_BASE_URL empty.

## Optional services

- Set GEMMA_API_KEY on the server to enable file explanations, questions and detailed issue plans. The provider receives excerpts when requested. The limit of 20 generations per minute is shared within a single warm process. Configure a provider spending cap and shared edge quotas before public rollout. Capacity resets on restart.
- For identity-only sign-in, set PILOT_ORIGIN to the exact HTTPS origin without a trailing slash, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET and a random SESSION_SECRET of at least 32 characters. Register PILOT_ORIGIN/api/account/callback as the OAuth callback. Use a dedicated OAuth app with no repository scopes. Disconnect clears the signed cookie. The user can separately revoke the grant from GitHub settings. History remains local, even after sign-out.
- Route server logs for pilot_api_failure and discovery warnings to an alerting service. Review log retention and update the privacy page for the actual host. Use the public feedback issue template to triage false matches by reason, issue link and outcome.

## Preview acceptance

Check an active public project and a large truncated tree, a missing repository, a quota response and an AI outage. Exercise the code explorer, test the callback and revocation on a preview origin, and verify GitHub issue creation is enabled. Test keyboard focus and screen reader announcements. Measure latency on cold and warm requests, load-test the preview, check dependency advisories and review public policies before switching production. No production traffic migration or database changes are required for preview. Roll back by restoring the previous deployment.

The discovery endpoint caches public responses at the edge for 90 seconds with up to 120 seconds of stale service. GitHub fetches revalidate after 120 seconds. Setup excerpts are keyword matches. Source links follow the default branch, which can change. The listing samples at most 50 open records including PRs before filtering. The existing detailed planner uses its own smaller sample. Check GitHub before claiming work.
