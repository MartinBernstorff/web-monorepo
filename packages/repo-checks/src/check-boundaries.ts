// CLI: `node src/check-boundaries.ts [--write]`, run from the repo root by moon.
// Checks that rev-dep.config.json is exactly the config derived from the workspace and that
// every source file belongs to a project. `--write` regenerates the config instead.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  checkBoundaries,
  PackageJsonSchema,
  ProjectDirSchema,
  RepoFileSchema,
} from "./boundaries.ts";

const CONFIG_FILE = "rev-dep.config.json";
const PROJECT_ROOTS = ["apps", "packages"];

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, "utf8"));

const projects = PROJECT_ROOTS.flatMap((root) =>
  existsSync(root)
    ? readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => {
          const dir = ProjectDirSchema.parse(`${root}/${entry.name}`);
          const manifestFile = path.join(dir, "package.json");
          return {
            dir,
            manifest: existsSync(manifestFile)
              ? PackageJsonSchema.parse(readJson(manifestFile))
              : null,
          };
        })
    : [],
);

const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
  {
    encoding: "utf8",
  },
)
  .split("\0")
  .filter((file) => file !== "" && existsSync(file))
  .map((file) => RepoFileSchema.parse(file));

const { config, problems } = checkBoundaries({
  projects,
  actualConfig: existsSync(CONFIG_FILE) ? readJson(CONFIG_FILE) : null,
  files,
});

if (process.argv.includes("--write")) {
  writeFileSync(CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`);
  console.log(`Wrote ${CONFIG_FILE}.`);
  const remaining = problems.filter((message) => !message.includes(CONFIG_FILE));
  for (const message of remaining) {
    console.error(`✖ ${message}`);
  }
  process.exitCode = remaining.length === 0 ? 0 : 1;
} else if (problems.length > 0) {
  for (const message of problems) {
    console.error(`✖ ${message}`);
  }
  process.exitCode = 1;
} else {
  console.log(`✔ ${CONFIG_FILE} covers all ${projects.length} projects and every source file.`);
}
