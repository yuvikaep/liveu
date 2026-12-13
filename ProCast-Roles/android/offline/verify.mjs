// Parse and cryptographically check the Android v2 test package independently of the writer.
import fs from "node:fs";
import { X509Certificate, createHash, verify } from "node:crypto";
import assert from "node:assert/strict";
const apk = fs.readFileSync(process.argv[2]);
const eocd = Buffer.from(apk.subarray(-22));
assert.equal(eocd.readUInt32LE(), 0x06054b50);
const cd = eocd.readUInt32LE(16);
assert.equal(apk.subarray(cd - 16, cd).toString(), "APK Sig Block 42");
const n = Number(apk.readBigUInt64LE(cd - 24));
const begin = cd - n - 8;
assert.equal(Number(apk.readBigUInt64LE(begin)), n);
assert.equal(apk.readUInt32LE(begin + 16), 0x7109871a);
const reader = (b) => {
  let pos = 0;
  return () => {
    const len = b.readUInt32LE(pos);
    pos += 4;
    const slice = b.subarray(pos, pos + len);
    pos += len;
    assert.equal(slice.length, len);
    return slice;
  };
};
const one = (b) => reader(b)();
const signer = reader(one(one(apk.subarray(begin + 20, cd - 24))));
const signed = signer(),
  sig = one(signer()),
  pub = signer();
const fields = reader(signed),
  digest = one(fields()),
  cert = new X509Certificate(one(fields()));
if (process.argv[3])
  assert.deepEqual(cert.raw, fs.readFileSync(process.argv[3]));
console.log("Certificate SHA256", cert.fingerprint256);
assert.equal(sig.readUInt32LE(), 0x103);
assert.equal(digest.readUInt32LE(), 0x103);
assert.deepEqual(pub, cert.publicKey.export({ type: "spki", format: "der" }));
assert(verify("RSA-SHA256", signed, cert.publicKey, one(sig.subarray(4))));
eocd.writeUInt32LE(begin, 16);
function hash(tag, n, bytes) {
  const header = Buffer.alloc(5);
  header[0] = tag;
  header.writeUInt32LE(n, 1);
  return createHash("sha256").update(header).update(bytes).digest();
}
const hashes = [];
for (const section of [apk.subarray(0, begin), apk.subarray(cd, -22), eocd]) {
  for (let i = 0; i < section.length; i += 1048576) {
    const slice = section.subarray(i, i + 1048576);
    hashes.push(hash(165, slice.length, slice));
  }
}
assert.deepEqual(
  hash(90, hashes.length, Buffer.concat(hashes)),
  one(digest.subarray(4)),
);
console.log(
  "RSA signature, signing certificate and APK v2 content digests verified",
);
