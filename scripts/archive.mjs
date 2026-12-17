import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Verify every file before writing the driver archive.
export async function saveArchive(JSZip, zip, originals, dist, filename) {
  // The CLI collects Lua files concurrently. Normalize both order and timestamps.
  const ordered = Object.create(null);
  for (const name of Object.keys(zip.files).sort()) ordered[name] = zip.files[name];
  zip.files = ordered;
  zip.forEach((_, entry) => { entry.date = new Date("1980-01-01T00:00:00Z"); });
  const bytes = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  const verified = await JSZip.loadAsync(bytes, { checkCRC32: true });
  const entries = Object.keys(verified.files).filter(name => !verified.files[name].dir);
  assert.deepEqual(entries.sort(), [...originals.keys()].sort());
  await Promise.all(entries.map(async name => {
    const packed = await verified.file(name).async("nodebuffer");
    assert.ok(packed.equals(originals.get(name)), "Different archive content for " + name);
  }));

  await mkdir(dist, { recursive: true });
  const output = join(dist, filename);
  await writeFile(output, bytes);
  const saved = await readFile(output);
  assert.ok(saved.equals(bytes), "Archive readback failed");
  console.log(JSON.stringify({ filename, bytes: saved.length, sha256: createHash("sha256").update(saved).digest("hex") }));
}
