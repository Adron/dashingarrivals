import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/oba", () => ({ fetchArrivals: vi.fn() }));
import { fetchArrivals } from "@/lib/oba";
import { GET } from "@/app/api/arrivals/route";

describe("batch arrivals", () => {
  beforeEach(() => vi.resetAllMocks());

  it("rejects malformed or oversized requests", async () => {
    for (const stops of ["", "95_a/b", "1_a,1_b,1_c,1_d,1_e,95_f"]) {
      const response = await GET(new Request(`http://localhost/api/arrivals?stops=${stops}`));
      expect(response.status).toBe(400);
    }
    expect(fetchArrivals).not.toHaveBeenCalled();
  });

  it("accepts ferry and bus stops and isolates upstream failures", async () => {
    vi.mocked(fetchArrivals).mockResolvedValueOnce({ arrivals: [] }).mockRejectedValueOnce(new Error("offline"));
    const response = await GET(new Request("http://localhost/api/arrivals?stops=95_SEA,1_1040,95_SEA"));
    expect(await response.json()).toEqual({
      "95_SEA": { arrivals: [] },
      "1_1040": { error: "Could not load arrivals" },
    });
    expect(fetchArrivals).toHaveBeenCalledTimes(2);
  });
});
