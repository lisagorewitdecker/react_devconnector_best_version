# Security Policy

## Supported Versions

Only the latest code on the `main` branch is supported with security updates.
Older commits and versions are not supported.

## Dependency Security Checks

HTTP `GET` retrieves data, and HTTP `POST` submits data.

The root npm override requires qs 6.16.1 for Express and body-parser, addressing
GitHub Security Advisory (GHSA) GHSA-6pq8-jhm2-2vcw. Comma-format array
serialization can throw on elements with non-callable own `toString`
properties. Tests check both lockfiles,
JSON-derived and parsed inputs, both `encodeValuesOnly` modes, nested arrays,
null-prototype objects, ordinary serialization, and Express query/form parsing.
Express 4's body-parser dependency is overridden to 1.20.9 for
GHSA-27r3-jxmh-p828 (trailing bytes after compressed bodies can crash the
process). Compressed requests remain supported with the existing 10kb decoded
body limit. Isolated regression tests exercise gzip and deflate trailing bytes,
pending-input draining, preservation of other request-stream consumers, ordinary
JSON parsing, invalid JSON errors, and decompressed size-limit enforcement.

The root npm override requires follow-redirects 1.16.2 for Axios's redirect
transport. This fixes array-form headers bypassing cross-origin credential
stripping (GHSA-q3jh-wrc6-jgq8), incomplete sensitive-header regex escaping
(GHSA-8r9p-f939-6h3c), and includes the follow-up fix for cross-realm
`sensitiveHeaders` arrays (GHSA-mrwp-f3q8-3g9p).

Run `npm run test:security` after dependency updates. Loopback-only regression
tests verify credential stripping for array and object headers, cross-realm
custom sensitive-header lists, literal matching of `^` and `|` without stripping
unrelated headers, same-origin credential retention, POST-to-GET
content-header cleanup, and Axios redirect compatibility. Both lockfiles are
checked for vulnerable versions; the client currently has no follow-redirects
dependency. The existing CodeQL workflow also runs these tests.

## Reporting a Vulnerability

Report vulnerabilities privately through the repository's **Security** tab
using GitHub's private vulnerability reporting form. Do not include sensitive
details in a public issue or pull request. GitHub tracks accepted reports as a
GHSA (GitHub Security Advisory).

We will review reports and respond through the private report with questions,
validation results, and the remediation plan or the reason a report is not
accepted.
