import assert from "node:assert/strict";

// The driver and the local tests read the same guide. Compile plain strings at
// build time so the hub never needs file access or a JSON parser.
export function guideSource(guide, capability) {
  assert.deepEqual(Object.keys(guide).sort(), Object.keys(capability.attributes).sort());
  assert.deepEqual(capability.commands, {});
  const lines = Object.entries(guide).map(([key, value]) => {
    assert.match(key, /^[a-z][a-zA-Z0-9]*$/);
    assert.equal(capability.attributes[key].schema.properties.value.type, "string");
    assert.equal(typeof value, "string");
    assert.ok(key === "githubUrl" || value.trim().length > 0);
    assert.doesNotMatch(value, /[\u0000-\u001f]/u);
    return `  { ${JSON.stringify(key)}, ${JSON.stringify(value)} },`;
  });
  return ["return {", ...lines, "}", ""].join("\n");
}
