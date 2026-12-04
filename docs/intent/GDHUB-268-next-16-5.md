# GDHUB-268 — Upgrade to Next.js 16.5

Upgrade the pinned framework to the stable 16.5 line and compare cold Turbopack builds using separate empty output directories and the same CPU limit. Inspect the production bundle report for Three.js on the landing, projects and jobs routes. Allow local developers to opt into Request Insights. Verify the production build, types, lint and unit tests.

## Local verification

| Cold production build | Next.js 16.4.5 | Next.js 16.5.0 |
| --- | ---: | ---: |
| Wall time | 121.14 s | 83.51 s |
| Compilation | 42 s | 47 s |
| TypeScript step | 65 s | 27.4 s |
| Peak memory footprint (macOS time -l) | 4.97 GiB | 3.58 GiB |

One run per version on the same working machine, with an empty Next.js output directory, two Turbopack threads and two static generation workers. OS caches and background load were uncontrolled. The analyzer ran separately from the timed builds.

The production analyzer attributed Three.js client code to the landing page. The client graphs for /projects and /jobs contained no Three.js or React Three Fiber modules. For development, run `NEXT_REQUEST_INSIGHTS=1 bun run dev` and inspect a request with `bunx next experimental-request-insights list --route /projects`. The smoke check captured a successful /projects request.
