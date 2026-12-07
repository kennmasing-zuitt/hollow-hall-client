# Hollow Hall client

Vue 3 + Vite single-page app. Mock data is on by default (`VITE_USE_MOCKS` unset).

    npm ci
    npm run dev       # dev server
    npm run format:check && npm run lint && npm test && npm run build

## Pull requests

- The PR title is a Conventional Commit with one scope and ends with the ticket key:
  `feat(docker): add image (EBS-107)`. The `PR title` check fails otherwise.
- Merge with squash, so the title becomes the commit on main. release-please reads it.

## Releases

1. A push to main opens or updates a release PR (version bump and `CHANGELOG.md`).
2. Merging that PR tags `vX.Y.Z` and creates the GitHub release.
3. The same workflow run then builds and pushes `ghcr.io/kennmasing-zuitt/hollow-hall-client:X.Y.Z`
   (tags made with `GITHUB_TOKEN` do not start other workflows, so it cannot be a separate one).
   Nothing is published for a push to main that is not a release. An existing version is never overwritten.

To rebuild a tag: Actions, Release Please, Run workflow, enter the version without `v`.

The release PR is opened with `GITHUB_TOKEN`, so CI does not run on it; CI runs on main after the merge.
No `RELEASE_PLEASE_TOKEN` is used. TODO(EBS-71): decide on a token if that becomes a problem.

## Image

- Port 8080, nginx as a non-root user, single-page fallback to `index.html`.
- `VITE_API_URL=/api` is set at build time (the proxy sends `/api/` to the server). Override it with
  `--build-arg VITE_API_URL=...`.
- Pull requests build and run the image in CI (no push).
