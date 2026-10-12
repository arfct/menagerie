// Generates spec/generated/{operations.json,tools.json,types.ts} from
// openapi.yaml. Run `npm run build -w spec`; CI runs `npm run check -w spec`.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { buildSubmission } from "@arfct/agent-connection/chatgpt";
import openapiTS, { astToString } from "openapi-typescript";
import { generatedDir, loadSpec, operations, specPath, toolFor } from "./lib.mjs";

const doc = loadSpec();
const ops = operations(doc);

const ids = new Set();
for (const op of ops) {
  if (!op.operationId) throw new Error(`${op.method} ${op.path} has no operationId`);
  if (ids.has(op.operationId)) throw new Error(`Duplicate operationId ${op.operationId}`);
  ids.add(op.operationId);
  if (op.tool && !op.scope) throw new Error(`${op.operationId} is a tool without x-scope`);
}
const toolNames = new Set();
const tools = ops.filter((o) => o.tool).map((o) => {
  if (toolNames.has(o.tool)) throw new Error(`Duplicate tool ${o.tool}`);
  toolNames.add(o.tool);
  return toolFor(o);
});

mkdirSync(generatedDir, { recursive: true });
const banner = "// Generated from spec/openapi.yaml by spec/scripts/build.mjs. Do not edit.\n";
writeFileSync(path.join(generatedDir, "operations.json"), JSON.stringify(ops, null, 2) + "\n");
writeFileSync(path.join(generatedDir, "tools.json"), JSON.stringify(tools, null, 2) + "\n");
const ast = await openapiTS(new URL(`file://${specPath}`), { exportType: true });
writeFileSync(path.join(generatedDir, "types.ts"), banner + astToString(ast));

// The ChatGPT app submission (plans/14): app_info and the test cases are
// hand-written in agents/chatgpt/app.json; the tool table comes from the
// same list the MCP server serves, so the two cannot drift.
const chatgptDir = path.join(generatedDir, "../../agents/chatgpt");
const app = JSON.parse(readFileSync(path.join(chatgptDir, "app.json"), "utf8"));
const submission = buildSubmission({ app_info: app.app_info, tools, justifications: app.justifications, test_cases: app.test_cases, negative_test_cases: app.negative_test_cases });
writeFileSync(path.join(chatgptDir, "chatgpt-app-submission.json"), JSON.stringify(submission, null, 2) + "\n");

const yamlLines = readFileSync(specPath, "utf8").split("\n").length;
console.log(`${ops.length} operations, ${tools.length} tools, ${yamlLines} lines of spec`);

// The vocabulary's JSON-LD context (plans/43), served at
// https://types.artifact.com/context.jsonld; generated from vocab/types.json
// so a new term is in the context the moment it is in the vocabulary.
const vocab = await import("../vocab/index.js");
const vocabProblems = vocab.validate();
if (vocabProblems.length) throw new Error(`The vocabulary has problems:\n${vocabProblems.join("\n")}`);
const contextPath = path.join(generatedDir, "../vocab/context.json");
writeFileSync(contextPath, JSON.stringify(vocab.context(), null, 2) + "\n");
console.log(`vocabulary: ${vocab.artifactTerms().length} Artifact terms over schema.org ${vocab.SCHEMAORG_VERSION}`);
