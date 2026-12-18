import assert from "node:assert/strict";
import {
  buildRagSelectionBody,
  commonDocumentStrategies,
  documentLimitMessage,
  documentStrategies,
  effectiveDocumentStrategies,
  normalizeDocumentSelection,
  remainingActiveSlots,
  selectedReadyDocuments,
  upsertDocument,
  withUploadedDocument,
} from "../src/lib/document-chat.ts";
import {
  buildCropUrl,
  parseRetrievalSources,
  resolveCitationSource,
  sourceLabel,
} from "../src/lib/api.ts";

const now = Date.parse("2026-12-18T12:00:00.000Z");
const future = "2026-12-19T12:00:00.000Z";
const past = "2026-12-17T12:00:00.000Z";

function doc(id, readyStrategies, overrides = {}) {
  return {
    id,
    name: `${id}.pdf`,
    status: "ready",
    expiresAt: future,
    stage: null,
    processedPages: 1,
    totalPages: 1,
    errorCode: null,
    readyStrategies,
    ...overrides,
  };
}

const firstId = "11111111-1111-4111-8111-111111111111";
const secondId = "22222222-2222-4222-8222-222222222222";
const thirdId = "33333333-3333-4333-8333-333333333333";
const expiredId = "44444444-4444-4444-8444-444444444444";

// Per-document and shared strategy intersection, including derived hybrid.
assert.deepEqual(documentStrategies(doc(firstId, ["kg", "vector"])), [
  "kg",
  "vector",
  "hybrid",
]);
assert.deepEqual(documentStrategies(doc(firstId, ["kg"])), ["kg"]);
assert.deepEqual(documentStrategies(doc(firstId, ["vector"])), ["vector"]);
assert.deepEqual(
  commonDocumentStrategies([
    doc(firstId, ["kg", "vector"]),
    doc(secondId, ["kg", "vector"]),
  ]),
  ["kg", "vector", "hybrid"],
);
assert.deepEqual(
  commonDocumentStrategies([
    doc(firstId, ["kg", "vector"]),
    doc(secondId, ["kg"]),
  ]),
  ["kg"],
);
assert.deepEqual(
  commonDocumentStrategies([
    doc(firstId, ["kg"]),
    doc(secondId, ["vector"]),
  ]),
  [],
);
assert.equal(
  effectiveDocumentStrategies(
    [doc(firstId, ["kg", "vector"]), doc(secondId, ["kg"])],
    "hybrid",
  ),
  "kg",
);
assert.equal(
  effectiveDocumentStrategies(
    [doc(firstId, ["kg", "vector"]), doc(secondId, ["kg", "vector"])],
    "hybrid",
  ),
  "hybrid",
);

// Only unique, owned (listed), ready, unexpired documents up to five are valid.
const documents = [
  doc(firstId, ["kg", "vector"]),
  doc(secondId, ["kg"]),
  doc(thirdId, ["vector"]),
  doc(expiredId, ["kg"], { expiresAt: past }),
  doc("55555555-5555-4555-8555-555555555555", ["kg"], { status: "indexing" }),
  doc("66666666-6666-4666-8666-666666666666", ["kg"], { status: "failed" }),
];
assert.deepEqual(
  selectedReadyDocuments(
    documents,
    [firstId, firstId, secondId, thirdId, expiredId, "missing"],
    now,
  ).map((item) => item.id),
  [firstId, secondId, thirdId],
);
assert.equal(
  selectedReadyDocuments(
    Array.from({ length: 7 }, (_, index) =>
      doc(`00000000-0000-4000-8000-00000000000${index}`, ["kg"]),
    ),
    Array.from({ length: 7 }, (_, index) =>
      `00000000-0000-4000-8000-00000000000${index}`,
    ),
    now,
  ).length,
  5,
);

// Stale, deleted, expired, failed, and readiness changes are normalized safely.
assert.deepEqual(
  normalizeDocumentSelection(
    {
      selected: [firstId, expiredId, "missing", secondId],
      pending: [
        "55555555-5555-4555-8555-555555555555",
        "66666666-6666-4666-8666-666666666666",
      ],
    },
    documents,
    now,
  ),
  {
    selected: [firstId, secondId],
    pending: ["55555555-5555-4555-8555-555555555555"],
  },
);
assert.deepEqual(
  normalizeDocumentSelection(
    {
      selected: [],
      pending: [firstId],
    },
    [doc(firstId, ["kg"], { status: "ready" })],
    now,
  ),
  { selected: [firstId], pending: [] },
);
assert.deepEqual(
  normalizeDocumentSelection(
    {
      selected: [firstId],
      pending: [secondId, thirdId],
    },
    [doc(firstId, ["kg"], { status: "indexing" }), doc(secondId, ["kg"])],
    now,
  ),
  { selected: [secondId], pending: [] },
);

