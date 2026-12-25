import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const {
  mockGetAuth,
  mockFindMany,
  mockDeleteMany,
  mockFindFirstLog,
  mockFindFirstFeed,
  mockFindFirstCommunity,
  mockHydrationDeleteMany,
  mockDeleteUploadFile,
} = vi.hoisted(() => ({
  mockGetAuth: vi.fn(),
  mockFindMany: vi.fn(),
  mockDeleteMany: vi.fn(),
  mockFindFirstLog: vi.fn(),
  mockFindFirstFeed: vi.fn(),
  mockFindFirstCommunity: vi.fn(),
  mockHydrationDeleteMany: vi.fn(),
  mockDeleteUploadFile: vi.fn(),
}));

vi.mock("@apnutri/db", () => ({
  FoodLogSource: {
    PLAN: "PLAN",
    SEARCH: "SEARCH",
    BARCODE: "BARCODE",
    AI_PHOTO: "AI_PHOTO",
    RECALL_24H: "RECALL_24H",
  },
  prisma: {
    foodLogEntry: {
      findMany: mockFindMany,
      deleteMany: mockDeleteMany,
      findFirst: mockFindFirstLog,
    },
    feedPost: {
      findFirst: mockFindFirstFeed,
    },
    communityPost: {
      findFirst: mockFindFirstCommunity,
    },
    hydrationLog: {
      deleteMany: mockHydrationDeleteMany,
    },
  },
}));

vi.mock("@/lib/session", () => ({
  getAuthenticatedApiUser: mockGetAuth,
}));

vi.mock("@/lib/uploads", () => ({
  deleteUploadFile: mockDeleteUploadFile,
}));

vi.mock("@/lib/ai-food-evolution", () => ({
  learnFromUserDiaryFeedback: vi.fn(),
}));

import { DELETE as deleteDiary } from "../app/api/diary/route";

describe("Meal registration deletion & orphan photo cleanup (APN-17)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuth.mockResolvedValue({ user: { id: "patient_1", role: "PATIENT" } });
    mockFindFirstLog.mockResolvedValue(null);
    mockFindFirstFeed.mockResolvedValue(null);
    mockFindFirstCommunity.mockResolvedValue(null);
    mockDeleteUploadFile.mockResolvedValue(undefined);
  });

  it("rejects unauthenticated requests with 401 and missing target with 400", async () => {
    mockGetAuth.mockResolvedValueOnce(null);
    const unauth = await deleteDiary(new NextRequest("http://localhost/api/diary?id=log_1", { method: "DELETE" }));
    expect(unauth.status).toBe(401);

    const bad = await deleteDiary(new NextRequest("http://localhost/api/diary", { method: "DELETE" }));
    expect(bad.status).toBe(400);
  });

  it("deletes a single entry scoped to the authenticated patient and cleans up unreferenced meal photo", async () => {
    mockFindMany.mockResolvedValueOnce([
      { id: "log_1", photoPath: "/api/files/meals/0123456789abcdef01234567.webp" },
    ]);
    mockDeleteMany.mockResolvedValueOnce({ count: 1 });

    const res = await deleteDiary(new NextRequest("http://localhost/api/diary?id=log_1", { method: "DELETE" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ ok: true, deletedCount: 1, deletedIds: ["log_1"] });
    expect(mockFindMany).toHaveBeenCalledWith({
      where: { patientId: "patient_1", id: "log_1" },
      select: { id: true, photoPath: true },
    });
    expect(mockDeleteUploadFile).toHaveBeenCalledWith(
      "/api/files/meals/0123456789abcdef01234567.webp",
      "meals",
    );
  });

  it("preserves meal photo on disk if another entry or feed post still references it", async () => {
    mockFindMany.mockResolvedValueOnce([
      { id: "log_1", photoPath: "/api/files/meals/0123456789abcdef01234567.webp" },
    ]);
    mockDeleteMany.mockResolvedValueOnce({ count: 1 });
    mockFindFirstLog.mockResolvedValueOnce({ id: "log_2" });

    const res = await deleteDiary(new NextRequest("http://localhost/api/diary?id=log_1", { method: "DELETE" }));
    expect(res.status).toBe(200);
    expect(mockDeleteUploadFile).not.toHaveBeenCalled();
  });

  it("never deletes non-meal cover photos (e.g. Feed dish logged to diary)", async () => {
    mockFindMany.mockResolvedValueOnce([
      { id: "log_feed", photoPath: "/api/files/feed/abcdef0123456789abcdef01.webp" },
    ]);
    mockDeleteMany.mockResolvedValueOnce({ count: 1 });

    const res = await deleteDiary(new NextRequest("http://localhost/api/diary?id=log_feed", { method: "DELETE" }));
    expect(res.status).toBe(200);
    expect(mockDeleteUploadFile).not.toHaveBeenCalled();
  });

  it("supports deleting an entire registered plate by photoPath (multi-item AI analysis)", async () => {
    const photo = "/api/files/meals/aaaaaaaaaaaaaaaaaaaaaaaa.webp";
    mockFindMany.mockResolvedValueOnce([
      { id: "log_a", photoPath: photo },
      { id: "log_b", photoPath: photo },
      { id: "log_c", photoPath: photo },
    ]);
    mockDeleteMany.mockResolvedValueOnce({ count: 3 });

    const res = await deleteDiary(
      new NextRequest(`http://localhost/api/diary?photoPath=${encodeURIComponent(photo)}`, {
        method: "DELETE",
      }),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.deletedCount).toBe(3);
    expect(mockDeleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["log_a", "log_b", "log_c"] }, patientId: "patient_1" },
    });
    expect(mockDeleteUploadFile).toHaveBeenCalledTimes(1);
  });

  it("supports deleting an entire meal group by mealName + date and batch ids", async () => {
    mockFindMany.mockResolvedValueOnce([
      { id: "m1", photoPath: null },
      { id: "m2", photoPath: null },
    ]);
    mockDeleteMany.mockResolvedValueOnce({ count: 2 });

    const resMeal = await deleteDiary(
      new NextRequest("http://localhost/api/diary?mealName=Almo%C3%A7o&date=2026-12-24", {
        method: "DELETE",
      }),
    );
    expect(resMeal.status).toBe(200);
    expect((await resMeal.json()).deletedCount).toBe(2);

    mockFindMany.mockResolvedValueOnce([
      { id: "p1", photoPath: null },
      { id: "p2", photoPath: null },
    ]);
    mockDeleteMany.mockResolvedValueOnce({ count: 2 });

    const resBatch = await deleteDiary(
      new NextRequest("http://localhost/api/diary?ids=p1,p2", { method: "DELETE" }),
    );
    expect(resBatch.status).toBe(200);
    expect((await resBatch.json()).deletedIds).toEqual(["p1", "p2"]);
  });

  it("returns 404 when attempting to delete an entry belonging to another patient", async () => {
    mockFindMany.mockResolvedValueOnce([]);
    const res = await deleteDiary(
      new NextRequest("http://localhost/api/diary?id=other_users_entry", { method: "DELETE" }),
    );
    expect(res.status).toBe(404);
    expect(mockDeleteMany).not.toHaveBeenCalled();
  });
});
