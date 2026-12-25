import { readFileSync } from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { parsePolicyDocument, type PolicyDocument } from "@/core/policy-schema";

export function policyFilePath(): string {
  return path.join(process.cwd(), "policies.yaml");
}

export function loadPolicies(filePath = policyFilePath()): PolicyDocument {
  const raw = parseYaml(readFileSync(filePath, "utf8")) as unknown;
  return parsePolicyDocument(raw);
}