const normalized = normalizeDocumentSelection(
  { selected: [firstId], pending: [] },
  documents,
  now,
);
const uploadedReady = doc(thirdId, ["vector"]);
assert.deepEqual(
  withUploadedDocument(
    normalized,
    uploadedReady,
    upsertDocument(documents, uploadedReady),
    now,
  ).selected,
  [firstId, thirdId],
);
const queued = doc("55555555-5555-4555-8555-555555555555", [], {
  status: "queued",
  readyStrategies: [],
});
assert.deepEqual(
  withUploadedDocument(
    normalized,
    queued,
    upsertDocument(documents, queued),
    now,
  ).pending,
  ["55555555-5555-4555-8555-555555555555"],
);
assert.deepEqual(
  withUploadedDocument(
    normalized,
    doc("66666666-6666-4666-8666-666666666666", [], { status: "failed" }),
    documents,
    now,
  ).selected,
  [firstId],
);
assert.equal(
  upsertDocument(documents, { ...doc(firstId, ["vector"]) }).filter(
    (item) => item.id === firstId,
  ).length,
  1,
);
assert.equal(remainingActiveSlots(documents, null, now), 0);
assert.equal(remainingActiveSlots([doc(expiredId, ["kg"], { expiresAt: past })], null, now), 5);
assert.match(
  documentLimitMessage("active_document_limit", null, now),
  /5 active PDFs/,
);

// Request contract: ragDocumentIds array, consent, valid selection, shared strategy.
assert.equal(
  buildRagSelectionBody(
    true,
    false,
    documents,
    { selected: [firstId], pending: [] },
    "kg",
    now,
  ),
  null,
);
assert.deepEqual(
  buildRagSelectionBody(
    true,
    true,
    documents,
    { selected: [firstId], pending: [] },
    "vector",
    now,
  ),
  {
    ragDocumentIds: [firstId],
    ragStrategy: "vector",
    acceptProcessing: true,
  },
);
assert.deepEqual(
  buildRagSelectionBody(
    true,
    true,
    documents,
    { selected: [firstId, secondId], pending: [] },
    "hybrid",
    now,
  ),
  {
    ragDocumentIds: [firstId, secondId],
    ragStrategy: "kg",
    acceptProcessing: true,
  },
);
assert.equal(
  buildRagSelectionBody(
    true,
    true,
    documents,
    { selected: [firstId, secondId], pending: [thirdId] },
    "kg",
    now,
  ),
  null,
);
assert.equal(
  buildRagSelectionBody(
    true,
    true,
    documents,
    { selected: [firstId, secondId], pending: [] },
    "vector",
    now,
  )?.ragStrategy,
  "kg",
);
assert.equal(
  buildRagSelectionBody(
    true,
    true,
    documents,
    { selected: [expiredId, "missing"], pending: [] },
    "kg",
    now,
  ),
  null,
);
assert.equal(
  buildRagSelectionBody(
    true,
    true,
    documents,
    { selected: [firstId], pending: [] },
    "hybrid",
    now,
  )?.ragStrategy,
  "hybrid",
);

// Source parsing: fileName, 1-based page labels, validated crop URLs, same-page docs.
const chunkA = "aaaaaaaaaaaa-p2-0";
const chunkB = "bbbbbbbbbbbb-p2-0";
const retrieval = parseRetrievalSources({
  sources: [
    { documentId: firstId, page: 2, chunkId: chunkA, fileName: "alpha.pdf" },
    { documentId: secondId, page: 2, chunkId: chunkB, fileName: "beta.pdf" },
    { documentId: firstId, page: 2, chunkId: chunkA, fileName: "alpha.pdf" },
    { documentId: "not-a-uuid", page: 2, chunkId: chunkA, fileName: "bad.pdf" },
  ],
});
assert.equal(retrieval.length, 2);
assert.equal(sourceLabel(retrieval[0]), "alpha.pdf · Page 2");
assert.equal(sourceLabel(retrieval[1]), "beta.pdf · Page 2");
assert.notEqual(retrieval[0].pdfUrl, retrieval[1].pdfUrl);
assert.deepEqual(sourceLabel({ page: 2 }), "Page 2");

const cropUrl = buildCropUrl({ documentId: firstId, page: 2, chunkId: chunkA });
assert.ok(cropUrl);
const persisted = resolveCitationSource(cropUrl, "alpha.pdf · Page 2");
assert.ok(persisted);
assert.equal(persisted.kind, "crop");
assert.equal(persisted.page, 2);
assert.equal(persisted.fileName, "alpha.pdf");
assert.equal(sourceLabel(persisted), "alpha.pdf · Page 2");
const oldTitle = resolveCitationSource(cropUrl, "Page 2");
assert.equal(oldTitle.kind, "crop");
assert.equal(oldTitle.fileName, undefined);
assert.equal(sourceLabel(oldTitle), "Page 2");
const wrongTitlePage = resolveCitationSource(cropUrl, "alpha.pdf · Page 9");
assert.equal(sourceLabel(wrongTitlePage), "Page 2");
assert.equal(resolveCitationSource("https://evil.example/api/v1/documents/x/crop"), null);
const legacyUrl = `/api/v1/files/${firstId}#page=2`;
assert.deepEqual(resolveCitationSource(legacyUrl, "Page 2"), { kind: "pdf", page: 2, pdfUrl: legacyUrl });
assert.equal(resolveCitationSource(`${legacyUrl}&extra=1`), null);
assert.equal(resolveCitationSource(`${cropUrl}&extra=1`, "alpha.pdf · Page 2"), null);
assert.equal(
  sourceLabel(resolveCitationSource(cropUrl, `alpha.pdf${"x".repeat(600)} · Page 2`)),
  "Page 2",
);

console.log("document chat checks passed");
