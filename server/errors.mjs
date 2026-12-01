// SPDX-FileCopyrightText: 2026 Junctura Contributors
// SPDX-License-Identifier: Apache-2.0

/** A rule the caller can turn into a 404/409 answer; never shown as a crash. */
export class DomainError extends Error {
  constructor(code, status, extra = {}) {
    super(code);
    this.name = "DomainError";
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}
