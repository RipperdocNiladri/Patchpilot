import { describe, expect, it } from "vitest";
import { formatReadmeExcerpt } from "@/lib/text/readme";

describe("README Plain-Text Excerpt Formatter", () => {
  it("strips raw HTML tags, images, badges, and markdown clutter from Flask-style README", () => {
    const rawFlaskReadme = `<div align="center"><img src="https://raw.githubusercontent.com/pallets/flask/refs/heads/stable/docs/_static/flask-name.svg" alt="" height="150"></div>

[![Tests](https://img.shields.io/badge/tests-passing-green)](https://github.com/pallets/flask/actions)

# Flask

Flask is a lightweight [WSGI] web application framework. It is designed
to make **getting started** quick and easy.

[WSGI]: https://wsgi.readthedocs.io/

## Contributing

See our [detailed contributing documentation][contrib] for many ways to contribute.

[contrib]: https://palletsprojects.com/contributing/`;

    const formatted = formatReadmeExcerpt(rawFlaskReadme, 750);
    expect(formatted).not.toContain("<div");
    expect(formatted).not.toContain("<img");
    expect(formatted).not.toContain("![");
    expect(formatted).not.toContain("**");
    expect(formatted).not.toContain("[WSGI]:");
    expect(formatted).toContain("Flask is a lightweight WSGI web application framework.");
    expect(formatted).toContain("getting started");
    expect(formatted).toContain("detailed contributing documentation");
  });

  it("handles empty README cleanly", () => {
    expect(formatReadmeExcerpt("")).toBe("");
    expect(formatReadmeExcerpt("   \n\n  ")).toBe("");
  });
});
