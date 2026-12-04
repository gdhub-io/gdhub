# GDHUB-270 — Keep browser outages out of checkpoint assessments

Bound the time a checkpoint request spends on browser inspection. Let queued work finish independently and reuse its result on a later read. Preserve direct text for previews, but only judge and journal a completed inspection. Keep terminal page failures, the disabled-browser path, and the worker's two-job concurrency limit intact. Verify slow and unavailable services, recovery, and a genuinely inaccessible page.
