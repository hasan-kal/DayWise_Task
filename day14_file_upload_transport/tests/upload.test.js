const fs = require("fs");
const path = require("path");
const request = require("supertest");

const { app, MAX_FILE_SIZE, metadataStore } = require("../src/server");
const { PRIVATE_ROOT } = require("../src/storage");

describe("day14 safe upload flow", () => {
  beforeEach(() => {
    metadataStore.clear();
    const files = fs.readdirSync(PRIVATE_ROOT);
    for (const file of files) {
      if (file !== ".gitkeep") {
        fs.unlinkSync(path.join(PRIVATE_ROOT, file));
      }
    }
  });

  test("rejects unauthorized upload", async () => {
    const res = await request(app)
      .post("/api/disruptions/upload")
      .attach("noticeFile", Buffer.from("hello"), {
        filename: "notice.pdf",
        contentType: "application/pdf"
      });

    expect(res.status).toBe(401);
  });

  test("rejects role without upload permission", async () => {
    const res = await request(app)
      .post("/api/disruptions/upload")
      .set("x-auth-token", "token-viewer")
      .attach("noticeFile", Buffer.from("hello"), {
        filename: "notice.pdf",
        contentType: "application/pdf"
      });

    expect(res.status).toBe(403);
  });

  test("rejects unsupported mime type", async () => {
    const res = await request(app)
      .post("/api/disruptions/upload")
      .set("x-auth-token", "token-ops")
      .attach("noticeFile", Buffer.from("console.log('x')"), {
        filename: "bad.js",
        contentType: "application/javascript"
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Invalid file type");
  });

  test("rejects oversize file", async () => {
    const huge = Buffer.alloc(MAX_FILE_SIZE + 10, 0x61);
    const res = await request(app)
      .post("/api/disruptions/upload")
      .set("x-auth-token", "token-ops")
      .attach("noticeFile", huge, {
        filename: "big.pdf",
        contentType: "application/pdf"
      });

    expect(res.status).toBe(413);
    expect(res.body.error).toBe("File too large");
  });

  test("stores with generated non-user filename and retrieves with access checks", async () => {
    const upload = await request(app)
      .post("/api/disruptions/upload")
      .set("x-auth-token", "token-ops")
      .attach("noticeFile", Buffer.from("service disruption details"), {
        filename: "../../disruption_notice.pdf",
        contentType: "application/pdf"
      });

    expect(upload.status).toBe(201);
    expect(upload.body.originalName).toContain("disruption_notice.pdf");

    const id = upload.body.id;

    const viewerFetch = await request(app)
      .get(`/api/disruptions/files/${id}`)
      .set("x-auth-token", "token-viewer");
    expect(viewerFetch.status).toBe(403);

    const opsFetch = await request(app)
      .get(`/api/disruptions/files/${id}`)
      .set("x-auth-token", "token-ops");

    expect(opsFetch.status).toBe(200);
    expect(opsFetch.headers["content-type"]).toContain("application/pdf");
  });
});
