import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  validateFile,
  IMAGE_LIMIT,
  isPublicAddress,
} from "../lib/media-validation";
import { mediaIds, homeSchema, safeHref, postSchema } from "../lib/schemas";
import { SVG_MIME } from "../lib/image-formats";
test("actual file format, decode and inclusive 4.5MB boundary", async () => {
  const png = await sharp({
    create: { width: 4, height: 4, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  assert.equal(await validateFile(png, "image/png"), "image/png");
  await assert.rejects(validateFile(png, "image/jpeg"));
  await assert.rejects(validateFile(Buffer.from("not an image"), "image/png"));
  const boundary = Buffer.alloc(IMAGE_LIMIT);
  png.copy(boundary);
  assert.equal(await validateFile(boundary, "image/png"), "image/png");
  await assert.rejects(
    validateFile(Buffer.concat([boundary, Buffer.from([0])]), "image/png"),
  );
});
test("SVG validation accepts UTF-8 vector images and rejects unsafe or invalid SVG", async () => {
  const svg = (body: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${body}</svg>`;
  const valid = Buffer.from(
    '\uFEFF<?xml version="1.0" encoding="UTF-8"?>\n' +
      svg(
        '<defs><circle id="dot" r="4"/></defs><use href="#dot" x="8" y="8"/>',
      ),
  );
  assert.equal(await validateFile(valid, SVG_MIME), SVG_MIME);
  await assert.rejects(validateFile(valid, "image/png"), { status: 400 });

  for (const source of [
    "<document/>",
    "<svg>",
    svg("<script/>"),
    svg('<g onload=""/>'),
    svg("<foreignObject/>"),
    svg('<image href="https://example.test/image.png"/>'),
    `<!DOCTYPE svg>${svg("<rect/>")}`,
    `<?xml-stylesheet href="theme.css"?>${svg("<rect/>")}`,
    '<svg xmlns="http://www.w3.org/2000/svg" width="10000" height="10000"/>',
  ]) {
    await assert.rejects(validateFile(Buffer.from(source), SVG_MIME), {
      status: 400,
    });
  }
  await assert.rejects(validateFile(Buffer.alloc(IMAGE_LIMIT + 1), SVG_MIME), {
    status: 400,
  });
});
test("SSRF private, loopback, link local and mapped IPv6 are rejected", () => {
  for (const ip of [
    "127.0.0.1",
    "0.0.0.0",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "::1",
    "fe80::1",
    "fc00::1",
    "::ffff:127.0.0.1",
  ])
    assert.equal(isPublicAddress(ip), false, ip);
  assert.equal(isPublicAddress("8.8.8.8"), true);
});
test("nested home media references, URL safety and calendar dates", () => {
  const home = homeSchema.parse({
    about: "![a](/media/about-id)",
    education: [
      { id: "one", title: "Test", description: "![b](/media/nested-id)" },
    ],
  });
  assert.deepEqual(mediaIds(home), ["about-id", "nested-id"]);
  assert.equal(safeHref("javascript:alert(1)"), undefined);
  assert.equal(safeHref("//evil.test"), undefined);
  assert.equal(
    postSchema.safeParse({ startDate: "2026-02-31" }).success,
    false,
  );
});
